import os

from django.core.exceptions import ImproperlyConfigured

# Validate the requested value, then force production mode before base.py is
# evaluated. This also prevents base.py from loading the local development
# .env file while deriving settings.
_debug_value = os.environ.get("DJANGO_DEBUG", "").strip().lower()
_valid_debug_values = {"1", "true", "yes", "on", "0", "false", "no", "off"}
if _debug_value and _debug_value not in _valid_debug_values:
    raise ImproperlyConfigured("DJANGO_DEBUG must be a recognized boolean value.")
os.environ["DJANGO_DEBUG"] = "0"

from .base import *  # noqa: F401,F403


DEBUG = False

# Development feature flags are not production authorization. These separate
# variables require an intentional production configuration to enable them.
EXPOSE_PUBLIC_DEBUG_ENDPOINTS = get_env_bool(
    "PRODUCTION_EXPOSE_PUBLIC_DEBUG_ENDPOINTS",
    default=False,
)
ENABLE_VISUAL_HOMEPAGE_EDITOR = get_env_bool(
    "PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR",
    default=False,
)
GENERATED_WEBSITES_ENABLED = get_env_bool(
    "PRODUCTION_GENERATED_WEBSITES_ENABLED",
    default=False,
)

if SECRET_KEY == "dev-only-secret-key-change-me":
    raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set for production.")

if not ALLOWED_HOSTS:
    raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must be set for production.")

if not CSRF_TRUSTED_ORIGINS:
    raise ImproperlyConfigured("DJANGO_CSRF_TRUSTED_ORIGINS must be set for production.")

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = get_env_bool("DJANGO_SECURE_SSL_REDIRECT", default=True)
SECURE_HSTS_SECONDS = get_env_int("DJANGO_SECURE_HSTS_SECONDS", default=31536000)
SECURE_HSTS_INCLUDE_SUBDOMAINS = get_env_bool(
    "DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS",
    default=True,
)
SECURE_HSTS_PRELOAD = get_env_bool("DJANGO_SECURE_HSTS_PRELOAD", default=False)
