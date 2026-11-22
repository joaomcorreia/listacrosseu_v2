"""Explicit local-only authenticated proof; never reads a deployed database."""
from .generated_engine_local import *  # noqa: F403

ROOT_URLCONF = "listacrosseu_backend.urls"
GENERATED_ENGINE_LOCAL = False
GENERATED_ENGINE_DRAFTS_ENABLED = True
GENERATED_ENGINE_INTEGRATION = True
GENERATED_ENGINE_PUBLICATION_LOCAL = True
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": GENERATED_ENGINE_STORE.parent / "integration.sqlite3"}}  # noqa: F405
MEDIA_ROOT = GENERATED_ENGINE_STORE.parent / "media"  # noqa: F405
CSRF_TRUSTED_ORIGINS = ["http://127.0.0.1:3041", "http://localhost:3041"]
DATA_UPLOAD_MAX_MEMORY_SIZE = 12 * 1024 * 1024
