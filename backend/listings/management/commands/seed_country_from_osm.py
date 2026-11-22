import csv
import hashlib
import json
import os
import time
from collections import defaultdict
from dataclasses import asdict
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.utils.text import slugify

from listings.models import City, Country
from listings.services.osm_city_seeder import (
    OSM_ATTRIBUTION,
    Candidate,
    fetch_osm_pbf_places_country,
    normalize_place,
    normalize_text,
    rejection_reason_for_place,
    run_city_dry_run,
    write_review_artifacts,
)


class Command(BaseCommand):
    help = "Prepare a whole-country OSM candidate/review batch without importing businesses."

    def add_arguments(self, parser):
        parser.add_argument("--country-code", required=True)
        parser.add_argument("--pbf", type=Path, required=True)
        parser.add_argument("--output-dir", type=Path, default=Path("imports/review/osm-country-seed"))
        parser.add_argument("--location-index", default="flex_mem")

    def handle(self, *args, **options):
        country_code = options["country_code"].upper()
        pbf = options["pbf"]
        if not pbf.exists():
            raise CommandError(f"PBF file not found: {pbf}")
        country = Country.objects.filter(code__iexact=country_code).first()
        if country is None:
            raise CommandError(f"Country code is not present in the existing country table: {country_code}")

        started = time.perf_counter()
        source_stat = pbf.stat()
        source_sha256 = hashlib.sha256(pbf.read_bytes()).hexdigest()
        places = fetch_osm_pbf_places_country(pbf, location_index=options["location_index"])
        grouped: dict[str, list] = defaultdict(list)
        unresolved_places = []
        for place in places:
            tags = place.tags
            locality = next((tags.get(key, "").strip() for key in ("addr:city", "addr:town", "addr:village", "addr:municipality") if tags.get(key, "").strip()), "")
            if locality:
                canonical_slug = self._canonical_city_slug(country, locality)
                grouped[canonical_slug or slugify(locality)].append((canonical_slug or locality, place))
            else:
                unresolved_places.append(place)

        all_candidates: list[Candidate] = []
        reports = []
        rejected = defaultdict(int)
        for place in places:
            if reason := rejection_reason_for_place(place):
                rejected[reason] += 1

        for city_slug, entries in sorted(grouped.items()):
            locality = entries[0][0]
            candidates, report = run_city_dry_run(
                locality,
                country_code,
                raw_places=[place for _, place in entries],
            )
            for candidate in candidates:
                candidate.city_slug = city_slug
            all_candidates.extend(candidates)
            reports.append(report | {"locality": locality, "canonical_city": bool(City.objects.filter(country=country, slug=city_slug).exists())})

        unresolved_candidates = []
        fetched_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        for place in unresolved_places:
            candidate = normalize_place(place, "", fetched_at)
            if candidate:
                unresolved_candidates.append(candidate)
        all_candidates.extend(unresolved_candidates)

        canonical_city_slugs = set(City.objects.filter(country=country).values_list("slug", flat=True))
        clean = [candidate for candidate in all_candidates if candidate.city_slug in canonical_city_slugs and candidate.category_slug and candidate.duplicate_status == "clean"]
        review = [candidate for candidate in all_candidates if candidate not in clean]
        location_review = sum(candidate.city_slug not in canonical_city_slugs for candidate in all_candidates)
        category_review = sum(not candidate.category_slug for candidate in all_candidates)
        output_dir: Path = options["output_dir"] / country_code.lower()
        clean_dir = output_dir / "clean"
        review_dir = output_dir / "review"
        self._write_json(output_dir / "raw-candidates.json", [asdict(place) for place in places])
        self._write_json(output_dir / "source.json", {
            "source": str(pbf.resolve()), "source_url": "https://download.geofabrik.de/europe/luxembourg-latest.osm.pbf",
            "source_size": source_stat.st_size, "source_mtime_ns": source_stat.st_mtime_ns,
            "sha256": source_sha256, "attribution": OSM_ATTRIBUTION,
        })
        write_review_artifacts(clean_dir, clean, {"country": country_code, "kind": "clean", "count": len(clean)})
        write_review_artifacts(review_dir, review, {"country": country_code, "kind": "review", "count": len(review)})
        summary = {
            "country": country_code,
            "source": str(pbf.resolve()),
            "source_url": "https://download.geofabrik.de/europe/luxembourg-latest.osm.pbf",
            "source_size": source_stat.st_size,
            "source_mtime_ns": source_stat.st_mtime_ns,
            "source_sha256": source_sha256,
            "raw_extracted": len(places),
            "normalized_candidates": len(all_candidates),
            "clean_candidates": len(clean),
            "review_candidates": len(review),
            "unresolved_location": location_review,
            "unresolved_category": category_review,
            "existing_duplicates": sum(candidate.duplicate_status == "existing_duplicate" for candidate in all_candidates),
            "incoming_duplicates": sum(candidate.duplicate_status == "incoming_duplicate" for candidate in all_candidates),
            "ambiguous_duplicates": sum(candidate.duplicate_status == "ambiguous_duplicate" for candidate in all_candidates),
            "website_status": self._counts(candidate.website_status for candidate in clean),
            "rejected": dict(sorted(rejected.items())),
            "cities": reports,
            "city_groups_without_address_locality": len(unresolved_places),
            "elapsed_seconds": round(time.perf_counter() - started, 3),
            "attribution": OSM_ATTRIBUTION,
        }
        self._write_json(output_dir / "summary.json", summary)
        self.stdout.write(self.style.SUCCESS(f"Luxembourg candidates: raw={len(places)} clean={len(clean)} review={len(review)}"))
        self.stdout.write(f"Clean artifact: {(clean_dir / 'candidates.json').resolve()}")
        self.stdout.write(f"Website status: {summary['website_status']}")
        self.stdout.write("No database writes were performed. This command is preparation only.")

    @staticmethod
    def _counts(values):
        counts = defaultdict(int)
        for value in values:
            counts[value] += 1
        return dict(sorted(counts.items()))

    @staticmethod
    def _canonical_city_slug(country, locality):
        normalized = normalize_text(locality)
        aliases = {"luxembourg": "luxembourg-city", "ville de luxembourg": "luxembourg-city"}
        if normalized in aliases and City.objects.filter(country=country, slug=aliases[normalized]).exists():
            return aliases[normalized]
        for city in City.objects.filter(country=country).only("slug", "name"):
            if normalized in {normalize_text(city.name), normalize_text(city.slug.replace("-", " "))}:
                return city.slug
        return ""

    @staticmethod
    def _write_json(path: Path, payload):
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(temporary, path)
