"""Bounded, local-only card derivatives. Originals are never overwritten.

No remote fetching: external business images continue to load in the browser.
The source fingerprint keys derived files, including replacements at the same path.
"""
import hashlib
import os
from io import BytesIO
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.http import FileResponse, Http404, HttpResponseNotModified
from django.views.decorators.http import require_safe
from PIL import Image, ImageOps, UnidentifiedImageError

SIZES = {'logo64': (64, 64), 'logo128': (128, 128), 'card320': (320, 240), 'card640': (640, 480)}
DEFAULT_MAP = '/images/eu-map-default-background.png'
MAX_BYTES = 20 * 1024 * 1024
MAX_PIXELS = 25_000_000


def source_file(value):
    parsed = urlsplit(value)
    if parsed.scheme or parsed.netloc or parsed.query or parsed.fragment:
        raise ValueError('Only local source paths are supported')
    path = unquote(parsed.path)
    if '\\' in path or '\x00' in path or '..' in PurePosixPath(path).parts:
        raise ValueError('Invalid source path')
    if path == DEFAULT_MAP:
        root = Path(settings.BASE_DIR).parent / 'frontend/public'
        target = root / path.lstrip('/')
    elif path.startswith('/media/'):
        name = path[len('/media/'):]
        if name.startswith('card_thumbnails/'):
            raise ValueError('A derivative cannot be a source')
        root = Path(settings.MEDIA_ROOT)
        target = root / name
    else:
        raise ValueError('Not managed card media')
    root, target = root.resolve(), target.resolve()
    if not target.is_relative_to(root) or target.suffix.lower() not in {'.jpg', '.jpeg', '.jfif', '.png', '.webp', '.avif', '.gif'}:
        raise ValueError('Invalid image source')
    return target


@require_safe
def card_media(request):
    try:
        size = request.GET.get('size', 'card320')
        bounds = SIZES[size]
        source = source_file(request.GET.get('source', ''))
        stat = source.stat()
        if stat.st_size > MAX_BYTES:
            raise ValueError('Source too large')
        key = hashlib.sha256(f'v1:{source}:{stat.st_size}:{stat.st_mtime_ns}:{size}'.encode()).hexdigest()
        etag = f'"{key}"'
        if request.headers.get('If-None-Match') == etag:
            response = HttpResponseNotModified()
        else:
            name = f'card_thumbnails/{key}.webp'
            if not default_storage.exists(name):
                with Image.open(source) as image:
                    if image.width * image.height > MAX_PIXELS:
                        raise ValueError('Source dimensions too large')
                    image = ImageOps.exif_transpose(image)
                    image.thumbnail(bounds, Image.Resampling.LANCZOS)
                    image = image.convert('RGBA' if 'A' in image.getbands() or 'transparency' in image.info else 'RGB')
                    output = BytesIO()
                    image.save(output, format='WEBP', quality=78, method=4)
                saved = default_storage.save(name, ContentFile(output.getvalue()))
                # FileSystemStorage handles simultaneous first requests safely.
                # If another request won, discard our redundant rendition.
                if saved != name and default_storage.exists(name):
                    default_storage.delete(saved)
                else:
                    name = saved
            response = FileResponse(default_storage.open(name, 'rb'), content_type='image/webp')
        response['ETag'] = etag
        response['Cache-Control'] = 'public, max-age=300'
        response['X-Content-Type-Options'] = 'nosniff'
        return response
    except (KeyError, ValueError, OSError, UnidentifiedImageError, Image.DecompressionBombError):
        raise Http404('Card image unavailable')
