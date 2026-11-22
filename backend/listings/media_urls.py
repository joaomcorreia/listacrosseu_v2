from urllib.parse import urlsplit, urlunsplit

from django.conf import settings


def browser_media_url(value):
    """Return Django-managed media as a browser-safe same-origin path.

    API requests can reach Django through an internal host such as
    127.0.0.1:8000.  The public browser must use the reverse proxy's media
    route instead of receiving that internal origin.
    """
    text = str(value or "").strip()
    if not text:
        return text
    parsed = urlsplit(text)
    media_url = str(settings.MEDIA_URL or "/media/")
    media_path = media_url if media_url.startswith("/") else f"/{media_url}"
    if parsed.path.startswith(media_path):
        return urlunsplit(("", "", parsed.path, parsed.query, parsed.fragment))
    return text


def normalize_browser_media(value):
    if isinstance(value, dict):
        return {key: normalize_browser_media(item) for key, item in value.items()}
    if isinstance(value, list):
        return [normalize_browser_media(item) for item in value]
    if isinstance(value, str):
        return browser_media_url(value)
    return value
