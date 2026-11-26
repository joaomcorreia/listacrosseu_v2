from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from listings.models import (
    AccountVerificationToken,
    Business,
    BusinessApprovalAudit,
    BusinessClaimRequest,
    BusinessPublicationSettings,
    BusinessSubmissionReview,
    Category,
    City,
    Country,
    OperationsNotificationDelivery,
)
from listings.operations_notifications import queue_operations_notification


@override_settings(
    DEBUG=False,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    FRONTEND_SITE_URL="https://staging.listacross.eu",
)
class BusinessApprovalTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        self.country = Country.objects.create(name="Approval country", code="AC", slug="approval-country")
        self.city = City.objects.create(country=self.country, name="Approval city", slug="approval-city")
        self.category = Category.objects.create(name="Approval category", slug="approval-category")
        self.payload = {
            "name": "Approval test business",
            "email": "approval-owner@example.test",
            "description": "Business description",
            "primary_language": "en",
            "country_id": self.country.pk,
            "city_id": self.city.pk,
            "category_id": self.category.pk,
        }

    def verified_owner(self, email="approval-owner@example.test"):
        user = get_user_model().objects.create_user(email, email, "safe-password-123")
        AccountVerificationToken.objects.create(
            user=user,
            used_at=timezone.now(),
            expires_at=timezone.now() + timedelta(hours=1),
        )
        return user

    def submit_as(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        response = client.post("/api/dashboard/create-business/", self.payload, format="json")
        return client, response

    def operations_client(self):
        staff = get_user_model().objects.create_user(
            "operations@example.test",
            "operations@example.test",
            "safe-password-123",
            is_staff=True,
        )
        client = APIClient()
        client.force_authenticate(user=staff)
        return client

    def test_notifications_default_off_and_settings_require_staff(self):
        anonymous = APIClient()
        self.assertEqual(anonymous.get("/api/operations/business-publication-settings/").status_code, 403)
        staff = self.operations_client()
        payload = staff.get("/api/operations/business-publication-settings/").data["settings"]
        self.assertFalse(payload["manual_approval_required"])
        self.assertFalse(payload["notify_new_account"])
        self.assertFalse(payload["notify_business_submission"])
        self.assertFalse(payload["notify_suspicious_registration"])
        invalid = staff.put(
            "/api/operations/business-publication-settings/",
            {"notify_new_account": True},
            format="json",
        )
        self.assertEqual(invalid.status_code, 400)
        saved = staff.put(
            "/api/operations/business-publication-settings/",
            {"notify_new_account": True, "admin_recipient": "ops@example.test"},
            format="json",
        )
        self.assertEqual(saved.status_code, 200, saved.data)
        reloaded = staff.get("/api/operations/business-publication-settings/")
        self.assertEqual(reloaded.status_code, 200)
        self.assertTrue(reloaded.data["settings"]["notify_new_account"])
        self.assertEqual(reloaded.data["settings"]["admin_recipient"], "ops@example.test")
        audit = BusinessApprovalAudit.objects.get(action="settings_updated")
        self.assertNotIn("admin_recipient", audit.details)

    def test_manual_approval_holds_verified_submission_until_staff_approval(self):
        BusinessPublicationSettings.objects.create(pk=1, manual_approval_required=True)
        client, response = self.submit_as(self.verified_owner())
        self.assertEqual(response.status_code, 201, response.data)
        business = Business.objects.get()
        review = BusinessSubmissionReview.objects.get()
        self.assertFalse(business.is_published)
        self.assertEqual(review.status, "pending")
        self.assertTrue(review.requires_approval)
        self.assertEqual(
            client.post(f"/api/dashboard/businesses/{business.pk}/claimed-listing/publish/").status_code,
            409,
        )

        operations = self.operations_client()
        self.assertEqual(len(operations.get("/api/operations/business-approvals/").data["results"]), 1)
        with patch("listings.api.operations_approvals.send_claim_approval_notification"):
            approved = operations.post(
                "/api/operations/business-approvals/",
                {"claim_id": review.claim_id, "action": "approve"},
                format="json",
            )
        self.assertEqual(approved.status_code, 200, approved.data)
        business.refresh_from_db()
        review.refresh_from_db()
        self.assertTrue(business.is_published)
        self.assertEqual(review.status, "approved")
        self.assertTrue(BusinessApprovalAudit.objects.filter(action="submission_approved").exists())
        duplicate = operations.post(
            "/api/operations/business-approvals/",
            {"claim_id": review.claim_id, "action": "approve"},
            format="json",
        )
        self.assertEqual(duplicate.status_code, 409)

    def test_automatic_mode_publishes_only_after_shared_eligibility_gate(self):
        _client, response = self.submit_as(self.verified_owner())
        self.assertEqual(response.status_code, 201, response.data)
        business = Business.objects.get()
        self.assertTrue(business.is_published)
        self.assertEqual(BusinessSubmissionReview.objects.get().status, "not_required")

    def test_automatic_mode_keeps_moderation_restricted_submission_unpublished(self):
        self.category.visibility_mode = "prohibited"
        self.category.save(update_fields=["visibility_mode"])
        _client, response = self.submit_as(self.verified_owner())
        self.assertEqual(response.status_code, 201, response.data)
        business = Business.objects.get()
        self.assertFalse(business.is_published)
        self.assertEqual(BusinessSubmissionReview.objects.get().status, "not_required")

    def test_switching_manual_approval_off_does_not_publish_older_pending_submission(self):
        BusinessPublicationSettings.objects.create(pk=1, manual_approval_required=True)
        response = APIClient().post("/api/dashboard/create-business/", self.payload, format="json")
        self.assertEqual(response.status_code, 202, response.data)
        claim = BusinessClaimRequest.objects.get()
        BusinessPublicationSettings.objects.filter(pk=1).update(manual_approval_required=False)
        token = AccountVerificationToken.objects.get(claim=claim)
        self.assertEqual(APIClient().get(f"/api/account/verify/?token={token.token}").status_code, 200)
        claim.listing.refresh_from_db()
        review = BusinessSubmissionReview.objects.get(claim=claim)
        self.assertTrue(review.requires_approval)
        self.assertEqual(review.status, "pending")
        self.assertFalse(claim.listing.is_published)

    def test_rejection_blocks_owner_and_shared_claim_publication_paths(self):
        BusinessPublicationSettings.objects.create(pk=1, manual_approval_required=True)
        owner_client, response = self.submit_as(self.verified_owner())
        self.assertEqual(response.status_code, 201, response.data)
        review = BusinessSubmissionReview.objects.get()
        operations = self.operations_client()
        rejected = operations.post(
            "/api/operations/business-approvals/",
            {"claim_id": review.claim_id, "action": "reject", "reason": "Needs review."},
            format="json",
        )
        self.assertEqual(rejected.status_code, 200, rejected.data)
        review.refresh_from_db()
        self.assertEqual(review.status, "rejected")
        self.assertFalse(review.claim.listing.is_published)
        self.assertEqual(
            owner_client.post(
                f"/api/dashboard/businesses/{review.claim.listing_id}/claimed-listing/publish/"
            ).status_code,
            409,
        )
        duplicate = operations.post(
            "/api/operations/business-approvals/",
            {"claim_id": review.claim_id, "action": "approve"},
            format="json",
        )
        self.assertEqual(duplicate.status_code, 409)

    def test_nonstaff_cannot_change_settings_or_review_submissions(self):
        regular = get_user_model().objects.create_user(
            "regular@example.test",
            "regular@example.test",
            "safe-password-123",
        )
        client = APIClient()
        client.force_authenticate(user=regular)
        self.assertEqual(
            client.put(
                "/api/operations/business-publication-settings/",
                {"manual_approval_required": True},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            client.post(
                "/api/operations/business-approvals/",
                {"claim_id": 1, "action": "approve"},
                format="json",
            ).status_code,
            403,
        )

    def test_prohibited_moderation_prevents_staff_approval(self):
        BusinessPublicationSettings.objects.create(pk=1, manual_approval_required=True)
        _client, response = self.submit_as(self.verified_owner())
        self.assertEqual(response.status_code, 201, response.data)
        business = Business.objects.get()
        business.moderation_visibility = "prohibited"
        business.save(update_fields=["moderation_visibility"])
        review = BusinessSubmissionReview.objects.get()
        result = self.operations_client().post(
            "/api/operations/business-approvals/",
            {"claim_id": review.claim_id, "action": "approve"},
            format="json",
        )
        self.assertEqual(result.status_code, 409)
        business.refresh_from_db()
        review.refresh_from_db()
        self.assertFalse(business.is_published)
        self.assertEqual(review.status, "pending")

    def test_notifications_are_idempotent_and_failure_does_not_raise(self):
        BusinessPublicationSettings.objects.create(
            pk=1,
            notify_new_account=True,
            admin_recipient="ops@example.test",
        )
        user = get_user_model().objects.create_user("registered@example.test", "registered@example.test")
        with patch("listings.operations_notifications.send_mail") as send:
            queue_operations_notification(
                "account_registration",
                f"account-registration:user:{user.pk}",
                user=user,
            )
            queue_operations_notification(
                "account_registration",
                f"account-registration:user:{user.pk}",
                user=user,
            )
        send.assert_called_once()
        subject, body = send.call_args.args[:2]
        self.assertIn("account registration", subject.lower())
        self.assertIn("/en/admin/operations/business-approvals/?user_id=", body)
        self.assertNotIn("token=", body)
        self.assertNotIn("password", body.lower())
        self.assertEqual(OperationsNotificationDelivery.objects.get().status, "sent")

        second_user = get_user_model().objects.create_user("failure@example.test", "failure@example.test")
        with patch("listings.operations_notifications.send_mail", side_effect=OSError("provider unavailable")):
            queue_operations_notification(
                "account_registration",
                f"account-registration:user:{second_user.pk}",
                user=second_user,
            )
        self.assertEqual(
            OperationsNotificationDelivery.objects.get(user=second_user).status,
            "failed",
        )

    def test_resend_failures_do_not_abort_registration_or_submission(self):
        BusinessPublicationSettings.objects.create(
            pk=1,
            notify_new_account=True,
            notify_business_submission=True,
            admin_recipient="ops@example.test",
        )
        with patch(
            "listings.operations_notifications.send_mail",
            side_effect=OSError("provider unavailable"),
        ):
            response = APIClient().post(
                "/api/dashboard/create-business/",
                self.payload,
                format="json",
            )
        self.assertEqual(response.status_code, 202, response.data)
        self.assertEqual(Business.objects.count(), 1)
        self.assertEqual(get_user_model().objects.count(), 1)
        self.assertEqual(OperationsNotificationDelivery.objects.count(), 2)
        self.assertEqual(
            set(OperationsNotificationDelivery.objects.values_list("status", flat=True)),
            {"failed"},
        )
