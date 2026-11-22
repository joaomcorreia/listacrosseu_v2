import json
import os
import time
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from listings.services.osm_city_seeder import is_business_candidate_tags


class Command(BaseCommand):
    help = "Create a cached reduced OSM PBF containing the seeder's business candidates and required node references."

    def add_arguments(self, parser):
        parser.add_argument("--source", type=Path, required=True, help="Country .osm.pbf source file.")
        parser.add_argument("--output", type=Path, required=True, help="Reduced .osm.pbf output file.")
        parser.add_argument("--refresh", action="store_true", help="Rebuild even when the fingerprinted cache is current.")

    def handle(self, *args, **options):
        source = options["source"]
        output = options["output"]
        if not source.is_file():
            raise CommandError(f"OSM PBF not found: {source}")

        source_stat = source.stat()
        metadata = {
            "source": str(source.resolve()),
            "source_size": source_stat.st_size,
            "source_mtime_ns": source_stat.st_mtime_ns,
            "candidate_tag_keys": ["amenity", "shop", "craft", "office", "healthcare", "leisure", "tourism"],
            "output": str(output.resolve()),
        }
        metadata_path = output.with_suffix(".json")
        if not options["refresh"] and output.is_file() and metadata_path.is_file():
            try:
                cached = json.loads(metadata_path.read_text(encoding="utf-8"))
                if all(cached.get(key) == value for key, value in metadata.items()):
                    self.stdout.write(f"Cache hit: {output}")
                    return
            except (OSError, ValueError):
                pass

        output.parent.mkdir(parents=True, exist_ok=True)
        temporary = output.with_name(f"{output.name}.tmp")
        if temporary.exists():
            temporary.unlink()
        started = time.perf_counter()
        try:
            import osmium
        except ImportError as exc:  # pragma: no cover - environment-specific guard
            raise CommandError("The project environment must provide PyOsmium for candidate preprocessing.") from exc

        candidate_nodes = set()
        candidate_ways = set()
        referenced_nodes = set()

        class SelectionHandler(osmium.SimpleHandler):
            def node(self, node):
                if is_business_candidate_tags({str(tag.k): str(tag.v) for tag in node.tags}):
                    candidate_nodes.add(int(node.id))

            def way(self, way):
                tags = {str(tag.k): str(tag.v) for tag in way.tags}
                if not is_business_candidate_tags(tags):
                    return
                candidate_ways.add(int(way.id))
                referenced_nodes.update(int(ref.ref) for ref in way.nodes)

        SelectionHandler().apply_file(os.fspath(source), locations=False)

        class WriteHandler(osmium.SimpleHandler):
            def __init__(self, writer):
                super().__init__()
                self.writer = writer

            def node(self, node):
                if int(node.id) in candidate_nodes or int(node.id) in referenced_nodes:
                    self.writer.add_node(node)

            def way(self, way):
                if int(way.id) in candidate_ways:
                    self.writer.add_way(way)

        try:
            with osmium.SimpleWriter(temporary, overwrite=True) as writer:
                WriteHandler(writer).apply_file(os.fspath(source), locations=False)
            os.replace(temporary, output)
        except Exception:
            if temporary.exists():
                temporary.unlink()
            raise

        metadata.update({
            "candidate_nodes": len(candidate_nodes),
            "candidate_ways": len(candidate_ways),
            "referenced_nodes": len(referenced_nodes),
            "elapsed_seconds": round(time.perf_counter() - started, 3),
            "output_size": output.stat().st_size,
        })
        metadata_path.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
        self.stdout.write(self.style.SUCCESS(
            f"Wrote {output} ({output.stat().st_size} bytes); nodes={len(candidate_nodes)}, "
            f"ways={len(candidate_ways)}, referenced_nodes={len(referenced_nodes)}, "
            f"elapsed={metadata['elapsed_seconds']}s"
        ))
