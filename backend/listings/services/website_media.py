"""Image validation shared by both generated website draft formats."""
from PIL import Image

MAX_WEBSITE_IMAGE_BYTES = 10 * 1024 * 1024
WEBSITE_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}


def validate_website_image(upload):
    if not upload:
        return "Choose an image to upload."
    if upload.size > MAX_WEBSITE_IMAGE_BYTES:
        return "Website images must be 10 MB or smaller."
    if upload.content_type not in WEBSITE_IMAGE_TYPES:
        return "Upload a PNG, JPEG, or WebP image."
    try:
        upload.seek(0)
        with Image.open(upload) as image:
            if image.format not in {"PNG", "JPEG", "WEBP"}:
                return "Upload a PNG, JPEG, or WebP image."
            image.verify()
    except Exception:
        return "The uploaded file is not a valid image."
    finally:
        upload.seek(0)
    return None
