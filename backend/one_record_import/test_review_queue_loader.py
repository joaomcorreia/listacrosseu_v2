import csv
import hashlib
import io
import tempfile
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase
from django.urls import reverse

from listings.models import Business, Category, Country
from .models import ImportQueueItem


class ReviewQueueLoaderTests(TestCase):
    def setUp(self):
        self.staff = get_user_model().objects.create_user(username="queue-loader-staff", is_staff=True)
        self.country = Country.objects.create(name="Belgium", code="BE", slug="belgium")
        self.category = Category.objects.create(name="Restaurants", slug="restaurants")

    def artifact(self, folder):
        path = Path(folder) / "review.csv"
        with path.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=["dataset", "country", "source_id", "business_name", "city", "address", "category_slug", "duplicate_status", "confidence", "sensitive_review_required"])
            writer.writeheader()
            writer.writerow(dict(dataset="OSM review", country="BE", source_id="osm:node/987654321", business_name="First Bistro", city="Brussels", address="Street 1", category_slug="restaurants", duplicate_status="NEW", confidence="HIGH", sensitive_review_required="false"))
            writer.writerow(dict(dataset="OSM review", country="BE", source_id="osm:node/987654322", business_name="Unmapped Shop", city="Brussels", address="Street 2", category_slug="missing", duplicate_status="NEW", confidence="NEEDS_REVIEW", sensitive_review_required="false"))
            writer.writerow(dict(dataset="OSM review", country="BE", source_id="osm:node/987654323", business_name="Sensitive Shop", city="Brussels", address="Street 3", category_slug="restaurants", duplicate_status="NEW", confidence="HIGH", sensitive_review_required="true"))
        return path, hashlib.sha256(path.read_bytes()).hexdigest()

    def test_dry_run_hash_guard_and_idempotent_persist_without_listing(self):
        with tempfile.TemporaryDirectory() as folder:
            path, digest = self.artifact(folder)
            with self.assertRaises(CommandError):
                call_command("load_osm_review_queue", file=path, expected_sha256="0" * 64)
            output = io.StringIO()
            call_command("load_osm_review_queue", file=path, expected_sha256=digest, stdout=output)
            self.assertIn("pending=1 held=2", output.getvalue())
            self.assertFalse(ImportQueueItem.objects.exists())
            self.assertFalse(Business.objects.exists())
            call_command("load_osm_review_queue", file=path, expected_sha256=digest,
                         confirm_queue=True, staff_id=self.staff.pk, stdout=io.StringIO())
            self.assertEqual(ImportQueueItem.objects.count(), 3)
            first = ImportQueueItem.objects.get(source_id="osm:node/987654321")
            self.assertEqual(first.status, "pending")
            self.assertEqual(first.category, self.category)
            self.assertEqual(first.origin_dataset, "OSM review")
            self.assertEqual(first.source_snapshot["artifact_sha256"], digest)
            self.assertEqual(first.source_snapshot["row"]["address"], "Street 1")
            self.assertEqual(ImportQueueItem.objects.filter(status="held").count(), 2)
            self.assertFalse(Business.objects.exists())
            output = io.StringIO()
            call_command("load_osm_review_queue", file=path, expected_sha256=digest,
                         confirm_queue=True, staff_id=self.staff.pk, stdout=output)
            self.assertIn("already_queued=3", output.getvalue())
            self.assertEqual(ImportQueueItem.objects.count(), 3)

    def test_held_source_is_visible_and_can_be_returned_for_review(self):
        item = ImportQueueItem.objects.create(
            source_id="osm:node/987654322", source_url="https://www.openstreetmap.org/node/987654322",
            name="Unmapped Shop", city_name="Brussels", country=self.country,
            status="held", skip_reason="Category not mapped", origin_dataset="OSM review",
            source_snapshot={"row": {"category_slug": "missing"}}, created_by=self.staff,
        )
        label = ImportQueueItem._meta.app_label
        self.client.force_login(self.staff)
        queue = self.client.get(reverse(f"admin:{label}_importqueueitem_changelist"))
        self.assertContains(queue, "Unmapped Shop")
        self.assertContains(queue, "Category not mapped")
        self.assertContains(queue, "Return to pending")
        return_url = reverse(f"admin:{label}_queue_status", args=[item.pk, "return"])
        self.assertEqual(self.client.post(return_url).status_code, 302)
        item.refresh_from_db()
        self.assertEqual(item.status, "pending")
        self.assertEqual(item.skip_reason, "")
        self.assertFalse(Business.objects.exists())
