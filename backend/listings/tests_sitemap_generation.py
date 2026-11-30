import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import xml.etree.ElementTree as ET

from django.test import SimpleTestCase
from django.template import engines
from django.template.response import TemplateResponse
from django.test import RequestFactory

from listings.management.commands.generate_sitemaps import (
    NS,
    _prune_generations,
    _deduplicate_sitemap_urls,
    _render_response_content,
    _set_sitemap_permissions,
    _switch_current,
    validate_xml,
)
from listings.sitemaps import SUPPORTED_SITEMAP_LANGUAGES, sitemaps


class SitemapGenerationValidationTests(SimpleTestCase):
    def test_exact_ten_shards_are_registered_for_generation(self):
        self.assertEqual(
            set(sitemaps),
            {"businesses", "static", "categories", "country-categories", "city-categories",
             "countries", "cities", "blogs", "generated-websites", "landing-pages"},
        )

    def test_rejects_malformed_or_partial_xml(self):
        with self.assertRaises(ET.ParseError):
            validate_xml(b"<urlset>", "urlset", "listacross.eu")
        with self.assertRaises(ValueError):
            validate_xml(b"", "urlset", "listacross.eu")
        with self.assertRaises(ValueError):
            validate_xml(
                f'<urlset xmlns="{NS}"><url></url></urlset>'.encode(),
                "urlset", "listacross.eu",
            )

    def test_rejects_wrong_host_duplicate_and_noncanonical_locations(self):
        def xml(*locations):
            root = ET.Element(f"{{{NS}}}urlset")
            for location in locations:
                url = ET.SubElement(root, f"{{{NS}}}url")
                ET.SubElement(url, f"{{{NS}}}loc").text = location
            return ET.tostring(root)

        for data in (
            xml("https://evil.test/en/x"),
            xml("https://listacross.eu/en/x", "https://listacross.eu/en/x"),
            xml("https://listacross.eu/en/about/"),
        ):
            with self.assertRaises(ValueError):
                validate_xml(data, "urlset", "listacross.eu")

    def test_duplicate_urls_are_removed_without_losing_distinct_locations(self):
        root = ET.Element(f"{{{NS}}}urlset")
        for location in (
            "https://listacross.eu/en/categories/pizzeria",
            "https://listacross.eu/en/categories/pizzeria",
            "https://listacross.eu/en/categories/restaurant",
        ):
            entry = ET.SubElement(root, f"{{{NS}}}url")
            ET.SubElement(entry, f"{{{NS}}}loc").text = location

        result, removed = _deduplicate_sitemap_urls(ET.tostring(root))

        self.assertEqual(removed, 1)
        self.assertEqual(validate_xml(result, "urlset", "listacross.eu"), 2)

    def test_duplicate_url_keeps_the_newest_lastmod(self):
        root = ET.Element(f"{{{NS}}}urlset")
        for lastmod in ("2026-01-01", "2026-02-01"):
            entry = ET.SubElement(root, f"{{{NS}}}url")
            ET.SubElement(entry, f"{{{NS}}}loc").text = "https://listacross.eu/en/categories/pizzeria"
            ET.SubElement(entry, f"{{{NS}}}lastmod").text = lastmod

        result, removed = _deduplicate_sitemap_urls(ET.tostring(root))
        rendered = ET.fromstring(result)

        self.assertEqual(removed, 1)
        self.assertEqual(len(rendered.findall(f"./{{{NS}}}url")), 1)
        self.assertEqual(rendered.find(f"./{{{NS}}}url/{{{NS}}}lastmod").text, "2026-02-01")

    @unittest.skipUnless(os.name == "posix", "POSIX permissions are verified on Linux CI and Netcup")
    def test_published_sitemap_files_are_readable_by_nginx(self):
        with TemporaryDirectory() as temp:
            generation = Path(temp) / "generation"
            generation.mkdir(mode=0o700)
            sitemap = generation / "sitemap.xml"
            sitemap.write_text("<sitemapindex/>", encoding="utf-8")
            sitemap.chmod(0o600)

            _set_sitemap_permissions(generation)

            self.assertEqual(generation.stat().st_mode & 0o777, 0o755)
            self.assertEqual(sitemap.stat().st_mode & 0o777, 0o644)

    def test_all_localized_homepage_paths_keep_their_canonical_slash(self):
        root = ET.Element(f"{{{NS}}}urlset")
        for language in SUPPORTED_SITEMAP_LANGUAGES:
            url = ET.SubElement(root, f"{{{NS}}}url")
            ET.SubElement(url, f"{{{NS}}}loc").text = f"https://listacross.eu/{language}/"
        self.assertEqual(validate_xml(ET.tostring(root), "urlset", "listacross.eu"), 6)

    def test_unrendered_sitemap_template_response_is_rendered_before_content_access(self):
        template = engines["django"].from_string("<sitemapindex/>")
        response = TemplateResponse(RequestFactory().get("/sitemap.xml"), template, {})
        self.assertFalse(response.is_rendered)
        self.assertEqual(_render_response_content(response), b"<sitemapindex/>")
        self.assertTrue(response.is_rendered)

    @unittest.skipUnless(os.name == "posix", "POSIX symlink replacement is verified on Linux CI and Netcup")
    def test_current_generation_switch_is_atomic_and_retention_bounded(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            generations = root / "generations"
            generations.mkdir()
            for name in ("g1", "g2", "g3", "g4"):
                path = generations / name
                path.mkdir()
                (path / "sitemap.xml").write_text("<ok/>", encoding="utf-8")
            _switch_current(root, "g4")
            self.assertEqual((root / "current").resolve(), (generations / "g4").resolve())
            _prune_generations(root, keep=3)
            self.assertTrue((generations / "g4").exists())
            self.assertLessEqual(len([p for p in generations.iterdir() if p.is_dir()]), 3)

    @unittest.skipUnless(os.name == "posix", "POSIX symlink replacement is verified on Linux CI and Netcup")
    def test_failed_pointer_replacement_keeps_previous_generation(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            generations = root / "generations"
            generations.mkdir()
            for name in ("old", "new"):
                (generations / name).mkdir()
            _switch_current(root, "old")
            with patch("listings.management.commands.generate_sitemaps.os.replace", side_effect=OSError("test")):
                with self.assertRaises(OSError):
                    _switch_current(root, "new")
            self.assertEqual((root / "current").resolve(), (generations / "old").resolve())

from unittest.mock import patch

from django.test import TestCase

from content.models import Page


class SitemapChangeMarkerTests(TestCase):
    def test_committed_page_change_creates_only_a_private_marker(self):
        with TemporaryDirectory() as temp:
            with patch.dict(os.environ, {"LISTACROSSEU_SITEMAP_ROOT": temp}):
                with self.captureOnCommitCallbacks(execute=True):
                    Page.objects.create(key="sitemap-marker-test")
            marker = Path(temp) / "state" / "regenerate.request"
            self.assertTrue(marker.exists())
            payload = marker.read_text(encoding="utf-8")
            self.assertIn("requested_at", payload)
            self.assertNotIn("sitemap-marker-test", payload)

from listings.models import Business


class SitemapPublicationSignalTests(TestCase):
    def test_description_edits_do_not_schedule_regeneration(self):
        with TemporaryDirectory() as temp:
            with patch.dict(os.environ, {"LISTACROSSEU_SITEMAP_ROOT": temp}):
                with self.captureOnCommitCallbacks(execute=True):
                    business = Business.objects.create(name="Sitemap test", slug="sitemap-test")
                (Path(temp) / "state" / "regenerate.request").unlink()
                with self.captureOnCommitCallbacks(execute=True):
                    business.description = "Routine content edit"
                    business.save(update_fields=["description"])
            self.assertFalse((Path(temp) / "state" / "regenerate.request").exists())

    def test_publication_change_schedules_regeneration_after_commit(self):
        with TemporaryDirectory() as temp:
            with patch.dict(os.environ, {"LISTACROSSEU_SITEMAP_ROOT": temp}):
                with self.captureOnCommitCallbacks(execute=True):
                    business = Business.objects.create(name="Sitemap test", slug="sitemap-test")
                marker = Path(temp) / "state" / "regenerate.request"
                marker.unlink()
                with self.captureOnCommitCallbacks(execute=True):
                    business.is_published = False
                    business.save(update_fields=["is_published"])
            self.assertTrue(marker.exists())
