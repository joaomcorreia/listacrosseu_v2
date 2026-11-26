"""Decode, bound, and re-encode user-supplied website images."""
from io import BytesIO
import warnings

from PIL import Image, ImageOps

MAX_WEBSITE_IMAGE_BYTES = 10 * 1024 * 1024
WEBSITE_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}
MAX_IMAGE_PIXELS = 20_000_000
FORMAT_DETAILS = {
    "PNG": ("image/png", "png"),
    "JPEG": ("image/jpeg", "jpg"),
    "WEBP": ("image/webp", "webp"),
}


def validate_website_image(upload, *, max_bytes=MAX_WEBSITE_IMAGE_BYTES):
    """Replace the upload with fresh encoded image bytes and a safe filename."""
    if not upload:
        return "Choose an image to upload."
    if upload.size > max_bytes:
        return f"Images must be {max_bytes // (1024 * 1024)} MB or smaller."
    if upload.content_type not in WEBSITE_IMAGE_TYPES:
        return "Upload a PNG, JPEG, or WebP image."
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            upload.seek(0)
            with Image.open(upload) as probe:
                details = FORMAT_DETAILS.get(probe.format)
                if not details or details[0] != upload.content_type:
                    return "Upload a valid PNG, JPEG, or WebP image."
                width, height = probe.size
                if width < 1 or height < 1 or width > 8000 or height > 8000 or width * height > MAX_IMAGE_PIXELS:
                    return "Image dimensions are too large; choose an image below 20 megapixels."
                probe.verify()

            upload.seek(0)
            with Image.open(upload) as decoded:
                decoded.load()
                image = ImageOps.exif_transpose(decoded)
                has_alpha = "A" in image.getbands() or "transparency" in image.info
                if decoded.format == "JPEG":
                    image = image.convert("RGB")
                elif has_alpha:
                    image = image.convert("RGBA")
                else:
                    image = image.convert("RGB")
                output = BytesIO()
                save_options = {"quality": 90, "method": 4} if decoded.format == "WEBP" else {"optimize": True}
                image.save(output, format=decoded.format, **save_options)

        content = output.getvalue()
        if len(content) > max_bytes:
            return f"The validated image exceeds the {max_bytes // (1024 * 1024)} MB limit."
        upload.file = BytesIO(content)
        upload.name = f"validated.{details[1]}"
        upload.size = len(content)
        upload.content_type = details[0]
        upload.seek(0)
    except Exception:
        return "The uploaded file is not a valid image."
    return None
