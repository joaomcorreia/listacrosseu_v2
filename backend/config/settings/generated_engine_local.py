"""Isolated local proof settings. Never use this module for deployment."""
import os
from pathlib import Path

# Explicitly avoid loading backend/.env or inheriting remote service destinations.
os.environ["DJANGO_DEBUG"] = "0"
os.environ["DJANGO_SECRET_KEY"] = "local-generated-engine-proof-not-a-deployment-secret"
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["NEXT_PUBLIC_SITE_URL"] = "http://127.0.0.1:3041"
os.environ["GENERATED_WEBSITES_ENABLED"] = "0"
os.environ["AI_SUGGESTIONS_ENABLED"] = "0"
from .base import *  # noqa: F403,E402

DEBUG = True
ALLOWED_HOSTS = ["127.0.0.1", "localhost", "testserver"]
ROOT_URLCONF = "listings.generated_engine_local_urls"
SECURE_SSL_REDIRECT = False
SECURE_HSTS_SECONDS = 0
USE_X_FORWARDED_HOST = False
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
GENERATED_WEBSITES_ENABLED = False
GENERATED_ENGINE_LOCAL = True
DATA_UPLOAD_MAX_MEMORY_SIZE = 8_000_000
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
GENERATED_ENGINE_STORE = Path(__file__).resolve().parents[2] / ".local-generated-engine" / "website.json"
GENERATED_ENGINE_FIXTURE = Path(__file__).resolve().parents[3] / "frontend" / "src" / "components" / "generated-engine" / "demo.json"
