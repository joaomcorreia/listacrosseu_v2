"""Optimized public thumbnails for country discovery cards.

The original Country.image remains the source of truth.  Thumbnails are
derived files so changing the card rendition never destroys an uploaded
original.
"""

from io import BytesIO
from pathlib import PurePosixPath

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from PIL import Image, ImageOps


THUMBNAIL_MAX_WIDTH = 800
THUMBNAIL_MAX_HEIGHT = 600
THUMBNAIL_QUALITY = 80


def thumbnail_name(country):
    """Return a stable storage path for a country's current image."""
    if not country.image:
        return ""
    source_stem = PurePosixPath(country.image.name).stem
    return f"country_media/thumbnails/{country.pk}-{source_stem}.webp"


def country_thumbnail_url(country):
    """Return the optimized thumbnail URL when it exists, otherwise None."""
    name = thumbnail_name(country)
    if not name or not default_storage.exists(name):
        return None
    return default_storage.url(name)


def delete_country_thumbnail(country):
    name = thumbnail_name(country)
    if name:
        default_storage.delete(name)


def build_country_thumbnail(country):
    """Create/replace a WebP thumbnail for the current Country.image."""
    if not country.image:
        delete_country_thumbnail(country)
        return ""

    name = thumbnail_name(country)
    with country.image.storage.open(country.image.name, "rb") as source:
        with Image.open(source) as image:
            image = ImageOps.exif_transpose(image)
            if image.mode not in ("RGB", "RGBA"):
                image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
            image.thumbnail((THUMBNAIL_MAX_WIDTH, THUMBNAIL_MAX_HEIGHT), Image.Resampling.LANCZOS)
            output = BytesIO()
            image.save(output, format="WEBP", quality=THUMBNAIL_QUALITY, method=6)

    default_storage.delete(name)
    default_storage.save(name, ContentFile(output.getvalue()))
    return name
