"""Isolated tests for production settings import behavior."""

import json
import os
import subprocess
import sys
import unittest
from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parents[1]
SETTINGS_SCRIPT = r"""
import json
from django.conf import settings
print(json.dumps({
    "debug": settings.DEBUG,
    "public_debug_endpoints": settings.EXPOSE_PUBLIC_DEBUG_ENDPOINTS,
    "visual_editor": settings.ENABLE_VISUAL_HOMEPAGE_EDITOR,
    "generated_websites": settings.GENERATED_WEBSITES_ENABLED,
    "generated_engine_drafts": settings.GENERATED_ENGINE_DRAFTS_ENABLED,
    "attribution_test_eligible": settings.GENERATED_WEBSITE_ATTRIBUTION_TEST_ELIGIBLE,
    "local_media": settings.DJANGO_SERVE_LOCAL_MEDIA,
    "email_backend": settings.EMAIL_BACKEND,
    "default_storage_backend": settings.STORAGES["default"]["BACKEND"],
    "staticfiles_backend": settings.STORAGES["staticfiles"]["BACKEND"],
    "proxy_count": settings.REST_FRAMEWORK["NUM_PROXIES"],
    "session_cookie_secure": settings.SESSION_COOKIE_SECURE,
    "csrf_cookie_secure": settings.CSRF_COOKIE_SECURE,
}))
"""


class ProductionSettingsTests(unittest.TestCase):
    def run_settings(self, debug_value=None, extra=None):
        env = os.environ.copy()
        controlled = {
            "DJANGO_DEBUG",
            "DJANGO_SETTINGS_MODULE",
            "DJANGO_SECRET_KEY",
            "DJANGO_ALLOWED_HOSTS",
            "DJANGO_CSRF_TRUSTED_ORIGINS",
            "DJANGO_NUM_PROXIES",
            "DATABASE_URL",
            "EXPOSE_PUBLIC_DEBUG_ENDPOINTS",
            "ENABLE_VISUAL_HOMEPAGE_EDITOR",
            "GENERATED_WEBSITES_ENABLED",
            "GENERATED_ENGINE_DRAFTS_ENABLED",
            "LISTACROSSEU_LOCAL_QA_RUNTIME",
            "LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL",
            "MICROSITE_TRANSLATION_LOCAL_QA_UNLIMITED",
            "STAGING_NOINDEX",
            "GENERATED_WEBSITE_ATTRIBUTION_TEST_ELIGIBLE",
            "PRODUCTION_EXPOSE_PUBLIC_DEBUG_ENDPOINTS",
            "PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR",
            "PRODUCTION_GENERATED_WEBSITES_ENABLED",
            "DJANGO_SERVE_LOCAL_MEDIA",
            "EMAIL_BACKEND",
        }
        for name in controlled:
            env.pop(name, None)

        env.update(
            {
                "DJANGO_SETTINGS_MODULE": "config.settings.production",
                "DJANGO_SECRET_KEY": "isolated-settings-test-key",
                "DJANGO_ALLOWED_HOSTS": "example.test",
                "DJANGO_CSRF_TRUSTED_ORIGINS": "https://example.test",
                "DJANGO_NUM_PROXIES": "1",
                "DATABASE_URL": "sqlite:///:memory:",
            }
        )
        if debug_value is not None:
            env["DJANGO_DEBUG"] = debug_value
        if extra:
            env.update(extra)

        return subprocess.run(
            [sys.executable, "-c", SETTINGS_SCRIPT],
            cwd=BACKEND_DIR,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )

    def settings_result(self, debug_value=None, extra=None):
        result = self.run_settings(debug_value, extra)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout.strip().splitlines()[-1])

    def test_debug_missing_true_and_false_always_load_production_defaults(self):
        for debug_value in (None, "true", "false"):
            with self.subTest(debug_value=debug_value):
                settings = self.settings_result(debug_value)
                self.assertFalse(settings["debug"])
                self.assertFalse(settings["public_debug_endpoints"])
                self.assertFalse(settings["visual_editor"])
                self.assertFalse(settings["generated_websites"])
                self.assertFalse(settings["generated_engine_drafts"])
                self.assertFalse(settings["attribution_test_eligible"])
                self.assertFalse(settings["local_media"])
                self.assertEqual(settings["proxy_count"], 1)
                self.assertTrue(settings["session_cookie_secure"])
                self.assertTrue(settings["csrf_cookie_secure"])
                self.assertEqual(
                    settings["email_backend"],
                    "django.core.mail.backends.smtp.EmailBackend",
                )

    def test_static_and_default_storage_backends_are_explicit_for_current_django(self):
        settings = self.settings_result("false")
        self.assertEqual(
            settings["default_storage_backend"],
            "django.core.files.storage.FileSystemStorage",
        )
        self.assertEqual(
            settings["staticfiles_backend"],
            "whitenoise.storage.CompressedManifestStaticFilesStorage",
        )

    def test_development_feature_flags_cannot_enable_production_features(self):
        settings = self.settings_result(
            "true",
            {
                "EXPOSE_PUBLIC_DEBUG_ENDPOINTS": "1",
                "ENABLE_VISUAL_HOMEPAGE_EDITOR": "1",
                "GENERATED_WEBSITES_ENABLED": "1",
            },
        )
        self.assertFalse(settings["debug"])
        self.assertFalse(settings["public_debug_endpoints"])
        self.assertFalse(settings["visual_editor"])
        self.assertFalse(settings["generated_websites"])

    def test_production_feature_gates_require_explicit_production_opt_in(self):
        settings = self.settings_result(
            "false",
            {
                "PRODUCTION_EXPOSE_PUBLIC_DEBUG_ENDPOINTS": "1",
                "PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR": "1",
                "PRODUCTION_GENERATED_WEBSITES_ENABLED": "1",
            },
        )
        self.assertFalse(settings["debug"])
        self.assertTrue(settings["public_debug_endpoints"])
        self.assertTrue(settings["visual_editor"])
        self.assertTrue(settings["generated_websites"])

    def test_malformed_debug_value_fails_closed(self):
        result = self.run_settings("sometimes")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DJANGO_DEBUG must be a recognized boolean value", result.stderr)

    def test_legacy_local_qa_environment_variables_are_ignored_in_production(self):
        settings = self.settings_result(
            "false",
            {
                "LISTACROSSEU_LOCAL_QA_RUNTIME": "1",
                "LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL": "1",
                "MICROSITE_TRANSLATION_LOCAL_QA_UNLIMITED": "1",
                "STAGING_NOINDEX": "1",
            },
        )
        self.assertFalse(settings["debug"])
        self.assertFalse(settings["generated_websites"])


if __name__ == "__main__":
    unittest.main()
