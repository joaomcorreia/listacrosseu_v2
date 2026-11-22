import json
import hashlib
import os
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from listings.services.osm_city_seeder import (
    NL_CITY_PROVINCES,
    OSM_ATTRIBUTION,
    fetch_osm_pbf_places_by_city,
    run_city_dry_run,
    slugify,
    write_review_artifacts,
)


class Command(BaseCommand):
    help = "Fetch and normalize OSM city candidates into review artifacts; never imports records."

    def add_arguments(self, parser):
        parser.add_argument("--city", action="append", required=True, help="City name; repeat for multiple cities.")
        parser.add_argument("--country-code", required=True, help="ISO-3166-1 alpha-2 country code.")
        parser.add_argument("--output-dir", default="imports/review/osm-city-seed", help="Review artifact directory.")
        parser.add_argument("--endpoint", default=None, help="Optional Overpass endpoint.")
        parser.add_argument("--pbf", type=Path, default=None, help="Local .osm.pbf extract; replaces Overpass for extraction.")
        parser.add_argument("--province-pbf-dir", type=Path, default=None, help="Directory containing official <province>-latest.osm.pbf files.")
        parser.add_argument("--city-pbf-dir", type=Path, default=None, help="Directory of cached per-city .osm.pbf extracts created by extract_city_osm_pbf.")
        parser.add_argument("--boundary-dir", type=Path, default=Path("imports/cache/osm-boundaries"), help="Directory containing <city-slug>.geojson boundaries.")
        parser.add_argument("--location-index", default=None, help="PyOsmium location index, for example sparse_file_array,<path>.")

    def handle(self, *args, **options):
        endpoint = options["endpoint"]
        pbf_path = options["pbf"]
        province_pbf_dir = options["province_pbf_dir"]
        city_pbf_dir = options["city_pbf_dir"]
        if sum(bool(value) for value in (pbf_path, province_pbf_dir, city_pbf_dir)) > 1:
            raise CommandError("Use only one of --pbf, --province-pbf-dir, or --city-pbf-dir.")
        if pbf_path and not pbf_path.exists():
            raise CommandError(f"PBF file not found: {pbf_path}")
        output_dir = Path(options["output_dir"])
        combined = []
        reports = []
        pbf_places = {}
        source_by_city = {}
        location_index = options["location_index"] or "flex_mem"
        if pbf_path and not options["location_index"]:
            index_dir = Path("imports/cache/osm-location-index")
            index_dir.mkdir(parents=True, exist_ok=True)
            source_stat = pbf_path.stat()
            fingerprint = f"{source_stat.st_size}-{source_stat.st_mtime_ns}"
            index_path = index_dir / f"{pbf_path.stem}-{fingerprint}.idx"
            metadata_path = index_path.with_suffix(".json")
            metadata = {
                "source": str(pbf_path.resolve()),
                "source_size": source_stat.st_size,
                "source_mtime_ns": source_stat.st_mtime_ns,
                "location_index": "sparse_file_array",
                "index_path": str(index_path.resolve()),
            }
            if not metadata_path.exists() or metadata_path.read_text(encoding="utf-8") != json.dumps(metadata, indent=2) + "\n":
                metadata_path.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
            location_index = f"sparse_file_array,{index_path.resolve()}"
            self.stdout.write(f"Using cached disk-backed location index: {index_path}")
        if pbf_path:
            boundary_paths = {
                slugify(city): options["boundary_dir"] / f"{slugify(city)}.geojson"
                for city in options["city"]
            }
            missing = [str(path) for path in boundary_paths.values() if not path.exists()]
            if missing:
                raise CommandError(f"Missing PBF boundary file(s): {', '.join(missing)}")
            pbf_places = fetch_osm_pbf_places_by_city(pbf_path, boundary_paths, location_index=location_index)
            source_by_city = {slugify(city): pbf_path for city in options["city"]}
        if province_pbf_dir:
            if options["country_code"].upper() != "NL":
                raise CommandError("--province-pbf-dir is currently supported only for country code NL.")
            grouped = {}
            for city in options["city"]:
                city_slug = slugify(city)
                province = NL_CITY_PROVINCES.get(city_slug)
                if not province:
                    raise CommandError(f"No Dutch province mapping configured for city: {city}")
                source = province_pbf_dir / f"{province}-latest.osm.pbf"
                if not source.exists():
                    raise CommandError(f"Province PBF file not found: {source}")
                metadata_path = source.with_suffix(".json")
                try:
                    metadata = json.loads(metadata_path.read_text(encoding="utf-8-sig"))
                except (OSError, ValueError) as exc:
                    raise CommandError(f"Missing or invalid province PBF metadata: {metadata_path}") from exc
                if metadata.get("source_size") != source.stat().st_size or metadata.get("cached_size") != source.stat().st_size:
                    raise CommandError(f"Province PBF size does not match its cache metadata: {source}")
                source_by_city[city_slug] = source
                grouped.setdefault(source, []).append(city)
            for source, cities in grouped.items():
                boundary_paths = {
                    slugify(city): options["boundary_dir"] / f"{slugify(city)}.geojson"
                    for city in cities
                }
                missing = [str(path) for path in boundary_paths.values() if not path.exists()]
                if missing:
                    raise CommandError(f"Missing PBF boundary file(s): {', '.join(missing)}")
                province_location_index = options["location_index"] or self._disk_location_index(source)
                cache_state = self._province_cache_state(source, cities, options["boundary_dir"])
                cache_path = output_dir / ".province-cache" / f"{source.stem.replace('-latest', '')}.json"
                if self._province_cache_is_valid(cache_path, cache_state, output_dir, cities):
                    self.stdout.write(f"Province batch cache hit: {source.stem}")
                    for city in cities:
                        city_dir = output_dir / slugify(city)
                        reports.append(json.loads((city_dir / "summary.json").read_text(encoding="utf-8")))
                        combined.extend(json.loads((city_dir / "candidates.json").read_text(encoding="utf-8")))
                    continue
                province_places = fetch_osm_pbf_places_by_city(
                    source,
                    boundary_paths,
                    location_index=province_location_index,
                )
                for city in cities:
                    city_slug = slugify(city)
                    try:
                        candidates, report = run_city_dry_run(
                            city,
                            options["country_code"],
                            raw_places=province_places.get(city_slug, []),
                        )
                    except Exception as exc:
                        raise CommandError(f"OSM dry run failed for {city}: {exc}") from exc
                    city_dir = output_dir / report["city"]
                    write_review_artifacts(city_dir, candidates, report)
                    combined.extend(candidates)
                    reports.append(report)
                    self.stdout.write(self.style.SUCCESS(
                        f"{city}: raw={report['raw_candidates']} normalized={report['after_chain_non_business_filter']} "
                        f"clean={report['clean_import_candidates']} category_review={report['category_review']}"
                    ))
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                temporary_cache_path = cache_path.with_suffix(".tmp")
                temporary_cache_path.write_text(json.dumps(cache_state, indent=2) + "\n", encoding="utf-8")
                os.replace(temporary_cache_path, cache_path)
            combined_report = {"source": "OpenStreetMap province PBF", "attribution": OSM_ATTRIBUTION, "cities": reports}
            write_review_artifacts(output_dir / "combined", combined, combined_report)
            self.stdout.write(f"Review artifacts: {output_dir.resolve()}")
            self.stdout.write(f"Attribution required before publication: {OSM_ATTRIBUTION}")
            self.stdout.write("No database writes were performed. This command is dry-run only.")
            return
        for city in options["city"]:
            try:
                city_slug = slugify(city)
                city_pbf_path = city_pbf_dir / f"{city_slug}.osm.pbf" if city_pbf_dir else source_by_city.get(city_slug)
                if city_pbf_path and not city_pbf_path.exists():
                    raise CommandError(f"City PBF file not found: {city_pbf_path}")
                boundary_path = options["boundary_dir"] / f"{city_slug}.geojson" if city_pbf_path else None
                candidates, report = run_city_dry_run(
                    city,
                    options["country_code"],
                    endpoint=endpoint or "https://overpass-api.de/api/interpreter",
                    pbf_path=city_pbf_path,
                    boundary_path=boundary_path,
                    raw_places=pbf_places.get(city_slug) if source_by_city and not city_pbf_dir else None,
                    location_index=location_index,
                )
            except Exception as exc:
                raise CommandError(f"OSM dry run failed for {city}: {exc}") from exc
            city_dir = output_dir / report["city"]
            write_review_artifacts(city_dir, candidates, report)
            combined.extend(candidates)
            reports.append(report)
            self.stdout.write(self.style.SUCCESS(
                f"{city}: raw={report['raw_candidates']} normalized={report['after_chain_non_business_filter']} "
                f"clean={report['clean_import_candidates']} category_review={report['category_review']}"
            ))

        combined_report = {"source": "OpenStreetMap PBF" if (pbf_path or province_pbf_dir or city_pbf_dir) else "OpenStreetMap Overpass", "attribution": OSM_ATTRIBUTION, "cities": reports}
        write_review_artifacts(output_dir / "combined", combined, combined_report)
        self.stdout.write(f"Review artifacts: {output_dir.resolve()}")
        self.stdout.write(f"Attribution required before publication: {OSM_ATTRIBUTION}")
        self.stdout.write("No database writes were performed. This command is dry-run only.")

    def _disk_location_index(self, source: Path) -> str:
        index_dir = Path("imports/cache/osm-location-index")
        index_dir.mkdir(parents=True, exist_ok=True)
        source_stat = source.stat()
        fingerprint = f"{source_stat.st_size}-{source_stat.st_mtime_ns}"
        index_path = index_dir / f"{source.stem}-{fingerprint}.idx"
        metadata_path = index_path.with_suffix(".json")
        metadata = {
            "source": str(source.resolve()),
            "source_size": source_stat.st_size,
            "source_mtime_ns": source_stat.st_mtime_ns,
            "location_index": "sparse_file_array",
            "index_path": str(index_path.resolve()),
        }
        if not metadata_path.exists() or metadata_path.read_text(encoding="utf-8") != json.dumps(metadata, indent=2) + "\n":
            metadata_path.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
        self.stdout.write(f"Using disk-backed location index: {index_path}")
        return f"sparse_file_array,{index_path.resolve()}"

    def _province_cache_state(self, source: Path, cities: list[str], boundary_dir: Path) -> dict:
        source_stat = source.stat()
        boundaries = {}
        for city in cities:
            path = boundary_dir / f"{slugify(city)}.geojson"
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            boundaries[slugify(city)] = {
                "path": str(path.resolve()),
                "sha256": digest,
                "size": path.stat().st_size,
                "mtime_ns": path.stat().st_mtime_ns,
            }
        return {
            "source": str(source.resolve()),
            "source_size": source_stat.st_size,
            "source_mtime_ns": source_stat.st_mtime_ns,
            "cities": sorted(slugify(city) for city in cities),
            "boundaries": boundaries,
            "complete": True,
        }

    def _province_cache_is_valid(self, cache_path: Path, state: dict, output_dir: Path, cities: list[str]) -> bool:
        try:
            cached = json.loads(cache_path.read_text(encoding="utf-8"))
            if cached != state or not cached.get("complete"):
                return False
            return all(
                (output_dir / slugify(city) / "summary.json").is_file()
                and (output_dir / slugify(city) / "candidates.json").is_file()
                for city in cities
            )
        except (OSError, ValueError):
            return False
