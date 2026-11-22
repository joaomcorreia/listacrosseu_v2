"""Blog renditions using the existing Django storage/Pillow conventions."""
from io import BytesIO
import re
import uuid
import warnings

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 20_000_000
FORMATS = {'JPEG': 'jpg', 'PNG': 'png', 'WEBP': 'webp'}


def thumbnail_url(url):
    # Only our generated pairs have a guaranteed thumbnail; legacy URLs stay intact.
    if re.search(r'/blog_images/[0-9a-f]{32}/hero\.webp$', url or ''):
        return url.rsplit('/', 1)[0] + '/thumbnail.webp'
    return url or ''


def store_image(upload):
    if not upload or upload.size > MAX_BYTES:
        raise ValidationError({'image': 'Choose an image no larger than 10 MB.'})
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(upload) as image:
                fmt = image.format
                if fmt not in FORMATS or getattr(image, 'is_animated', False):
                    raise ValidationError({'image': 'Use a non-animated JPEG, PNG or WebP image.'})
                if image.width * image.height > MAX_PIXELS:
                    raise ValidationError({'image': 'Image dimensions must not exceed 20 megapixels.'})
                image.load()
                image = ImageOps.exif_transpose(image)
                image = image.convert('RGBA' if 'A' in image.getbands() or 'transparency' in image.info else 'RGB')
                renditions = {}
                for label, bounds in [('hero', (1600, 1600)), ('thumbnail', (640, 480))]:
                    resized = image.copy()
                    resized.thumbnail(bounds, Image.Resampling.LANCZOS)
                    output = BytesIO()
                    resized.save(output, 'WEBP', quality=80, method=4)
                    renditions[label] = output.getvalue()
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombWarning, Image.DecompressionBombError):
        raise ValidationError({'image': 'The file is not a supported, readable image.'})
    prefix = f'blog_images/{uuid.uuid4().hex}'
    saved = []
    try:
        upload.seek(0)
        saved.append(default_storage.save(f'{prefix}/original.{FORMATS[fmt]}', upload))
        for label, data in renditions.items():
            saved.append(default_storage.save(f'{prefix}/{label}.webp', ContentFile(data)))
        return default_storage.url(saved[1]), saved
    except Exception:
        for name in saved:
            default_storage.delete(name)
        raise
