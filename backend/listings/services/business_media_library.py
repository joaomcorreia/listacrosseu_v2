"""Business-scoped media metadata; saved image URLs remain the source of truth.

The V1 library is metadata inside the existing Business JSON record. Legacy
images are discovered from that business's saved references, not from a shared
filesystem listing. This avoids a reference migration and keeps folder/name
changes independent of image URLs.
"""

import re
import uuid
from pathlib import PurePosixPath
from urllib.parse import unquote, urlparse

from django.conf import settings
from listings.media_urls import browser_media_url


def _local_media_url(value):
    value = str(value or '').strip()
    if not value or len(value) > 2000:
        return ''
    parsed = urlparse(value)
    media_prefix = str(settings.MEDIA_URL or '/media/')
    if parsed.scheme and parsed.scheme not in {'http', 'https'}:
        return ''
    if not parsed.path.startswith(media_prefix) or '..' in PurePosixPath(unquote(parsed.path)).parts:
        return ''
    return browser_media_url(parsed.path)


def _values(value, keys):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in keys and isinstance(item, str):
                yield item
            elif isinstance(item, (dict, list)):
                yield from _values(item, keys)
    elif isinstance(value, list):
        for item in value:
            if isinstance(item, str):
                yield item
            elif isinstance(item, (dict, list)):
                yield from _values(item, keys)


IMAGE_KEYS = {'logo_url', 'image_url', 'background_image', 'about_image', 'image', 'thumbnail', 'thumbnail_url', 'gallery_images', 'images', 'photo_url'}
SCOPED_PREFIXES = {'claimed_listing_gallery', 'claimed_listing_about', 'claimed_listing_backgrounds',
                   'media_library', 'media_library_thumbs'}


def _owned_url(business, value):
    url = _local_media_url(value)
    if not url:
        return ''
    parts = PurePosixPath(unquote(urlparse(url).path)).parts
    media_parts = PurePosixPath(str(settings.MEDIA_URL or '/media/')).parts
    relative = parts[len(media_parts):]
    if relative and relative[0] in SCOPED_PREFIXES and (len(relative) < 2 or relative[1] != str(business.id)):
        return ''
    if not relative or (relative[0] not in SCOPED_PREFIXES and url not in {
        _local_media_url(business.logo_file.url) if business.logo_file else "",
        _local_media_url(business.claimed_background_file.url) if business.claimed_background_file else "",
    }):
        return ""
    return url


def referenced_urls(business):
    sidebar = business.premium_sidebar or {}
    claimed = sidebar.get('_claimed_listing') or {}
    draft = claimed.get('draft') if isinstance(claimed.get('draft'), dict) else {}
    candidates = [business.image_url, business.logo_url, *(business.premium_images or [])]
    if business.logo_file:
        candidates.append(business.logo_file.url)
    if business.claimed_background_file:
        candidates.append(business.claimed_background_file.url)
    candidates.extend(_values(draft, IMAGE_KEYS))
    return {_owned_url(business, value) for value in candidates} - {''}


def clean_name(url):
    original = unquote(PurePosixPath(urlparse(url).path).name)
    original = re.sub(r'^(?:[0-9a-f]{32}[_-])+', '', original, flags=re.I)
    original = re.sub(r'^[a-z_]+_[0-9a-f]{32}_', '', original, flags=re.I)
    stem = PurePosixPath(original).stem.replace('_', ' ').strip()
    return re.sub(r'\s+', ' ', stem)[:100] or 'Image'


def media_id(business_id, url):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f'listacross-business-media:{business_id}:{url}'))


def library_state(business):
    state = (business.premium_sidebar or {}).get('_media_library') or {}
    return state if isinstance(state, dict) else {}


def library_items(business):
    state = library_state(business)
    records = state.get('assets') if isinstance(state.get('assets'), dict) else {}
    folders = state.get('folders') if isinstance(state.get('folders'), list) else []
    known = referenced_urls(business) | {_owned_url(business, url) for url in records}
    items = []
    for url in sorted(known - {''}):
        record = records.get(url) if isinstance(records.get(url), dict) else {}
        items.append({
            'id': media_id(business.id, url), 'url': url,
            'thumbnail_url': _local_media_url(record.get('thumbnail_url')) or url,
            'display_name': str(record.get('display_name') or clean_name(url))[:100],
            'folder_id': record.get('folder_id') or None,
            'width': int(record.get('width') or 0), 'height': int(record.get('height') or 0),
        })
    return items, [item for item in folders if isinstance(item, dict) and item.get('id') and item.get('name')]
