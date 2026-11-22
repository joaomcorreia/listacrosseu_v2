"""Persist reviewed OSM discovery artifacts as staff-only queue items, never listings."""

import csv
import hashlib
import json
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from listings.models import Business, Category, Country
from one_record_import.models import ImportQueueItem, ImportedSource
from one_record_import.service import ReviewError, parse_source


class Command(BaseCommand):
    help = "Dry-run or persist an existing OSM review CSV/JSON in the staff import queue; never creates listings."

    def add_arguments(self, parser):
        parser.add_argument("--file", required=True, type=Path)
        parser.add_argument("--expected-sha256", required=True)
        parser.add_argument("--country-code", help="Required for native discovery JSON without a country column.")
        parser.add_argument("--dataset-label", help="Required for native discovery JSON without a dataset column.")
        parser.add_argument("--staff-id", type=int, help="Active staff user attributed to persisted candidates.")
        parser.add_argument("--confirm-queue", action="store_true", help="Persist queue items only; does not create Business rows.")

    def handle(self, *args, **options):
        path = options["file"]
        if not path.is_file() or path.suffix.lower() not in {".csv", ".json"}:
            raise CommandError("Use an existing .csv or .json review artifact.")
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest.lower() != options["expected_sha256"].lower():
            raise CommandError("Review artifact SHA-256 does not match; no queue items were saved.")
        if path.suffix.lower() == ".csv":
            with path.open(encoding="utf-8-sig", newline="") as stream:
                rows = list(csv.DictReader(stream))
        else:
            rows = json.loads(path.read_text(encoding="utf-8-sig"))
            if not isinstance(rows, list):
                raise CommandError("JSON review artifact must contain a candidate list.")
            if not options["country_code"] or not options["dataset_label"]:
                raise CommandError("Native JSON requires --country-code and --dataset-label.")
        staff = None
        if options["confirm_queue"]:
            staff = get_user_model().objects.filter(pk=options["staff_id"], is_active=True, is_staff=True).first()
            if staff is None:
                raise CommandError("--confirm-queue requires --staff-id for an active staff user.")
        countries = {country.code.upper(): country for country in Country.objects.all() if country.code}
        categories = {category.slug: category for category in Category.objects.all()}
        existing = set(Business.objects.filter(source="openstreetmap").values_list("external_id", flat=True))
        existing.update(ImportedSource.objects.values_list("source_id", flat=True))
        queued = set(ImportQueueItem.objects.values_list("source_id", flat=True))
        seen = set()
        pending = []
        held = []
        counts = {"input": len(rows), "already_listed": 0, "already_queued": 0, "repeated": 0, "invalid": 0}

        for row in rows:
            if not isinstance(row, dict):
                counts["invalid"] += 1
                continue
            try:
                source_id, source_url, _, _ = parse_source(str(row.get("source_id") or ""))
            except ReviewError:
                counts["invalid"] += 1
                continue
            if source_id in seen:
                counts["repeated"] += 1
                continue
            seen.add(source_id)
            if source_id in existing:
                counts["already_listed"] += 1
                continue
            if source_id in queued:
                counts["already_queued"] += 1
                continue
            country_code = str(row.get("country") or options["country_code"] or "").upper()
            category_slug = str(row.get("category_slug") or "")
            country = countries.get(country_code)
            category = categories.get(category_slug)
            dataset = str(row.get("dataset") or options["dataset_label"] or "Native OSM review")[:120]
            name = str(row.get("business_name") or row.get("name") or "").strip()
            city = str(row.get("city") or row.get("city_slug") or "").strip()
            address = str(row.get("address") or "").strip()
            confidence = str(row.get("confidence") or row.get("classification_confidence") or "HIGH").upper()
            duplicate = str(row.get("duplicate_status") or "").upper()
            sensitive = str(row.get("sensitive_review_required") or "").lower() in {"true", "1", "yes"}
            good_duplicate = duplicate in {"NEW", "LIKELY_DISTINCT_BRANCH", "CLEAN"}
            reasons = []
            if not name:
                reasons.append("No business name")
            if not country:
                reasons.append("Country not mapped")
            if not category:
                reasons.append("Category not mapped")
            if not city:
                reasons.append("Locality not verified")
            if confidence != "HIGH":
                reasons.append(f"Source confidence: {confidence}")
            if not good_duplicate:
                reasons.append(f"Duplicate review: {duplicate or 'unknown'}")
            if sensitive:
                reasons.append("Sensitive-category review")
            if len(name) > 255 or len(city) > 120 or len(address) > 255:
                reasons.append("Display field exceeds queue limit; original retained")
            item = ImportQueueItem(
                source_id=source_id, source_url=source_url, name=name[:255] or source_id,
                city_name=city[:120], address=address[:255], country=country, category=category,
                status="held" if reasons else "pending", skip_reason="; ".join(reasons)[:500],
                origin_dataset=dataset,
                source_snapshot={"artifact_sha256": digest, "row": row}, created_by=staff,
            )
            (held if reasons else pending).append(item)

        self.stdout.write(
            f"Artifact {path.name} sha256={digest} input={counts['input']} "
            f"already_listed={counts['already_listed']} already_queued={counts['already_queued']} "
            f"repeated={counts['repeated']} invalid={counts['invalid']} "
            f"pending={len(pending)} held={len(held)}"
        )
        if not options["confirm_queue"]:
            self.stdout.write("Dry run only. No queue items or listings were created.")
            return
        if counts["invalid"]:
            raise CommandError("Invalid source rows require correction; no queue items were saved.")
        with transaction.atomic():
            # Re-check exact IDs inside the write transaction; no existing row is overwritten.
            ids = {item.source_id for item in pending + held}
            if (Business.objects.filter(source="openstreetmap", external_id__in=ids).exists()
                    or ImportedSource.objects.filter(source_id__in=ids).exists()
                    or ImportQueueItem.objects.filter(source_id__in=ids).exists()):
                raise CommandError("A source changed since planning. Re-run the dry run; no rows were saved.")
            ImportQueueItem.objects.bulk_create(pending + held, batch_size=500)
        self.stdout.write(self.style.SUCCESS(
            f"Saved {len(pending)} pending and {len(held)} held source candidates; zero listings created."
        ))
