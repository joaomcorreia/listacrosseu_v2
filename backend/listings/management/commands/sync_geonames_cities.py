from __future__ import annotations

import json
import shutil
import urllib.request
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from listings.models import Country
from listings.services.geonames_catalog import GEONAMES_DUMP_URL, sync_country


class Command(BaseCommand):
    help = "Synchronise the canonical City catalogue from cached official GeoNames country dumps."

    def add_arguments(self, parser):
        parser.add_argument("--country", action="append", dest="countries")
        parser.add_argument("--download", action="store_true")
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--report", default="")

    def handle(self, *args, **options):
        codes = [code.upper() for code in (options["countries"] or Country.objects.exclude(code="").values_list("code", flat=True))]
        cache = Path(__file__).resolve().parents[3] / "imports" / "reference" / "geonames"
        cache.mkdir(parents=True, exist_ok=True)
        report = {}
        for code in codes:
            country = Country.objects.filter(code=code).first()
            if not country:
                raise CommandError(f"Unknown Country code: {code}")
            archive = cache / f"{code}.zip"
            if not archive.exists():
                if not options["download"]:
                    raise CommandError(f"Missing cache file {archive}; rerun with --download.")
                self.stdout.write(f"Downloading {GEONAMES_DUMP_URL.format(code=code)}")
                with urllib.request.urlopen(GEONAMES_DUMP_URL.format(code=code)) as response, archive.open("wb") as stream:
                    shutil.copyfileobj(response, stream)
            report[code] = sync_country(country=country, archive_path=archive, dry_run=options["dry_run"])
            self.stdout.write(f"{code}: {report[code]}")
        if options["report"]:
            report_path = Path(options["report"])
            report_path.parent.mkdir(parents=True, exist_ok=True)
            report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
