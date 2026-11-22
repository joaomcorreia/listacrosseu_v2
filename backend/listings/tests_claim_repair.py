from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from listings.category_suggestions import ensure_category_suggestion
from listings.claim_flow import approve_claim_for_publication, save_claimed_draft
from listings.models import Business, BusinessClaimRequest, Category, City, Country


class RepairVerifiedClaimPublicationsTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Repairland", code="RP", slug="repairland")
        self.city = City.objects.create(country=self.country, name="Repairville", slug="repairville")
        self.category = Category.objects.create(name="Repair Services", slug="repair-services", is_public=True)

    def _claim(self, name="Repair Listing", email="repair-owner@example.test"):
        business = Business.objects.create(
            name=name, slug=name.lower().replace(" ", "-"), country=self.country,
            city=self.city, category=self.category, description="Original business description",
            is_published=True, tier="free",
        )
        claim = BusinessClaimRequest.objects.create(
            listing=business, name="Owner", email=email, business_name=name,
            business_address="1 Main Street", business_post_code="1000", status="verified",
        )
        return business, claim

    def test_dry_run_reports_broken_claim_without_mutating(self):
        business, claim = self._claim()
        output = StringIO()
        call_command("repair_verified_claim_publications", stdout=output)

        self.assertIn("Mode: DRY RUN", output.getvalue())
        self.assertIn("needs repair: 1", output.getvalue())
        self.assertIn("claimed published snapshot is missing", output.getvalue())
        business.refresh_from_db()
        claim.refresh_from_db()
        self.assertEqual(business.tier, "free")
        self.assertEqual(claim.status, "verified")
        self.assertEqual(business.premium_sidebar, {})

    def test_apply_repairs_pending_category_and_preserves_draft(self):
        business, claim = self._claim()
        draft = {"name": "Owner Draft Name", "description": "Owner-entered draft content"}
        save_claimed_draft(business, draft)
        ensure_category_suggestion(
            proposed_name="Tour Operator", listing=business, email=claim.email,
        )

        output = StringIO()
        call_command("repair_verified_claim_publications", "--apply", stdout=output)
        business.refresh_from_db()
        claim.refresh_from_db()
        claimed = business.premium_sidebar["_claimed_listing"]
        self.assertIn("repaired: 1", output.getvalue())
        self.assertEqual(claim.status, "verified")
        self.assertEqual(business.tier, "claimed")
        self.assertTrue(business.is_published)
        self.assertEqual(claimed["draft"]["description"], "Owner-entered draft content")
        self.assertEqual(claimed["published"]["description"], "Owner-entered draft content")
        self.assertEqual(claimed["status"], "published")

    def test_repeated_execution_is_idempotent_and_healthy_claim_is_not_repaired(self):
        business, claim = self._claim()
        save_claimed_draft(business, {"name": business.name, "description": "Saved description"})
        approve_claim_for_publication(claim)

        first = StringIO()
        call_command("repair_verified_claim_publications", "--apply", stdout=first)
        second = StringIO()
        call_command("repair_verified_claim_publications", "--apply", stdout=second)

        self.assertIn("already healthy: 1", first.getvalue())
        self.assertIn("needs repair: 0", second.getvalue())
        self.assertIn("repaired: 0", second.getvalue())
