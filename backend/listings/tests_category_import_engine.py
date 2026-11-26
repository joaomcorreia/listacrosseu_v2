import csv
import io
import json

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from .category_import_engine import approve_aliases, approve_candidates, decode_import, dry_run_approval, stage_import, validate_records
from .models import (
    Business, Category, CategoryAlias, CategoryClassificationReference,
    CategoryImportAlias, CategoryImportAudit, CategoryImportBatch, CategoryImportCandidate,
    Country,
)


class CategoryImportEngineTests(TestCase):
    def setUp(self):
        self.actor = get_user_model().objects.create_superuser("taxonomy-reviewer", "reviewer@example.test", "test-password")
        self.legacy = {}
        for pk, name, slug in ((44, "Preserved reference 44", "test-preserved-44"), (201, "Preserved reference 201", "test-preserved-201"), (94, "Preserved reference 94", "test-preserved-94"), (95, "Preserved reference 95", "test-preserved-95")):
            category = Category.objects.filter(pk=pk).first()
            if category is None:
                category = Category.objects.create(pk=pk, name=name, slug=slug)
            self.legacy[pk] = category
        self.agriculture_parent, _ = Category.objects.get_or_create(slug="agriculture", defaults={"name": "Agriculture"})
        country = Country.objects.create(name="Testland", slug="testland")
        self.business = Business.objects.create(name="Legacy Pharmacy", slug="legacy-pharmacy", country=country, category=self.legacy[44])

    def _stage(self, rows, *, aliases=None, metadata=None, raw=None):
        raw = raw or json.dumps({"candidates": rows, "aliases": aliases or []}, sort_keys=True).encode()
        return stage_import(actor=self.actor, raw=raw, metadata=metadata or {"source_name": "test taxonomy", "source_version": "1", "attribution": "Test source"}, rows=rows, alias_rows=aliases or [])

    def test_preview_is_read_only_warns_on_slug_and_semantic_collision(self):
        before = Category.objects.count()
        legacy = self.legacy[44]
        preview = validate_records([{"candidate_key": "new", "proposed_name": legacy.name, "proposed_slug": legacy.slug}])
        self.assertFalse(preview["errors"])
        self.assertGreaterEqual(len(preview["warnings"]), 2)
        self.assertEqual(Category.objects.count(), before)
        self.assertFalse(CategoryImportBatch.objects.exists())

    def test_pending_proposals_are_private_and_exact_payload_is_idempotent(self):
        rows = [{"candidate_key": "NACE:99", "proposed_name": "Watercraft Repair", "proposed_slug": "watercraft-repair"}]
        raw = json.dumps(rows).encode()
        batch, created = self._stage(rows, raw=raw)
        second, created_again = self._stage(rows, raw=raw)
        self.assertTrue(created)
        self.assertFalse(created_again)
        self.assertEqual(batch.pk, second.pk)
        self.assertFalse(Category.objects.filter(slug="watercraft-repair").exists())
        self.assertEqual(batch.candidates.filter(status="pending").count(), 1)

    def test_industry_parent_is_suggested_but_never_applied_or_approved_automatically(self):
        rows = [{"candidate_key": "NACE:A.TEST", "proposed_name": "Test Agricultural Service", "proposed_slug": "test-agricultural-service", "industry_section_code": "A", "industry_section": "Agriculture, forestry and fishing"}]
        batch, _ = self._stage(rows)
        candidate = batch.candidates.get()
        self.assertEqual(candidate.industry_section_code, "A")
        self.assertIsNotNone(candidate.suggested_parent_category_id)
        self.assertIsNone(candidate.parent_category_id)
        self.assertEqual(candidate.status, "pending")
        self.assertFalse(Category.objects.filter(slug=candidate.proposed_slug).exists())

    def test_source_parent_is_optional_for_approval(self):
        batch, _ = self._stage([{
            "candidate_key": "NACE:OPTIONAL-PARENT", "proposed_name": "Standalone Approved Service",
            "proposed_slug": "standalone-approved-service", "parent_name": "Unmapped source group",
        }])
        candidate = batch.candidates.get()
        approved = approve_candidates(queryset=batch.candidates.all(), actor=self.actor)
        self.assertEqual(len(approved), 1)
        self.assertIsNone(approved[0].imported_category.parent_id)

    def test_approval_creates_one_public_category_and_traces_reference(self):
        rows = [{"candidate_key": "SRC:1", "proposed_name": "Solar Panel Cleaning", "proposed_slug": "solar-panel-cleaning", "description": "Cleaning service", "localized_names": {"nl": "Zonnepanelen reinigen"}, "external_source": "NACE", "external_identifier": "81.22", "external_version": "Rev 2.1", "source_url": "https://example.test/nace", "attribution": "Attribution text"}]
        batch, _ = self._stage(rows)
        candidate = batch.candidates.get()
        self.assertFalse(Category.objects.filter(slug=candidate.proposed_slug).exists())
        approved = approve_candidates(queryset=CategoryImportCandidate.objects.filter(pk=candidate.pk), actor=self.actor)
        category = approved[0].imported_category
        self.assertEqual(category.description, "Cleaning service")
        self.assertEqual(category.localized_names["nl"], "Zonnepanelen reinigen")
        ref = category.classification_references.get()
        self.assertEqual((ref.scheme, ref.code, ref.source_version, ref.attribution), ("NACE", "81.22", "Rev 2.1", "Attribution text"))
        self.assertEqual(batch.audit_events.filter(action="category_approved").count(), 1)
        self.assertTrue(category.is_public)

    def test_bulk_approval_orders_parent_before_child(self):
        rows = [
            {"candidate_key": "child", "proposed_name": "Community Bike Rentals", "proposed_slug": "community-bike-rentals", "parent_candidate_key": "parent"},
            {"candidate_key": "parent", "proposed_name": "Cycling Services", "proposed_slug": "cycling-services"},
        ]
        batch, _ = self._stage(rows)
        approved = approve_candidates(queryset=batch.candidates.all(), actor=self.actor)
        child = Category.objects.get(slug="community-bike-rentals")
        parent = Category.objects.get(slug="cycling-services")
        self.assertEqual(child.parent_id, parent.pk)
        self.assertEqual(len(approved), 2)

    def test_aliases_are_independently_approved_and_language_is_preserved(self):
        batch, _ = self._stage(
            [{"candidate_key": "SRC:2", "proposed_name": "Window Restoration", "proposed_slug": "window-restoration", "aliases": [{"term": "Window repair", "language_code": "en"}]}],
        )
        candidate = batch.candidates.get()
        approve_candidates(queryset=CategoryImportCandidate.objects.filter(pk=candidate.pk), actor=self.actor)
        proposal = batch.aliases.get()
        self.assertFalse(CategoryAlias.objects.filter(term="Window repair").exists())
        approve_aliases(queryset=CategoryImportAlias.objects.filter(pk=proposal.pk), actor=self.actor)
        alias = CategoryAlias.objects.get(term="Window repair")
        self.assertEqual(alias.language_code, "en")

    def test_restricted_candidate_requires_explicit_review_flag(self):
        batch, _ = self._stage([{"candidate_key": "sensitive", "proposed_name": "Regulated Service", "proposed_slug": "regulated-service", "restricted_review_required": True}])
        candidate = batch.candidates.get()
        with self.assertRaises(ValidationError):
            approve_candidates(queryset=CategoryImportCandidate.objects.filter(pk=candidate.pk), actor=self.actor)
        candidate.refresh_from_db()
        self.assertFalse(Category.objects.filter(slug=candidate.proposed_slug).exists())
        candidate.restricted_review_approved = True
        candidate.save(update_fields=["restricted_review_approved"])
        approve_candidates(queryset=CategoryImportCandidate.objects.filter(pk=candidate.pk), actor=self.actor)
        self.assertTrue(Category.objects.filter(slug=candidate.proposed_slug).exists())

    def test_non_normal_visibility_cannot_be_approved_without_restricted_review(self):
        batch, _ = self._stage([{"candidate_key": "search-only", "proposed_name": "Sensitive Search Service", "proposed_slug": "sensitive-search-service", "proposed_visibility": "search_only"}])
        candidate = batch.candidates.get()
        with self.assertRaises(ValidationError):
            approve_candidates(queryset=batch.candidates.all(), actor=self.actor)
        self.assertFalse(Category.objects.filter(slug=candidate.proposed_slug).exists())

    def test_approval_dry_run_exercises_constraints_and_rolls_back_every_write(self):
        batch, _ = self._stage([{"candidate_key": "dry", "proposed_name": "Dry Run Category", "proposed_slug": "dry-run-category", "external_source": "NACE", "external_identifier": "90.01", "external_version": "2.1"}])
        candidate = batch.candidates.get()
        count = dry_run_approval(queryset=batch.candidates.all(), actor=self.actor)
        self.assertEqual(count, 1)
        self.assertFalse(Category.objects.filter(slug="dry-run-category").exists())
        candidate.refresh_from_db()
        self.assertEqual(candidate.status, "pending")
        self.assertFalse(CategoryImportAudit.objects.filter(batch=batch, action="category_approved").exists())

    def test_invalid_cycle_and_unresolved_external_reference_are_rejected(self):
        cycle = [
            {"candidate_key": "a", "proposed_name": "Category A", "proposed_slug": "category-a", "parent_candidate_key": "b"},
            {"candidate_key": "b", "proposed_name": "Category B", "proposed_slug": "category-b", "parent_candidate_key": "a"},
        ]
        self.assertTrue(any("cycle" in error.lower() for error in validate_records(cycle)["errors"]))
        unresolved = validate_records([{"candidate_key": "x", "proposed_name": "Candidate X", "external_source": "ESCO", "external_identifier": "uri:x", "external_version": "1", "reference_status": "unresolved"}])
        self.assertTrue(any("unresolved" in error.lower() for error in unresolved["errors"]))

    def test_duplicate_candidate_and_alias_conflicts_are_blocked_without_mutation(self):
        duplicate = [{"candidate_key": "x", "proposed_name": "Unique A", "proposed_slug": "unique-a"}, {"candidate_key": "x", "proposed_name": "Unique B", "proposed_slug": "unique-b"}]
        self.assertTrue(validate_records(duplicate)["errors"])
        existing = CategoryAlias.objects.create(category=self.legacy[44], term="Existing Service Name")
        batch, _ = self._stage([{"candidate_key": "alias-target", "proposed_name": "New Name", "proposed_slug": "new-name", "aliases": ["Existing Service Name"]}])
        candidate = batch.candidates.get()
        approve_candidates(queryset=CategoryImportCandidate.objects.filter(pk=candidate.pk), actor=self.actor)
        alias_proposal = batch.aliases.get()
        with self.assertRaises(ValidationError):
            approve_aliases(queryset=batch.aliases.all(), actor=self.actor)
        alias_proposal.refresh_from_db()
        self.assertEqual(alias_proposal.status, "pending")
        self.assertEqual(CategoryAlias.objects.get(pk=existing.pk).category_id, 44)

    def test_approval_failure_rolls_back_prior_candidate_creations(self):
        rows = [{"candidate_key": "one", "proposed_name": "Atomic New One", "proposed_slug": "atomic-new-one"}]
        batch, _ = self._stage(rows)
        bad = CategoryImportCandidate.objects.create(batch=batch, candidate_key="two", proposed_name="Atomic New Two", proposed_slug=self.legacy[44].slug)
        with self.assertRaises(ValidationError):
            approve_candidates(queryset=CategoryImportCandidate.objects.filter(pk__in=[batch.candidates.first().pk, bad.pk]), actor=self.actor)
        self.assertFalse(Category.objects.filter(slug__in=["atomic-new-one", "atomic-new-two"]).exists())
        self.assertTrue(CategoryImportCandidate.objects.filter(batch=batch, status="pending").count() >= 2)

    def test_existing_legacy_categories_and_business_assignment_are_unchanged(self):
        original = {pk: (obj.name, obj.slug, obj.parent_id) for pk, obj in self.legacy.items()}
        batch, _ = self._stage([{"candidate_key": "mapping", "proposed_name": "Pharmacy mapping", "proposed_slug": "pharmacy-mapping"}])
        candidate = batch.candidates.get()
        candidate.existing_category = self.legacy[44]
        candidate.classification_references = [{"scheme": "NACE", "code": "47.73", "version": "2.1"}]
        candidate.save(update_fields=["existing_category", "classification_references"])
        approve_candidates(queryset=CategoryImportCandidate.objects.filter(pk=candidate.pk), actor=self.actor)
        self.assertEqual(self.business.category_id, 44)
        for pk, expected in original.items():
            actual = Category.objects.get(pk=pk)
            self.assertEqual((actual.name, actual.slug, actual.parent_id), expected)
        self.assertEqual(Category.objects.filter(pk__in=[44, 201, 94, 95]).count(), 4)

    def test_csv_json_decoding_and_admin_preview_do_not_publish(self):
        csv_text = "candidate_key,proposed_canonical_name,proposed_slug\n" + "CSV:1,Local bicycle fitting,local-bicycle-fitting\n"
        upload = SimpleUploadedFile("candidate.csv", csv_text.encode(), content_type="text/csv")
        raw, metadata, rows, aliases = decode_import(upload)
        self.assertEqual(rows[0]["proposed_canonical_name"], "Local bicycle fitting")
        self.assertEqual(aliases, [])
        client = Client()
        client.force_login(self.actor)
        response = client.post(reverse("admin:listings_categoryimportbatch_upload"), {"action": "preview", "file": SimpleUploadedFile("candidate.json", json.dumps({"candidates": rows}).encode(), content_type="application/json")})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Category.objects.filter(slug="local-bicycle-fitting").exists())
        self.assertFalse(CategoryImportBatch.objects.exists())
        stage_response = client.post(reverse("admin:listings_categoryimportbatch_upload"), {"action": "stage", "file": SimpleUploadedFile("candidate.json", json.dumps({"metadata": {"source_name": "admin upload", "source_version": "test"}, "candidates": rows}).encode(), content_type="application/json")})
        self.assertEqual(stage_response.status_code, 302)
        self.assertTrue(CategoryImportCandidate.objects.filter(status="pending", proposed_slug="local-bicycle-fitting").exists())
        self.assertFalse(Category.objects.filter(slug="local-bicycle-fitting").exists())

    def test_admin_candidate_queues_show_counters_filters_and_explicit_parent_acceptance(self):
        rows = [
            {"candidate_key": "A.1", "proposed_name": "Pending Agriculture Example", "proposed_slug": "pending-agriculture-example", "industry_section_code": "A", "parent_name": "Crops group"},
            {"candidate_key": "restricted.1", "proposed_name": "Restricted Example Review", "proposed_slug": "restricted-example-review", "restricted_review_required": True},
        ]
        batch, _ = self._stage(rows)
        candidates = {row.candidate_key: row for row in batch.candidates.all()}
        client = Client()
        client.force_login(self.actor)
        url = reverse("admin:listings_categoryimportcandidate_changelist")
        response = client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.context["queue_counts"]["pending"], 2)
        self.assertEqual(response.context["queue_counts"]["restricted"], 1)
        self.assertEqual(response.context["queue_counts"]["unresolved"], 1)
        industry_filter = client.get(url, {"industry_section_code__exact": "A"})
        self.assertContains(industry_filter, "Pending Agriculture Example")
        unresolved_filter = client.get(url, {"review_scope": "unresolved"})
        self.assertContains(unresolved_filter, "Pending Agriculture Example")
        self.assertNotContains(unresolved_filter, "Restricted Example Review")
        response = client.post(url, {"action": "apply_parent_suggestions", "_selected_action": [str(candidates["A.1"].pk)], "index": "0"})
        self.assertEqual(response.status_code, 302)
        candidates["A.1"].refresh_from_db()
        self.assertEqual(candidates["A.1"].parent_category_id, candidates["A.1"].suggested_parent_category_id)
        self.assertEqual(candidates["A.1"].status, "pending")

    def test_legacy_direct_category_import_route_redirects_to_reviewed_workflow(self):
        client = Client()
        client.force_login(self.actor)
        response = client.get(reverse("admin:listings_category_import_export"))
        self.assertEqual(response.status_code, 302)
        self.assertEqual(response.url, reverse("admin:listings_categoryimportbatch_upload"))
