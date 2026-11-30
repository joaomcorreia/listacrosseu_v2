"""Generate the ten public Django sitemaps as a validated immutable snapshot."""
try:
    import fcntl
except ImportError:  # Windows development can run validators but not the systemd worker.
    fcntl = None
import json
import logging
import os
from pathlib import Path
try:
    import resource
except ImportError:  # Resource metrics are recorded on the Linux production host.
    resource = None
import shutil
import tempfile
import time
from urllib.parse import urlparse
import uuid
import xml.etree.ElementTree as ET

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.test import RequestFactory
from django.urls import reverse
from django.utils import timezone
from django.contrib.sitemaps.views import sitemap as django_sitemap

from listings.sitemaps import sitemaps

logger = logging.getLogger(__name__)
NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
MAX_XML_BYTES = 50 * 1024 * 1024
MAX_URLS = 50_000
MAX_GENERATIONS = 3


def validate_xml(data, expected_root, expected_host):
    if not data or len(data) > MAX_XML_BYTES:
        raise ValueError("empty or oversized XML")
    root = ET.fromstring(data)
    if root.tag != f"{{{NS}}}{expected_root}":
        raise ValueError("unexpected sitemap XML root")
    entry_tag = "url" if expected_root == "urlset" else "sitemap"
    entries = root.findall(f"./{{{NS}}}{entry_tag}")
    if len(entries) > MAX_URLS:
        raise ValueError("sitemap entry limit exceeded")
    locations = []
    for entry in entries:
        node = entry.find(f"./{{{NS}}}loc")
        if node is None:
            raise ValueError("sitemap entry has no location")
        value = (node.text or "").strip()
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or parsed.netloc.lower() != expected_host.lower():
            raise ValueError("sitemap location host is invalid")
        path = parsed.path
        if path.endswith("/") and path not in {f"/{lang}/" for lang in ("en", "pt", "nl", "fr", "de", "es")}:
            raise ValueError("sitemap contains a noncanonical trailing slash")
        locations.append(value)
    if len(locations) != len(set(locations)):
        raise ValueError("sitemap contains duplicate locations")
    return len(entries)


def _deduplicate_sitemap_urls(data):
    root = ET.fromstring(data)
    if root.tag != f"{{{NS}}}urlset":
        return data, 0
    seen = {}
    removed = 0
    for entry in list(root):
        node = entry.find(f"./{{{NS}}}loc")
        value = (node.text or "").strip() if node is not None else None
        if value is None:
            continue
        previous = seen.get(value)
        if previous is None:
            seen[value] = entry
            continue
        if previous is entry:
            continue

        previous_lastmod = previous.find(f"./{{{NS}}}lastmod")
        current_lastmod = entry.find(f"./{{{NS}}}lastmod")
        previous_value = previous_lastmod.text if previous_lastmod is not None else ""
        current_value = current_lastmod.text if current_lastmod is not None else ""
        if current_value and current_value > previous_value:
            root.remove(previous)
            seen[value] = entry
        else:
            root.remove(entry)
        removed += 1
    if removed:
        ET.register_namespace("", NS)
        data = ET.tostring(root, encoding="utf-8", xml_declaration=True)
    return data, removed


def _render_index(origin, generated_at):
    root = ET.Element(f"{{{NS}}}sitemapindex")
    for section in sitemaps:
        entry = ET.SubElement(root, f"{{{NS}}}sitemap")
        path = reverse("django.contrib.sitemaps.views.sitemap", kwargs={"section": section})
        ET.SubElement(entry, f"{{{NS}}}loc").text = f"{origin}{path}"
        ET.SubElement(entry, f"{{{NS}}}lastmod").text = generated_at
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def _make_request(origin):
    parsed = urlparse(origin)
    if not parsed.scheme or not parsed.netloc:
        raise ValueError("PUBLIC_SITE_URL must be an absolute URL")
    request = RequestFactory().get("/sitemap.xml", secure=parsed.scheme == "https", HTTP_HOST=parsed.netloc)
    request.META["SERVER_NAME"] = parsed.hostname or "localhost"
    request.META["SERVER_PORT"] = str(parsed.port or (443 if parsed.scheme == "https" else 80))
    request.META["wsgi.url_scheme"] = parsed.scheme
    return request


def _render_response_content(response):
    if not getattr(response, "is_rendered", True):
        response.render()
    return response.content


def _read_status(path):
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def _atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=".status-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(value, handle, sort_keys=True)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(name, path)
    finally:
        try:
            os.unlink(name)
        except FileNotFoundError:
            pass


def _request_stamp(marker):
    try:
        return marker.stat().st_mtime_ns
    except FileNotFoundError:
        return None


def _wait_for_marker_stability(marker, seconds, deadline):
    stamp = _request_stamp(marker)
    if stamp is None or seconds <= 0:
        return stamp
    stable_since = time.monotonic()
    while time.monotonic() < deadline:
        time.sleep(1)
        current = _request_stamp(marker)
        if current != stamp:
            stamp = current
            stable_since = time.monotonic()
        elif time.monotonic() - stable_since >= seconds:
            return stamp
    raise TimeoutError("sitemap change marker did not become stable before the generation deadline")


def _switch_current(root, generation_name):
    temporary_link = root / f".current-{uuid.uuid4().hex}"
    temporary_link.symlink_to(Path("generations") / generation_name, target_is_directory=True)
    try:
        os.replace(temporary_link, root / "current")
    finally:
        try:
            temporary_link.unlink(missing_ok=True)
        except OSError:
            pass


def _set_sitemap_permissions(generation_dir):
    """Allow the web server to read the validated XML snapshot."""
    for path in generation_dir.iterdir():
        if not path.is_file():
            raise ValueError("sitemap generation contains an unexpected non-file entry")
        path.chmod(0o644)
    generation_dir.chmod(0o755)


def _prune_generations(root, keep=MAX_GENERATIONS):
    generations = root / "generations"
    current = (root / "current").resolve()
    dirs = sorted((p for p in generations.iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime_ns, reverse=True)
    ordered = [p for p in dirs if p.resolve() == current] + [p for p in dirs if p.resolve() != current]
    keep_paths = {p.resolve() for p in ordered[:max(2, keep)]}
    for path in dirs:
        if path.resolve() not in keep_paths:
            shutil.rmtree(path)


class Command(BaseCommand):
    help = "Generate and atomically publish a validated sitemap snapshot."

    def add_arguments(self, parser):
        parser.add_argument("--debounce-seconds", type=int, default=30)
        parser.add_argument("--max-runtime-seconds", type=int, default=300)
        parser.add_argument("--max-generations", type=int, default=MAX_GENERATIONS)

    def handle(self, *args, **options):
        configured_root = os.environ.get("LISTACROSSEU_SITEMAP_ROOT", "").strip()
        if not configured_root or not Path(configured_root).is_absolute():
            raise CommandError("Set LISTACROSSEU_SITEMAP_ROOT to the persistent shared sitemap directory.")
        root = Path(configured_root)
        generations = root / "generations"
        state_dir = root / "state"
        root.mkdir(parents=True, exist_ok=True)
        generations.mkdir(parents=True, exist_ok=True)
        state_dir.mkdir(parents=True, exist_ok=True)
        status_path = state_dir / "status.json"
        marker = state_dir / "regenerate.request"
        lock_path = state_dir / "generate.lock"

        with lock_path.open("a+b") as lock:
            try:
                if fcntl is None:
                    raise CommandError("Sitemap generation requires a POSIX host.")
                fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as exc:
                raise CommandError("Another sitemap generation job is active.") from exc
            self._generate(root, generations, marker, status_path, options)

    def _generate(self, root, generations, marker, status_path, options):
        prior = _read_status(status_path)
        started = timezone.now()
        deadline = time.monotonic() + options["max_runtime_seconds"]
        origin = str(getattr(settings, "PUBLIC_SITE_URL", "")).rstrip("/")
        host = urlparse(origin).netloc
        if not host:
            raise CommandError("PUBLIC_SITE_URL must be configured for sitemap generation.")
        try:
            for attempt in range(1, 5):
                stamp = _wait_for_marker_stability(marker, options["debounce_seconds"], deadline)
                request = _make_request(origin)
                generation_started = time.monotonic()
                generated_at = timezone.now().isoformat()
                temp_dir = Path(tempfile.mkdtemp(prefix=".building-", dir=generations))
                stage = "render"
                counts = {}
                duplicates_removed = {}
                try:
                    index_data = _render_index(origin, generated_at)
                    counts["index"] = validate_xml(index_data, "sitemapindex", host)
                    (temp_dir / "sitemap.xml").write_bytes(index_data)
                    for section in sitemaps:
                        response = django_sitemap(request, sitemaps=sitemaps, section=section)
                        if response.status_code != 200:
                            raise ValueError(f"{section} shard returned HTTP {response.status_code}")
                        data = _render_response_content(response)
                        data, duplicate_count = _deduplicate_sitemap_urls(data)
                        if duplicate_count:
                            duplicates_removed[section] = duplicate_count
                        stage = f"validate:{section}"
                        counts[section] = validate_xml(data, "urlset", host)
                        (temp_dir / f"sitemap-{section}.xml").write_bytes(data)
                    stage = "change-check"
                    if _request_stamp(marker) != stamp:
                        shutil.rmtree(temp_dir, ignore_errors=True)
                        if time.monotonic() >= deadline or attempt == 4:
                            raise TimeoutError("sitemap data changed repeatedly during generation")
                        continue
                    stage = "publish"
                    _set_sitemap_permissions(temp_dir)
                    generation_name = timezone.now().strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:8]
                    final_dir = generations / generation_name
                    os.replace(temp_dir, final_dir)
                    _switch_current(root, generation_name)
                    stage = "retention"
                    retention_error = None
                    try:
                        _prune_generations(root, options["max_generations"])
                    except OSError as cleanup_error:
                        retention_error = type(cleanup_error).__name__
                        logger.error("Sitemap generation retention cleanup failed (%s).", retention_error)
                    elapsed = time.monotonic() - generation_started
                    usage = resource.getrusage(resource.RUSAGE_SELF) if resource else None
                    success = {
                        **prior,
                        "last_attempt_at": started.isoformat(),
                        "last_success_at": timezone.now().isoformat(),
                        "last_failure": None,
                        "generation": generation_name,
                        "counts": counts,
                        "duplicates_removed": duplicates_removed,
                        "total_urls": sum(counts.get(name, 0) for name in sitemaps),
                        "bytes": sum(p.stat().st_size for p in final_dir.glob("*.xml")),
                        "duration_seconds": round(elapsed, 3),
                        "cpu_user_seconds": round(usage.ru_utime, 3) if usage else None,
                        "cpu_system_seconds": round(usage.ru_stime, 3) if usage else None,
                        "max_rss_kb": usage.ru_maxrss if usage else None,
                        "retained_generations": len([p for p in generations.iterdir() if p.is_dir()]),
                        "retention_warning": retention_error,
                    }
                    _atomic_json(status_path, success)
                    logger.info("Sitemap generation succeeded: generation=%s counts=%s duplicates_removed=%s duration_seconds=%.3f max_rss_kb=%s", generation_name, counts, duplicates_removed, elapsed, usage.ru_maxrss if usage else 0)
                    return
                except Exception:
                    if temp_dir.exists():
                        shutil.rmtree(temp_dir, ignore_errors=True)
                    raise
            raise TimeoutError("sitemap generation did not stabilize")
        except Exception as exc:
            failure = {
                **prior,
                "last_attempt_at": started.isoformat(),
                "last_failure": {
                    "at": timezone.now().isoformat(),
                    "stage": locals().get("stage", "setup"),
                    "type": type(exc).__name__,
                },
            }
            try:
                _atomic_json(status_path, failure)
            except OSError:
                logger.error("Unable to write sitemap failure status.")
            logger.error("Sitemap generation failed at %s (%s); last valid generation retained.", failure["last_failure"]["stage"], type(exc).__name__)
            raise CommandError("Sitemap generation failed; the prior valid generation remains active.") from exc
