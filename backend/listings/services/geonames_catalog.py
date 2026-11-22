"""Safe, idempotent GeoNames populated-place catalogue synchronisation."""

from __future__ import annotations

import re
import unicodedata
import zipfile
from collections.abc import Iterator
from pathlib import Path

from django.db import transaction
from django.utils.text import slugify

from listings.models import City, Country


GEONAMES_DUMP_URL = "https://download.geonames.org/export/dump/{code}.zip"
ALLOWED_CODES = {"PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5", "PPLC"}
DISTRICT_WORDS = re.compile(r"\b(?:arrondissement|quartier|neighbourhood|neighborhood|wijk|buurt|section|district|bairro|hameau)\b", re.I)


def normalize(value: str) -> str:
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9]+", " ", value.casefold().replace("’", "'")).strip()


def is_usable_place(row: dict) -> bool:
    return row["feature_class"] == "P" and row["feature_code"] in ALLOWED_CODES and not DISTRICT_WORDS.search(row["name"])


def iter_places(archive_path: Path, country_code: str) -> Iterator[dict]:
    with zipfile.ZipFile(archive_path) as archive:
        with archive.open(f"{country_code}.txt") as stream:
            for raw in stream:
                fields = raw.decode("utf-8").rstrip("\n").split("\t")
                if len(fields) < 19:
                    continue
                row = {
                    "geonames_id": int(fields[0]), "name": fields[1].strip(), "ascii_name": fields[2].strip(),
                    "alternate_names": [name for name in fields[3].split(",") if name],
                    "latitude": float(fields[4]), "longitude": float(fields[5]),
                    "feature_class": fields[6], "feature_code": fields[7], "country_code": fields[8],
                    "admin1_code": fields[10], "admin2_code": fields[11], "admin3_code": fields[12], "admin4_code": fields[13],
                    "population": int(fields[14] or 0),
                }
                if row["country_code"] == country_code and is_usable_place(row):
                    yield row


def _city_name_index(country: Country) -> dict[str, list[City]]:
    index: dict[str, list[City]] = {}
    for city in City.objects.filter(country=country):
        for name in [city.name, city.slug, city.ascii_name, *city.localized_names.values(), *city.localized_slugs.values(), *city.alternate_names]:
            key = normalize(name)
            if key:
                index.setdefault(key, []).append(city)
    return index


def reconcile_place(country: Country, row: dict, index: dict[str, list[City]]) -> tuple[City | None, str]:
    by_id = City.objects.filter(geonames_id=row["geonames_id"]).first()
    if by_id:
        return by_id, "source_id"
    direct = index.get(normalize(row["name"]), [])
    if len(direct) == 1:
        return direct[0], "exact_name"
    aliases = {city.id for name in [row["ascii_name"], *row["alternate_names"]] for city in index.get(normalize(name), [])}
    if len(aliases) == 1:
        return City.objects.get(pk=aliases.pop()), "alternate_name"
    return None, "ambiguous" if direct or aliases else "new"


def _available_slug(country: Country, name: str, geonames_id: int) -> str:
    base = slugify(name) or f"place-{geonames_id}"
    if not City.objects.filter(country=country, slug=base).exists():
        return base
    suffix = f"-{geonames_id}"
    return f"{base[:150 - len(suffix)]}{suffix}"


@transaction.atomic
def sync_country(*, country: Country, archive_path: Path, dry_run: bool = False) -> dict[str, int]:
    index = _city_name_index(country)
    summary = {"examined": 0, "created": 0, "matched": 0, "ambiguous": 0, "skipped_duplicate_source": 0}
    source_url = GEONAMES_DUMP_URL.format(code=country.code)
    seen_ids: set[int] = set()
    for row in iter_places(archive_path, country.code):
        summary["examined"] += 1
        if row["geonames_id"] in seen_ids:
            summary["skipped_duplicate_source"] += 1
            continue
        seen_ids.add(row["geonames_id"])
        city, classification = reconcile_place(country, row, index)
        if classification == "ambiguous":
            summary["ambiguous"] += 1
            continue
        values = {
            "geonames_id": row["geonames_id"], "ascii_name": row["ascii_name"], "alternate_names": row["alternate_names"][:100],
            "latitude": row["latitude"], "longitude": row["longitude"], "population": row["population"] or None,
            "feature_code": row["feature_code"], "admin1_code": row["admin1_code"], "admin2_code": row["admin2_code"],
            "admin3_code": row["admin3_code"], "admin4_code": row["admin4_code"], "source_name": "GeoNames", "source_url": source_url,
        }
        if city:
            summary["matched"] += 1
            if not dry_run:
                City.objects.filter(pk=city.pk).update(**values)
            continue
        summary["created"] += 1
        if not dry_run:
            city = City.objects.create(
                country=country,
                name=row["name"],
                slug=_available_slug(country, row["name"], row["geonames_id"]),
                **values,
            )
            for term in [city.name, city.slug, city.ascii_name, *city.alternate_names]:
                key = normalize(term)
                if key:
                    index.setdefault(key, []).append(city)
    if dry_run:
        transaction.set_rollback(True)
    return summary
