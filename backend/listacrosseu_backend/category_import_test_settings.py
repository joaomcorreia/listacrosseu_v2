"""Hard-isolated settings for Category Import Engine tests only."""
import os
import tempfile
from pathlib import Path

if os.environ.get("CATEGORY_IMPORT_TEST_MODE") != "1":
    raise RuntimeError("Set CATEGORY_IMPORT_TEST_MODE=1 to load isolated category import test settings.")

# Prevent the project's local .env or inherited deployment variables from
# participating in this test run. The database is replaced again below.
for _name in ("DATABASE_URL", "RESEND_API_KEY", "EMAIL_HOST_PASSWORD", "DJANGO_SQLITE_PATH"):
    os.environ.pop(_name, None)
os.environ["DJANGO_DEBUG"] = "0"
os.environ["DJANGO_SECRET_KEY"] = "category-import-isolated-tests-only"
os.environ["DJANGO_NUM_PROXIES"] = "1"
os.environ["DJANGO_ALLOWED_HOSTS"] = "testserver,localhost,127.0.0.1"
os.environ["DJANGO_SECURE_SSL_REDIRECT"] = "0"

from .settings import *  # noqa: F401,F403,E402

# Retain development test behavior while keeping private environment loading
# disabled above. The test database remains an in-memory SQLite database.
DEBUG = True
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
SECURE_SSL_REDIRECT = False
_test_database_path = os.environ.get("CATEGORY_IMPORT_TEST_DB_PATH", "").strip()
if _test_database_path:
    _test_database_path = Path(_test_database_path).resolve()
    _test_temp_root = Path(tempfile.gettempdir()).resolve()
    try:
        _test_database_path.relative_to(_test_temp_root)
    except ValueError as exc:
        raise RuntimeError("Category import test DB must be inside the OS temp directory.") from exc
    if not _test_database_path.name.startswith("listacrosseu-category-phase04-5-") or not _test_database_path.is_file():
        raise RuntimeError("Category import test DB path must name an existing Phase 04.5 disposable copy.")
else:
    _test_database_path = ":memory:"

DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": str(_test_database_path)}}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CELERY_TASK_ALWAYS_EAGER = True
