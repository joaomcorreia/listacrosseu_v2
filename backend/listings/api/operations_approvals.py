from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.business_approvals import submission_publication_block_reason
from listings.claim_flow import approve_claim_for_publication, send_claim_approval_notification
from listings.email_delivery import notify_after_commit
from listings.models import (
    BusinessApprovalAudit,
    BusinessPublicationSettings,
    BusinessSubmissionReview,
)


def _settings_payload(value):
    return {
        "manual_approval_required": value.manual_approval_required,
        "notify_new_account": value.notify_new_account,
        "notify_business_submission": value.notify_business_submission,
        "notify_suspicious_registration": value.notify_suspicious_registration,
        "admin_recipient": value.admin_recipient,
    }


class OperationsBusinessPublicationSettingsView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        value = BusinessPublicationSettings.objects.filter(pk=1).first()
        return Response({"settings": _settings_payload(value or BusinessPublicationSettings(pk=1))})

    def put(self, request):
        fields = (
            "manual_approval_required",
            "notify_new_account",
            "notify_business_submission",
            "notify_suspicious_registration",
        )
        updates = {}
        for field in fields:
            if field in request.data:
                if type(request.data[field]) is not bool:
                    return Response({"detail": f"{field} must be true or false."}, status=400)
                updates[field] = request.data[field]
        if "admin_recipient" in request.data:
            recipient = str(request.data.get("admin_recipient") or "").strip()
            if recipient:
                try:
                    validate_email(recipient)
                except ValidationError:
                    return Response({"detail": "Enter a valid administrator email address."}, status=400)
            updates["admin_recipient"] = recipient
        if not updates:
            return Response({"detail": "No supported settings were provided."}, status=400)
        current = BusinessPublicationSettings.objects.filter(pk=1).first()
        candidate = {
            field: getattr(current, field) if current else False
            for field in fields
        }
        candidate["admin_recipient"] = current.admin_recipient if current else ""
        candidate.update(updates)
        if any(candidate[field] for field in fields if field.startswith("notify_")) and not candidate["admin_recipient"]:
            return Response({"detail": "Set an administrator recipient before enabling notifications."}, status=400)

        with transaction.atomic():
            value, _ = BusinessPublicationSettings.objects.select_for_update().get_or_create(pk=1)
            before = _settings_payload(value)
            for field, item in updates.items():
                setattr(value, field, item)
            value.updated_by = request.user
            value.save(update_fields=[*updates, "updated_by", "updated_at"])
            after = _settings_payload(value)
            BusinessApprovalAudit.objects.create(
                actor=request.user,
                action="settings_updated",
                details={
                    "changed_fields": sorted(updates),
                    "manual_approval_required": after["manual_approval_required"],
                    "notification_flags": {
                        field: after[field]
                        for field in fields
                        if field.startswith("notify_")
                    },
                    "recipient_configured": bool(after["admin_recipient"]),
                    "previous_manual_approval_required": before["manual_approval_required"],
                },
            )
        return Response({"settings": after})


class OperationsBusinessApprovalQueueView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        user_id = request.query_params.get("user_id")
        if user_id:
            user = get_user_model().objects.filter(pk=user_id).first()
            if not user:
                return Response({"detail": "Registration record not found."}, status=404)
            return Response({
                "registration": {
                    "user_id": user.pk,
                    "email": user.email,
                    "is_active": user.is_active,
                    "created_at": user.date_joined,
                    "claim_ids": list(user.business_claims.values_list("pk", flat=True)[:20]),
                },
            })

        queryset = BusinessSubmissionReview.objects.filter(
            requires_approval=True,
            status="pending",
            claim__status="verified",
            claim__listing__source="owner_created",
        ).select_related("claim", "claim__listing", "claim__owner").order_by("created_at", "pk")
        claim_id = request.query_params.get("claim")
        if claim_id:
            queryset = BusinessSubmissionReview.objects.filter(
                claim_id=claim_id,
                claim__listing__source="owner_created",
            ).select_related("claim", "claim__listing", "claim__owner")
        return Response({"results": [self._serialize(row) for row in queryset[:100]]})

    @staticmethod
    def _serialize(review):
        claim = review.claim
        listing = claim.listing
        return {
            "claim_id": claim.pk,
            "business_id": listing.pk if listing else None,
            "business_name": listing.name if listing else claim.business_name,
            "claimant_name": claim.name,
            "claimant_email": claim.email,
            "status": review.status,
            "requires_approval": review.requires_approval,
            "created_at": review.created_at,
            "claim_verified_at": claim.verified_at,
            "rejection_reason": review.rejection_reason,
        }

    @transaction.atomic
    def post(self, request):
        claim_id = request.data.get("claim_id")
        action = str(request.data.get("action") or "").strip().lower()
        if action not in {"approve", "reject"}:
            return Response({"detail": "Choose approve or reject."}, status=400)
        try:
            review = BusinessSubmissionReview.objects.select_for_update().select_related(
                "claim", "claim__listing", "claim__owner"
            ).get(claim_id=claim_id, requires_approval=True)
        except (BusinessSubmissionReview.DoesNotExist, TypeError, ValueError):
            return Response({"detail": "Pending submission not found."}, status=404)
        if review.status != "pending":
            return Response({"detail": "This submission has already been reviewed."}, status=409)
        if review.claim.status != "verified":
            return Response({"detail": "Email and ownership verification are required first."}, status=409)

        claim = review.claim
        business = claim.listing
        if business:
            from listings.models import Business

            business = Business.objects.select_for_update().get(pk=business.pk)
            claim.listing = business
        if action == "approve":
            reason = submission_publication_block_reason(
                claim,
                require_approval_state=False,
            )
            if reason:
                return Response({"detail": reason}, status=409)
            reviewed_at = timezone.now()
            claimed = BusinessSubmissionReview.objects.filter(
                pk=review.pk,
                requires_approval=True,
                status="pending",
            ).update(
                status="approved",
                reviewed_by=request.user,
                reviewed_at=reviewed_at,
                updated_at=reviewed_at,
            )
            if not claimed:
                return Response({"detail": "This submission has already been reviewed."}, status=409)
            review.status = "approved"
            review.reviewed_by = request.user
            review.reviewed_at = reviewed_at
            try:
                approve_claim_for_publication(claim)
            except ValueError as exc:
                BusinessSubmissionReview.objects.filter(pk=review.pk, status="approved").update(
                    status="pending",
                    reviewed_by=None,
                    reviewed_at=None,
                    updated_at=timezone.now(),
                )
                return Response({"detail": str(exc)}, status=409)
            BusinessApprovalAudit.objects.create(
                actor=request.user,
                claim=claim,
                action="submission_approved",
                details={"business_id": business.pk},
            )
            notify_after_commit(send_claim_approval_notification, claim)
            return Response({"claim_id": claim.pk, "status": "approved", "is_published": business.is_published})

        rejection_reason = str(request.data.get("reason") or "").strip()[:500]
        reviewed_at = timezone.now()
        claimed = BusinessSubmissionReview.objects.filter(
            pk=review.pk,
            requires_approval=True,
            status="pending",
        ).update(
            status="rejected",
            reviewed_by=request.user,
            reviewed_at=reviewed_at,
            rejection_reason=rejection_reason,
            updated_at=reviewed_at,
        )
        if not claimed:
            return Response({"detail": "This submission has already been reviewed."}, status=409)
        if business:
            business.is_published = False
            business.save(update_fields=["is_published"])
        BusinessApprovalAudit.objects.create(
            actor=request.user,
            claim=claim,
            action="submission_rejected",
            details={"business_id": business.pk if business else None},
        )
        return Response({"claim_id": claim.pk, "status": "rejected", "is_published": False})
