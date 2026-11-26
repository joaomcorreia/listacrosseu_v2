"""Hard-isolated settings for Category Import Engine tests only."""
import os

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
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CELERY_TASK_ALWAYS_EAGER = True
