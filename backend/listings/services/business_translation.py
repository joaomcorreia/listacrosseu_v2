"""Directory/MicroSite adapter to the website translation provider and text paths.

Reads are pure. Only explicit saves/enqueues schedule work. Each channel stores
its own latest snapshot; public callers must pass the published source and the
public channel (never a private draft). Provider results are accepted by CAS.
"""
from copy import deepcopy
from contextlib import nullcontext
from datetime import timedelta
import hashlib
import json
import logging
import urllib.error
import uuid
from types import SimpleNamespace

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from listings.models import Business, BusinessTranslation
from listings.microsite_rich_text import sanitize_about_rich
from .generated_engine_registry import normalize_language
from .generated_engine_translation import text_fields
from .ai_suggestions import (
    generate_website_translation,
    sanitize_provider_error_message,
    sanitize_provider_error_code,
    sanitize_provider_request_id,
)
from .source_language import resolve_source_language, detect_source_language, source_language_conflict
from .microsite_translation_locales import TRANSLATION_LOCALES, translation_target

logger = logging.getLogger(__name__)


def _strip_private_gallery_references(value):
    if isinstance(value, str):
        return "" if "/claimed-listing/private-gallery/" in value else value
    if isinstance(value, dict):
        return {key: _strip_private_gallery_references(child) for key, child in value.items()
                if not (isinstance(child, str) and "/claimed-listing/private-gallery/" in child)}
    if isinstance(value, list):
        return [_strip_private_gallery_references(child) for child in value
                if not (isinstance(child, str) and "/claimed-listing/private-gallery/" in child)]
    return value

PUBLIC_TARGETS = tuple(TRANSLATION_LOCALES)
CHANNELS = ('draft', 'published')
MAX_ATTEMPTS = 3
MAX_BATCHES = 120
LEASE = timedelta(minutes=5)


def translation_job_for_business(business):
    """Use a selected or prefetched reverse one-to-one translation row."""
    if getattr(business, "_translation_job_prefetched", False):
        return business._state.fields_cache.get("businesstranslation")
    # Do not trust an arbitrary model-instance relation cache here. Owner
    # updates can create the one-to-one row after another instance cached its
    # absence; those callers need a fresh database lookup.
    return BusinessTranslation.objects.filter(business=business).first()


RETRYABLE_TRANSLATION_ERRORS = {
    'ProviderHTTP429', 'ProviderNetworkError', 'TimeoutError', 'URLError',
    'InvalidTranslation', 'EmptyTranslation', 'TranslationRetryRequired',
}
SCALARS = {
    'description': ('about', 'body'), 'business_type': ('business', 'type'),
    'section_1_title': ('about', 'title'), 'section_2_title': ('services', 'title'),
    'description_2': ('services', 'body'), 'section_3_title': ('highlights', 'title'),
    'description_3': ('highlights', 'body'), 'about_rich': ('about', 'rich'),
    'videos_section_title': ('videos', 'title'),
}
COLLECTIONS = {
    'services': ('services', {'name': 'title', 'description': 'body'}),
    'products': ('products', {'name': 'title', 'description': 'body'}),
    'microsite_services': ('services', {'name': 'title', 'description': 'body'}),
    'why_choose_items': ('highlights', {'title': 'title', 'description': 'body'}),
    'faq_items': ('faq', {'question': 'title', 'answer': 'body'}),
    'microsite_videos': ('videos', {'title': 'title', 'description': 'body'}),
}
MICROSITE_LABEL_SECTION_IDS = frozenset({
    'business', 'about', 'what_we_do', 'products', 'services', 'why_choose',
    'photos', 'videos', 'hours', 'faq', 'contact',
})


def _approved_shared_term(key, value, target):
    """A tiny audited set of labels that are genuinely identical in both languages.

    Do not generalize this to arbitrary copied source text: that would conceal
    missing translations and could promote wrong-language prose as complete.
    """
    normalized = value.strip().casefold()
    parts = json.loads(key)
    return ((len(parts) == 4 and parts[:2] == ['services', 'items']
             and parts[3] == 'title' and normalized == 'dessert'
             and target in ('fr', 'de'))
            or (key == _path(('services', 'title')) and normalized == 'menu'
             and target in ('en', 'nl', 'pt', 'fr'))
            or (key == _path(('business', 'type')) and normalized == 'restaurant'
                and target in ('en', 'nl', 'fr', 'de')))


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def retryable_translation_error(error):
    return error in RETRYABLE_TRANSLATION_ERRORS or (
        isinstance(error, str) and error.startswith('ProviderHTTP5')
    )


def _path(parts):
    return json.dumps(parts, ensure_ascii=False, separators=(',', ':'))


def is_optional_translation_field(key):
    """Video descriptions remain optional for language readiness."""
    try:
        parts = json.loads(key)
    except (TypeError, ValueError):
        return False
    return (isinstance(parts, list) and len(parts) == 4
            and parts[0] == 'videos' and parts[1] == 'items'
            and parts[3] == 'body')


def is_original_text_protected_field(key):
    """Video titles default to their source text until an owner opts in."""
    try:
        parts = json.loads(key)
    except (TypeError, ValueError):
        return False
    return (isinstance(parts, list) and len(parts) == 4
            and parts[0] == 'videos' and parts[1] == 'items'
            and isinstance(parts[2], str) and parts[3] == 'title')


def original_text_is_protected(key, cell=None, source_value=None):
    """Resolve an explicit owner preference or the safe original-text default."""
    if not is_original_text_protected_field(key):
        return False
    cell = cell if isinstance(cell, dict) else {}
    preference = cell.get('keep_original')
    if type(preference) is bool:
        return preference
    value = cell.get('value')
    is_current_localization = (
        isinstance(source_value, str)
        and cell.get('status') in ('generated', 'owner-edited')
        and isinstance(value, str) and bool(value.strip())
        and value.strip() != source_value.strip()
    )
    return not is_current_localization


def resolve_translation_field(key, source_value, cell, status):
    """Return the same effective value/status for owner and public projections."""
    cell = cell if isinstance(cell, dict) else {}
    keep_original = original_text_is_protected(key, cell, source_value)
    return {
        'value': source_value if keep_original else cell.get('value', ''),
        'status': 'original-preserved' if keep_original else status,
        'keep_original': keep_original,
    }


def _bindings(snapshot):
    """Canonical website paths -> exact source locations; never positional IDs."""
    for field, path in SCALARS.items():
        if isinstance(snapshot.get(field), str):
            yield _path(path), (field,), snapshot[field]
    # Owner-authored MicroSite titles and navigation labels use stable section
    # IDs, so translations remain attached when the owner reorders sections.
    for field, canonical_field in (
        ('microsite_section_titles', 'title'),
        ('microsite_menu_labels', 'menu_label'),
    ):
        values = snapshot.get(field)
        if not isinstance(values, dict):
            continue
        for section_id, value in values.items():
            if section_id in MICROSITE_LABEL_SECTION_IDS and isinstance(value, str):
                yield _path((section_id, canonical_field)), (field, section_id), value
    for field, (section, names) in COLLECTIONS.items():
        rows = snapshot.get(field, [])
        if not isinstance(rows, list):
            continue
        used = set()
        for index, row in enumerate(rows):
            if not isinstance(row, dict):
                continue
            # Legacy rows without IDs are addressed by their text, not position.
            # Reordering preserves identity; an edit becomes a new source item.
            item_id = str(row.get('id') or 'legacy-' + digest({key: row.get(key) for key in names}))
            if item_id in used:
                continue
            used.add(item_id)
            for field_name, canonical in names.items():
                if isinstance(row.get(field_name), str):
                    yield _path((section, 'items', item_id, canonical)), (field, index, field_name), row[field_name]
    # The V1 website catalog is website-only, but uses the same translation
    # state and stable-ID field keys as existing MicroSite collections.
    catalog_state = snapshot.get('website_offerings')
    catalog = catalog_state.get('catalog') if isinstance(catalog_state, dict) else None
    if isinstance(catalog, dict):
        if isinstance(catalog.get('title'), str):
            yield _path(('website_offerings', 'title')), ('website_offerings', 'catalog', 'title'), catalog['title']
        for group_index, group in enumerate(catalog.get('groups', [])):
            if not isinstance(group, dict) or not group.get('id'):
                continue
            group_id = str(group['id'])
            if isinstance(group.get('name'), str):
                yield _path(('website_offerings', 'items', 'group-' + group_id, 'name')), ('website_offerings', 'catalog', 'groups', group_index, 'name'), group['name']
            for item_index, item in enumerate(group.get('items', [])):
                if not isinstance(item, dict) or not item.get('id'):
                    continue
                item_id = str(item['id'])
                for field in ('name', 'description'):
                    if isinstance(item.get(field), str):
                        yield _path(('website_offerings', 'items', 'item-' + item_id, field)), ('website_offerings', 'catalog', 'groups', group_index, 'items', item_index, field), item[field]


def extract_source(snapshot, source_language=None):
    """Pure snapshot projection using the website's canonical text_fields helper."""
    language = normalize_language(source_language) if source_language is not None else resolve_source_language(
        SimpleNamespace(), snapshot)['language']
    localized = {}
    for key, _, value in _bindings(snapshot):
        if key == _path(('about', 'rich')):
            value = sanitize_about_rich(value)[0]
        path = json.loads(key)
        target = localized
        for part in path[:-1]:
            target = target.setdefault(part, {})
        target[path[-1]] = value
    fields = text_fields({'localized': {'source': localized}}, 'source')
    name = snapshot.get('name', '')
    fields = {key: value for key, value in fields.items() if value.strip() and value.strip() != str(name).strip()}
    result = {'source_language': language, 'business_name': name, 'fields': fields}
    metadata = {key: snapshot[key] for key in ('source_content_language', 'source_language', 'content_language') if key in snapshot}
    return {**result, 'hash': digest({**result, 'source_metadata': metadata})}


def saved_snapshot(business, channel):
    """Only persisted caller-selected content; public never falls through to draft."""
    if channel not in CHANNELS:
        raise ValueError('Choose draft or published snapshot channel.')
    sidebar = business.premium_sidebar or {}
    claimed = sidebar.get('_claimed_listing') or {}
    if channel == 'draft':
        snapshot = claimed.get('draft')
    elif not business.is_published:
        return None
    elif isinstance(claimed.get('published'), dict):
        snapshot = claimed['published']
    elif claimed.get('draft'):
        return None
    else:
        # Directory listing with no MicroSite: use persisted public facts only.
        snapshot = {key: getattr(business, key, '') for key in SCALARS if key != 'about_rich'}
        snapshot['name'] = business.name
        snapshot['business_type'] = (sidebar.get('_dashboard') or {}).get('business_type', '')
    if not isinstance(snapshot, dict):
        return None
    snapshot = deepcopy(snapshot)
    if channel == 'published':
        snapshot = _strip_private_gallery_references(snapshot)
    if claimed.get('website_offerings') and (channel == 'draft' or claimed.get('website_publication_status') == 'published' or claimed['website_offerings'].get('show_on_microsite') is True):
        snapshot['website_offerings'] = deepcopy(claimed['website_offerings'])
    selection = claimed.get('site_languages')
    if channel == 'draft' and isinstance(selection, dict) and selection.get('primary'):
        # The first enabled V1 language locks the content source. This only
        # affects this read-only projection; it never rewrites owner prose.
        snapshot['source_content_language'] = selection['primary']
    if channel == 'published' and isinstance(selection, dict) and normalize_language(selection.get('primary')):
        # A confirmed V1 source can label an older published snapshot only if
        # its exact translatable text still matches the owner's draft. This is
        # a read-only projection, never a rewrite of published listing data.
        draft = claimed.get('draft')
        source = resolve_source_language(SimpleNamespace(), snapshot)['language']
        if (not source and isinstance(draft, dict)
                and normalize_language(draft.get('source_content_language')) == selection['primary']
                and snapshot.get('name') == draft.get('name')
                and extract_source(snapshot, selection['primary'])['fields'] == extract_source(draft, selection['primary'])['fields']):
            snapshot['source_content_language'] = selection['primary']
    # Explicit submitted language is authoritative; spoken languages are not.
    if not any(key in snapshot for key in ('source_content_language', 'source_language', 'content_language')):
        # Never let private website/dashboard metadata override published copy.
        metadata = SimpleNamespace(onboarding_source_data=business.onboarding_source_data or {})
        language = resolve_source_language(metadata, snapshot)['language']
        if language:
            snapshot['source_content_language'] = language
    return snapshot


def translation_status(snapshot, state, channel, source_language=None):
    """Pure field statuses, without exposing stored source/target text."""
    source = extract_source(snapshot, source_language)
    stored = (state or {}).get('channels', {}).get(channel, {})
    matches = stored.get('hash') == source['hash']
    language = source['source_language']
    compatible = bool(language and stored.get('source_language') == language)
    statuses = {}
    for target in PUBLIC_TARGETS:
        if target == language:
            continue
        rows = stored.get('targets', {}).get(target, {}) if compatible else {}
        statuses[target] = {}
        for key, value in source['fields'].items():
            cell = rows.get(key, {})
            cell_status = cell.get('status', 'missing')
            if cell_status in ('generated', 'owner-edited'):
                if cell.get('source') != digest(value):
                    cell_status = 'stale'
                elif cell_status == 'generated' and (not isinstance(cell.get('value'), str) or not cell['value'].strip()):
                    cell_status = 'missing'
                elif cell_status == 'generated' and cell['value'].strip() == value.strip():
                    cell_status = 'missing'
            statuses[target][key] = resolve_translation_field(
                key, value, cell, cell_status,
            )['status']
    return {'source_language': language, 'source_hash': source['hash'],
            'status': stored.get('status', 'missing') if matches else 'missing', 'targets': statuses}


def apply_overlay(snapshot, state, language, *, channel, source_language=None):
    """Pure overlay; caller retains originals, IDs, URLs, media and other facts."""
    result = deepcopy(snapshot)
    source = extract_source(snapshot, source_language)
    stored = (state or {}).get('channels', {}).get(channel, {})
    if channel not in CHANNELS or language not in PUBLIC_TARGETS or stored.get('source_language') != source['source_language']:
        return result
    if language == stored.get('source_language'):
        return result
    rows = stored.get('targets', {}).get(language, {})
    applied = set()
    for key, location, _ in _bindings(snapshot):
        row = rows.get(key, {})
        if key not in source['fields']:
            continue
        value = row.get('value')
        # Owner and generated values both belong to an exact source fingerprint.
        # A source edit leaves the saved translation for review but renders the
        # current source field until the owner updates it.
        usable = (row.get('status') == 'owner-edited'
            and isinstance(value, str) and row.get('source') == digest(source['fields'][key])) or (
            row.get('status') == 'generated'
            and isinstance(value, str)
            and bool(value.strip())
            and row.get('source') == digest(source['fields'][key])
        )
        # Protected original titles remain source text unless the owner has
        # explicitly opted into a current generated or manual localization.
        if original_text_is_protected(key, row, source['fields'].get(key)):
            continue
        if not usable:
            if is_optional_translation_field(key) and location[0] == 'microsite_videos':
                videos = result.get('microsite_videos')
                index = location[1]
                if isinstance(videos, list) and isinstance(index, int) and 0 <= index < len(videos) and isinstance(videos[index], dict):
                    videos[index].pop('description', None)
            continue
        if location == ('about_rich',):
            value = sanitize_about_rich(value)[0]
        destination = result
        for part in location[:-1]:
            destination = destination[part]
        destination[location[-1]] = value
        applied.add(location[0])
    # Never display original-language rich copy over translated plain About.
    if 'description' in applied and 'about_rich' not in applied:
        result['about_rich'] = ''
    return result


def _pending(row):
    if not row.get('source_language'):
        return bool(row['fields'])
    active = row.get('active_targets')
    field_scope = row.get('active_field_scope')
    for lang, cells in row['targets'].items():
        if lang == row['source_language'] or active is not None and lang not in active:
            continue
        allowed = None
        if row.get('credit_version'):
            allowed = set(row.get('credit_fields_by_target', {}).get(lang, [])) | set(row.get('credit_exempt_fields_by_target', {}).get(lang, []))
        blocked = set(row.get('credit_blocked_fields_by_target', {}).get(lang, []))
        if any(cell['status'] in ('missing', 'stale')
               and not original_text_is_protected(key, cell, row.get('fields', {}).get(key))
               and (field_scope is None or key in field_scope)
               and (allowed is None or key in allowed) and key not in blocked
               for key, cell in cells.items()):
            return True
    return False


def _row_status(row):
    if _pending(row):
        return 'pending'
    active = row.get('active_targets')
    field_scope = row.get('active_field_scope')
    if any(
        lang != row.get('source_language')
        and (active is None or lang in active)
        and (field_scope is None or key in field_scope)
        and key in row.get('fields', {})
        and not original_text_is_protected(key, row.get('targets', {}).get(lang, {}).get(key),
                                           row.get('fields', {}).get(key))
        for lang, keys in row.get('credit_blocked_fields_by_target', {}).items()
        for key in keys
    ):
        return 'held'
    return 'failed' if any(
        cell['status'] == 'failed'
        and not original_text_is_protected(key, cell, row.get('fields', {}).get(key))
        and (field_scope is None or key in field_scope)
        for lang, cells in row['targets'].items()
        if lang != row.get('source_language') and (active is None or lang in active)
        for key, cell in cells.items()) else 'done'


def _cell_matches_source(cell, row, source, key):
    if not isinstance(cell, dict) or key not in source['fields']:
        return False
    if row.get('source_language') != source['source_language']:
        return False
    cell_language = cell.get('source_language')
    return (cell.get('source') == digest(source['fields'][key])
            and cell_language in (None, source['source_language']))


def _merge_reconciled_channel_cells(previous, current, source):
    """Seed a stale channel with current-snapshot cells without losing its edits.

    Keep the stale channel hash so ``enqueue`` performs its normal source-change
    path, releasing old credit reservations and rebuilding eligibility. Cell
    values are reused only by stable field key; fingerprints decide whether
    machine output is current. Owner edits remain protected even when stale.
    """
    merged = deepcopy(previous)
    targets = merged.setdefault('targets', {})
    for language, cells in (current.get('targets') or {}).items():
        if language not in PUBLIC_TARGETS or language == source['source_language']:
            continue
        destination = targets.setdefault(language, {})
        for key, current_cell in cells.items():
            if key not in source['fields'] or not isinstance(current_cell, dict):
                continue
            previous_cell = destination.get(key)
            if not isinstance(previous_cell, dict):
                destination[key] = deepcopy(current_cell)
                continue

            previous_status = previous_cell.get('status')
            current_status = current_cell.get('status')
            previous_valid = _cell_matches_source(previous_cell, previous, source, key)
            current_valid = _cell_matches_source(current_cell, current, source, key)

            def preserve(cell, is_valid):
                value = deepcopy(cell)
                if is_valid:
                    value.setdefault('source_language', source['source_language'])
                return value

            # A current owner edit wins. An old owner edit wins over machine
            # output when it still belongs to this exact source field.
            if current_status == 'owner-edited' and current_valid:
                destination[key] = preserve(current_cell, current_valid)
            elif previous_status == 'owner-edited':
                if previous_valid or not current_valid:
                    destination[key] = preserve(previous_cell, previous_valid)
                else:
                    destination[key] = preserve(current_cell, current_valid)
            elif current_valid:
                destination[key] = preserve(current_cell, current_valid)
            elif previous_valid:
                destination[key] = preserve(previous_cell, previous_valid)
            elif not previous_cell.get('value') and current_cell.get('value'):
                destination[key] = deepcopy(current_cell)
            # If neither value matches, retain the stale draft value for owner
            # review instead of replacing it with another stale machine result.
    return merged


def _fail_language(row, language, error, field_keys=None):
    """Exhaust only the attempted target; other locales can keep progressing."""
    row.setdefault('target_errors', {})[language] = error
    field_scope = row.get('active_field_scope') if field_keys is None else set(field_keys)
    for key, cell in row['targets'][language].items():
        if (cell['status'] in ('missing', 'stale')
                and not original_text_is_protected(key, cell, row.get('fields', {}).get(key))
                and (field_scope is None or key in field_scope)):
            cell['status'] = 'failed'
    row['status'] = _row_status(row)
    row['error'] = error if row['status'] == 'failed' else ''


def _job_status(state):
    rows = state.get('channels', {}).values()
    return 'pending' if any(row['status'] == 'pending' and not row.get('draft_only_deferred') for row in rows) else (
        'held' if any(row['status'] == 'held' for row in rows) else
        'failed' if any(row['status'] == 'failed' for row in rows) else 'done')


def translation_job_has_active_attempt(job, state=None):
    """Return true while a worker owns a claimed or dispatched batch."""
    if not job or job.status != 'running':
        return False
    state = state if isinstance(state, dict) else (
        job.state if isinstance(job.state, dict) else {}
    )
    token = state.get('token')
    attempt = state.get('active_attempt')
    return bool(token and isinstance(attempt, dict)
                and attempt.get('token') == token
                and attempt.get('phase') in ('claimed', 'dispatching')
                and state.get('active_channel') in (state.get('channels') or {}))


def reconcile_translation_job(job):
    """Persist effective channel completion without disturbing a worker claim."""
    if not job:
        return False
    state = deepcopy(job.state or {})
    channels = state.get('channels') or {}
    active_attempt = translation_job_has_active_attempt(job, state)
    active_channel = state.get('active_channel') if active_attempt else None
    changed = False
    for channel, row in channels.items():
        if not isinstance(row, dict) or channel == active_channel:
            continue
        # These holds represent explicit operator/safety decisions and are not
        # completion states that can be inferred from field eligibility.
        if row.get('status') == 'held' and (
            row.get('error') == 'SourceLanguageConflict'
            or isinstance(row.get('error'), str) and row['error'].startswith('Rollout')
        ):
            continue
        effective = _row_status(row)
        if row.get('status') != effective:
            row['status'] = effective
            if effective != 'failed':
                row['error'] = ''
            changed = True
    effective_job_status = 'running' if active_attempt else _job_status(state)
    if changed or job.status != effective_job_status:
        job.state = state
        job.status = effective_job_status
        job.save(update_fields=['state', 'status', 'updated_at'])
        return True
    return False


def _next_worker_candidate(business_id=None, *, v1_only=False, target_language=None, channel_filter=None):
    """Skip fresh leases and legacy/deferred rows a V1 worker cannot claim."""
    query = BusinessTranslation.objects.filter(
        Q(status='pending') | Q(status='running', updated_at__lt=timezone.now()-LEASE)
    )
    if business_id is not None:
        query = query.filter(business_id=business_id)
    now = timezone.now()
    for item in query.order_by('updated_at', 'pk').values(
            'pk', 'business_id', 'status', 'updated_at', 'state').iterator(chunk_size=100):
        if item['status'] == 'running' and item['updated_at'] > now - LEASE:
            continue
        channels = (item['state'] or {}).get('channels') or {}
        if any(channel.get('status') == 'pending'
               and not channel.get('draft_only_deferred')
               and (not v1_only or bool(channel.get('active_targets')))
               and (channel_filter is None or name == channel_filter)
               and (target_language is None or channel.get('active_targets') == [target_language])
               for name, channel in channels.items()):
            return item
    return None


def _hold_source_language_conflict(row):
    """Pause V1 work without spending credits while owner language evidence conflicts."""
    from .translation_credits import release_job
    for reservation_id in row.get('credit_reservations_by_target', {}).values():
        release_job(reservation_id)
    row['credit_reservations_by_target'] = {}
    row['credit_fields_by_target'] = {}
    row['credit_exempt_fields_by_target'] = {}
    row['credit_blocked_fields_by_target'] = {}
    row['credit_exhausted_targets'] = []
    row['status'] = 'held'
    row['error'] = 'SourceLanguageConflict'


def _clear_worker_claim(state):
    state['token'] = ''
    for key in ('active_attempt', 'active_channel', 'active_language', 'active_field_keys'):
        state.pop(key, None)


def _recover_stale_worker_claim(business, job, state):
    """Requeue work before provider dispatch; never replay an uncertain call."""
    attempt = state.get('active_attempt')
    phase = attempt.get('phase') if isinstance(attempt, dict) else None
    channel = state.get('active_channel')
    row = state.get('channels', {}).get(channel) if channel else None
    if phase == 'claimed':
        _clear_worker_claim(state)
        job.state = state
        job.status = _job_status(state)
        job.save(update_fields=['state', 'status', 'updated_at'])
        return False

    failure = 'WorkerInterruptedUncertain'
    if isinstance(row, dict):
        language = state.get('active_language')
        if language in row.get('targets', {}):
            row.setdefault('target_errors', {})[language] = failure
            _fail_language(row, language, failure, state.get('active_field_keys') or [])
            reservation_id = row.get('credit_reservations_by_target', {}).pop(language, None)
            if reservation_id:
                from .translation_credits import release_job
                release_job(reservation_id)
            row.get('credit_fields_by_target', {}).pop(language, None)
            row.get('credit_exempt_fields_by_target', {}).pop(language, None)
        else:
            row.update(status='held', error=failure)
        refresh_operation = row.pop('refresh_operation_key', None)
        if refresh_operation:
            from .translation_refresh import release_refresh
            release_refresh(business, refresh_operation)
            released = [value for value in row.get('released_refresh_operations', [])
                        if isinstance(value, str)]
            if refresh_operation not in released:
                released.append(refresh_operation)
            row['released_refresh_operations'] = released[-20:]

    _clear_worker_claim(state)
    job.state = state
    job.status = _job_status(state)
    job.save(update_fields=['state', 'status', 'updated_at'])
    return True


def _mark_translation_dispatching(job_id, token, expected_hash):
    """Persist the no-replay boundary immediately before provider execution."""
    with transaction.atomic():
        job = BusinessTranslation.objects.select_for_update().get(pk=job_id)
        state = deepcopy(job.state)
        attempt = state.get('active_attempt')
        if (state.get('token') != token or not isinstance(attempt, dict)
                or attempt.get('token') != token):
            return False
        channel = state.get('active_channel')
        row = state.get('channels', {}).get(channel, {})
        if row.get('hash') != expected_hash:
            return False
        attempt['phase'] = 'dispatching'
        job.state = state
        job.save(update_fields=['state', 'updated_at'])
        return True


@transaction.atomic
def enqueue(business, *, channel='draft', source_language=None, targets=PUBLIC_TARGETS, owner_targets=None,
            retry=False, retry_language=None, regenerate=False, promote_draft_owner_edits=False, target_scope=None,
            field_scope=None, credit_registered_at=None, credit_operation_key=None, refresh_operation_key=None,
            charge_credits=True, queue_work=True):
    """Queue persisted content only. owner_targets maps language -> canonical fields.

    An explicit retry resets exhausted budgets. Repeated identical saves do not.
    No provider calls, publication, backfill, or source mutations occur here.
    """
    business = Business.objects.select_for_update().get(pk=business.pk)
    snapshot = saved_snapshot(business, channel)
    if snapshot is None:
        return None
    if source_language is not None and normalize_language(source_language) is None:
        raise ValueError('Unsupported source language.')
    targets = tuple(targets)
    if not set(targets) <= set(PUBLIC_TARGETS):
        raise ValueError('Unsupported public target language.')
    if retry_language is not None and (not retry or retry_language not in PUBLIC_TARGETS):
        if not regenerate or retry_language not in PUBLIC_TARGETS:
            raise ValueError('Choose a supported language to retry or regenerate.')
    source = extract_source(snapshot, source_language)
    scoped_fields = None if field_scope is None else tuple(dict.fromkeys(field_scope))
    if scoped_fields is not None and (not scoped_fields or not set(scoped_fields) <= set(source['fields'])):
        raise ValueError('Choose one or more existing translation fields.')
    if regenerate and (scoped_fields is None or retry_language is None):
        raise ValueError('Choose generated fields and a target language to regenerate.')
    job, _ = BusinessTranslation.objects.select_for_update().get_or_create(business=business)
    state = deepcopy(job.state)
    channels = state.setdefault('channels', {})
    old = channels.get(channel, {})
    # Cross-channel reuse is safe only for identical source, language and name.
    if old.get('hash') != source['hash']:
        matching = next((item for key, item in channels.items()
                         if key != channel and item.get('hash') == source['hash']), None)
        if matching:
            old = _merge_reconciled_channel_cells(old, matching, source)
    else:
        old = deepcopy(old)
        for other_channel, other in channels.items():
            if other_channel == channel or other.get('hash') != source['hash']:
                continue
            for lang, cells in other.get('targets', {}).items():
                for key, cell in cells.items():
                    current = old.get('targets', {}).get(lang, {}).get(key, {})
                    completed = cell.get('status') == 'owner-edited' or (
                        cell.get('status') == 'generated'
                        and key in source['fields']
                        and cell.get('source') == digest(source['fields'][key])
                    )
                    if (completed and
                            (current.get('status') in (None, 'missing', 'stale', 'failed') or
                             cell.get('status') == 'owner-edited' and current.get('status') == 'generated')):
                        old['targets'].setdefault(lang, {})[key] = deepcopy(cell)
    changed = old.get('hash') != source['hash']
    row = {**source, 'language_override': normalize_language(source_language), 'targets': {},
           'attempts': 0, 'attempts_by_language': {}, 'target_errors': {},
           'batches': 0, 'error': '', 'status': 'pending'} if changed else deepcopy(old)
    if retry or regenerate:
        row.update(attempts=0, batches=0, error='')
        if retry_language:
            row.setdefault('attempts_by_language', {}).pop(retry_language, None)
            row.setdefault('target_errors', {}).pop(retry_language, None)
        else:
            row['attempts_by_language'] = {}
            row['target_errors'] = {}
        row.pop('credit_exhausted_targets', None)
    # Existing directory rows keep their legacy all-language behavior. V1
    # MicroSite/website rows with an explicit selection queue enabled targets
    # only, while retaining disabled target cells and owner edits in storage.
    selected = ((business.premium_sidebar or {}).get('_claimed_listing') or {}).get('site_languages')
    if isinstance(selected, dict) and isinstance(selected.get('enabled'), list):
        primary = normalize_language(selected.get('primary')) or source['source_language']
        row['active_targets'] = [lang for lang in selected['enabled']
                                 if lang in PUBLIC_TARGETS and lang != primary]
    if target_scope is not None:
        scope = tuple(target_scope)
        enabled = ([normalize_language(value) for value in selected.get('enabled', [])]
                   if isinstance(selected, dict) else [])
        primary = normalize_language(selected.get('primary')) if isinstance(selected, dict) else source['source_language']
        if (not scope or not set(scope) <= set(PUBLIC_TARGETS) or primary in scope
                or not set(scope) <= set(enabled)):
            raise ValueError('Choose an enabled secondary language to translate.')
        row['active_targets'] = list(dict.fromkeys(scope))
    row['active_field_scope'] = list(scoped_fields) if scoped_fields is not None else None
    for lang in set(old.get('targets', {})) | set(targets):
        cells = {}
        for key, value in source['fields'].items():
            previous = deepcopy(old.get('targets', {}).get(lang, {}).get(key, {}))
            # Adopt provenance for already-completed cells on an explicit save,
            # before a changed automatic source clears the channel language.
            if previous.get('status') == 'generated' and old.get('source_language'):
                previous.setdefault('source_language', old['source_language'])
            if previous.get('status') == 'owner-edited':
                cells[key] = previous
            elif (regenerate and lang == retry_language and key in scoped_fields
                  and previous.get('status') == 'generated'):
                # Explicit regeneration may replace only machine output. Owner
                # edits are handled above and remain immutable to generation.
                cells[key] = {**previous, 'status': 'stale'}
            elif (not changed and previous.get('status') == 'failed'
                  and (not retry or retry_language is not None and lang != retry_language)):
                cells[key] = previous
            elif (previous.get('status') == 'generated'
                  and (not isinstance(previous.get('value'), str) or not previous['value'].strip())
                  and previous.get('source') == digest(value)
                  and row.get('source_language') and previous.get('source_language') == row['source_language']):
                # Empty machine output is never complete. Normalize it when
                # re-enqueuing too, so the worker can actually pick it up.
                cells[key] = {**previous, 'status': 'missing'}
            elif (previous.get('status') == 'generated'
                  and isinstance(previous.get('value'), str)
                  and previous.get('value', '').strip() == value.strip()
                  and previous.get('source') == digest(value)):
                # A provider echo is never a translation. Protected titles
                # resolve to original-preserved; every other field can retry.
                cells[key] = {**previous, 'status': 'missing'}
            elif (row.get('active_targets') is not None and row.get('source_language')
                  and lang != row['source_language'] and _approved_shared_term(key, value, lang)):
                cells[key] = {'value': value, 'source': digest(value),
                              'source_language': row['source_language'], 'status': 'generated'}
            elif previous.get('source') == digest(value) and row.get('source_language') and previous.get('source_language') == row['source_language']:
                cells[key] = previous
                if ((changed or retry and (retry_language is None or retry_language == lang))
                        and (scoped_fields is None or key in scoped_fields)
                        and previous.get('status') == 'failed'):
                    cells[key]['status'] = 'stale' if previous.get('value') else 'missing'
            else:
                cells[key] = {**previous, 'status': 'stale' if previous.get('value') else 'missing'}
        row['targets'][lang] = cells
    for lang, fields in (owner_targets or {}).items():
        if lang not in PUBLIC_TARGETS or not isinstance(fields, dict) or not set(fields) <= set(source['fields']):
            raise ValueError('Invalid owner target fields.')
        for key, value in fields.items():
            if not isinstance(value, str):
                raise ValueError('Owner translations must be strings.')
            if key == _path(('about', 'rich')):
                value = sanitize_about_rich(value)[0]
            row['targets'].setdefault(lang, {})[key] = {'value': value, 'source': digest(source['fields'][key]), 'status': 'owner-edited'}
            if is_original_text_protected_field(key):
                row['targets'][lang][key]['keep_original'] = False
    # Draft translation work is private. Defer any previously queued public
    # channel until an explicit published-channel enqueue (for example, a
    # deliberate publish or public-language action) resumes it.
    if channel == 'draft':
        published = channels.get('published')
        if published and published.get('status') == 'pending':
            published['draft_only_deferred'] = True
    elif channel == 'published':
        row.pop('draft_only_deferred', None)
    if promote_draft_owner_edits and channel == 'published':
        # Only explicit publication may replace an older public owner edit
        # with the owner's current private edit. A routine published enqueue
        # must continue to preserve the previously published choice.
        draft = channels.get('draft', {})
        if draft.get('hash') == source['hash'] and draft.get('source_language') == source['source_language']:
            for lang, cells in draft.get('targets', {}).items():
                if lang not in PUBLIC_TARGETS:
                    continue
                for key, cell in cells.items():
                    if key in source['fields'] and cell.get('status') == 'owner-edited' and isinstance(cell.get('value'), str):
                        row['targets'].setdefault(lang, {})[key] = deepcopy(cell)
    row['status'] = _row_status(row)
    if not queue_work:
        row['active_field_scope'] = []
        row['status'] = _row_status(row)
    if (not changed and not retry and not regenerate and old.get('status') == 'failed'
            and row.get('active_targets') == old.get('active_targets') and _pending(row)):
        # A repeated identical save is not an implicit retry of failed cells.
        row['status'] = 'failed'
    # Run authorization never transfers merely because another channel matches.
    # Explicit normal owner actions remain the existing automatic workflow.
    existing = channels.get(channel, {})
    marker = existing.get('rollout')
    row.pop('rollout', None)
    if marker and existing.get('hash') == source['hash'] and not owner_targets and not retry and not regenerate:
        row['rollout'] = deepcopy(marker)
        if existing.get('status') == 'held':
            row['status'] = 'held'
    for operation_key in (credit_operation_key, refresh_operation_key):
        if not operation_key:
            continue
        operation = str(operation_key)
        operations = [value for value in row.get('operation_keys', []) if isinstance(value, str)]
        if operation not in operations:
            operations.append(operation)
        row['operation_keys'] = operations[-20:]
    if refresh_operation_key:
        row['refresh_operation_key'] = str(refresh_operation_key)
    conflict = source_language_conflict(business) if channel == 'draft' else None
    if conflict:
        _hold_source_language_conflict(row)
    elif channel == 'draft' and charge_credits:
        from .translation_credits import attach_job_credits
        row = attach_job_credits(
            business, row, old, source, registered_at=credit_registered_at,
            operation_key=credit_operation_key, retry=retry, target_scope=target_scope,
            field_scope=scoped_fields,
        )
        if row.get('credit_exhausted_targets'):
            row['error'] = 'CreditsExhausted'
            if not _pending(row):
                row['status'] = 'held'
        elif row.get('credit_blocked_fields_by_target') and not _pending(row):
            row['error'] = 'TranslationCreditsRequired'
            row['status'] = 'held'
        # Credit attachment can make fields eligible after the initial status
        # calculation above. Recompute the queue state so newly reserved work
        # is visible to the worker. Preserve explicit rollout holds.
        if not row.get('rollout'):
            row['status'] = _row_status(row)
    if channels.get(channel) == row:
        return job
    channels[channel] = row
    active_attempt = state.get('active_attempt')
    active_claim = bool(
        job.status == 'running' and state.get('token')
        and isinstance(active_attempt, dict)
        and active_attempt.get('phase') in ('claimed', 'dispatching')
    )
    if not active_claim:
        state['token'] = ''
    job.state = state
    job.status = 'running' if active_claim else _job_status(state)
    job.save(update_fields=['state', 'status', 'updated_at'])
    return job


def sync_micro_site_translations_after_save(business, previous_snapshot, current_snapshot, *, registered_at):
    """Reconcile saved draft fields and queue only changed copy when auto work is enabled.

    Reconciliation is always local and provider-free, so valid translations
    remain visible in owner previews even when automatic generation or the
    monthly refresh allowance is unavailable. New provider work is queued only
    behind the existing automatic-worker, generation, worker, and provider gates.
    """
    if not isinstance(current_snapshot, dict):
        return {'queued': False, 'reason': 'no_saved_draft', 'field_keys': []}
    current = extract_source(current_snapshot)
    previous = extract_source(previous_snapshot or {})
    if previous['hash'] == current['hash']:
        return {'queued': False, 'reason': 'no_translation_source_change', 'field_keys': []}

    changed_fields = [key for key, value in current['fields'].items()
                      if previous['fields'].get(key) != value]
    if previous['source_language'] != current['source_language']:
        changed_fields = list(current['fields'])

    # Update the current source fingerprint first without scheduling work.
    # enqueue() retains generated/manual cells only when their own source
    # fingerprints still match, and marks changed cells missing/outdated.
    enqueue(business, channel='draft', targets=(), charge_credits=False, queue_work=False)
    if not changed_fields:
        return {'queued': False, 'reason': 'no_changed_translation_fields', 'field_keys': []}

    from django.conf import settings
    if not (getattr(settings, 'MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED', False)
            and getattr(settings, 'MICROSITE_TRANSLATION_GENERATION_ENABLED', False)
            and getattr(settings, 'MICROSITE_TRANSLATION_WORKER_ENABLED', False)):
        return {'queued': False, 'reason': 'automatic_worker_disabled', 'field_keys': changed_fields}
    from .ai_suggestions import suggestions_are_available
    if not suggestions_are_available():
        return {'queued': False, 'reason': 'translation_provider_unavailable', 'field_keys': changed_fields}

    claimed = (business.premium_sidebar or {}).get('_claimed_listing') or {}
    selection = claimed.get('site_languages') or {}
    primary = normalize_language(selection.get('primary')) or current['source_language']
    targets = list(dict.fromkeys(
        language for value in (selection.get('enabled') or [])
        if (language := normalize_language(value)) in PUBLIC_TARGETS and language != primary
    ))
    if not targets:
        return {'queued': False, 'reason': 'no_enabled_target_languages', 'field_keys': changed_fields}

    operation_key = uuid.uuid5(
        uuid.NAMESPACE_URL,
        f"listacrosseu:automatic-microsite-update:{business.pk}:{current['hash']}:{','.join(targets)}:{'|'.join(changed_fields)}",
    )
    refresh_operation_key = None
    free_tier = business.tier in {'free', 'claimed'}
    if free_tier:
        from .translation_refresh import RefreshQuotaExceeded, reserve_refresh
        try:
            reserve_refresh(business, operation_key, registered_at)
        except RefreshQuotaExceeded:
            return {'queued': False, 'reason': 'refresh_allowance_exhausted', 'field_keys': changed_fields}
        # Existing idempotency key means this exact source update was already
        # admitted. Re-enqueueing is safe; it does not claim another slot.
        refresh_operation_key = operation_key

    enqueue(
        business, channel='draft', targets=targets, target_scope=targets,
        field_scope=changed_fields, refresh_operation_key=refresh_operation_key,
        credit_registered_at=registered_at, credit_operation_key=operation_key,
        charge_credits=not free_tier,
    )
    return {'queued': True, 'reason': 'queued', 'field_keys': changed_fields}


@transaction.atomic
def set_original_text_preference(business, language, key, keep_original):
    """Persist a title preference without queueing work or reserving credits."""
    if not is_original_text_protected_field(key) or type(keep_original) is not bool:
        raise ValueError('Choose a protected video title and a boolean original-text preference.')
    business = Business.objects.select_for_update().get(pk=business.pk)
    snapshot = saved_snapshot(business, 'draft')
    if snapshot is None:
        raise ValueError('No saved MicroSite draft is available.')
    source = extract_source(snapshot)
    if key not in source['fields']:
        raise ValueError('The video title is no longer in the current source.')

    job, _ = BusinessTranslation.objects.select_for_update().get_or_create(business=business)
    state = deepcopy(job.state)
    if translation_job_has_active_attempt(job, state):
        raise ValueError('Wait for the active translation batch to finish before changing this title preference.')
    channels = state.setdefault('channels', {})
    row = channels.get('draft')
    if row is None:
        claimed = (business.premium_sidebar or {}).get('_claimed_listing') or {}
        selection = claimed.get('site_languages') or {}
        primary = normalize_language(selection.get('primary')) or source['source_language']
        row = {
            **source, 'language_override': None, 'targets': {}, 'attempts': 0,
            'attempts_by_language': {}, 'target_errors': {}, 'batches': 0,
            'error': '', 'status': 'done',
            'active_targets': [value for value in selection.get('enabled', [])
                               if value in PUBLIC_TARGETS and value != primary],
            'active_field_scope': [],
        }
        channels['draft'] = row
    elif row.get('hash') != source['hash'] or row.get('source_language') != source['source_language']:
        raise ValueError('Refresh translations after the source changes before changing this title preference.')

    cell = row.setdefault('targets', {}).setdefault(language, {}).setdefault(key, {
        'value': '', 'source': digest(source['fields'][key]),
        'source_language': source['source_language'], 'status': 'missing',
    })
    cell['keep_original'] = keep_original
    if not keep_original:
        is_current_translation = (
            cell.get('status') in ('generated', 'owner-edited')
            and isinstance(cell.get('value'), str) and bool(cell['value'].strip())
            and cell.get('source') == digest(source['fields'][key])
        )
        if not is_current_translation:
            cell['status'] = 'stale' if cell.get('value') else 'missing'
            if cell['status'] == 'missing':
                cell['source'] = digest(source['fields'][key])
                cell['source_language'] = source['source_language']
    job.state = state
    job.save(update_fields=['state', 'updated_at'])
    reconcile_translation_job(job)
    return job


def status(business, channel='draft'):
    """Read-only review contract. Auth/access checks belong to the calling endpoint."""
    snapshot = saved_snapshot(business, channel)
    job = translation_job_for_business(business)
    state = job.state if job else {}
    stored = state.get('channels', {}).get(channel, {})
    source = extract_source(snapshot or {}, stored.get('language_override'))
    matches = snapshot is not None and stored.get('hash') == source['hash']
    field_status = translation_status(snapshot or {}, state, channel, stored.get('language_override'))
    language = field_status['source_language']
    rows = stored.get('targets', {}) if stored.get('source_language') == language else {}
    languages = []
    for target in PUBLIC_TARGETS:
        if target == language:
            continue
        fields = []
        for key, value in source['fields'].items():
            cell = rows.get(target, {}).get(key, {})
            resolved = resolve_translation_field(
                key, value, cell,
                field_status['targets'].get(target, {}).get(key, 'missing'),
            )
            fields.append({'key': key, 'source': value, **resolved})
        languages.append({'language': target, 'fields': fields})
    job_status = stored.get('status', 'missing') if matches else 'missing'
    if matches and job and job.status == 'running' and state.get('active_channel') == channel:
        job_status = 'running' if job.updated_at > timezone.now()-LEASE else 'pending'
    return {'source_language': language, 'status': job_status,
            'error': stored.get('error', '') if matches else '',
            'hash': source['hash'], 'etag': digest({'channel': channel, 'source': source['hash'], 'stored': stored if matches else {}}),
            'languages': languages}


def overlay(data, business, language, channel='published'):
    """Read-only serializer adapter. Only the exact persisted channel can overlay."""
    snapshot = saved_snapshot(business, channel)
    job = translation_job_for_business(business)
    state = job.state if job else {}
    stored = state.get('channels', {}).get(channel, {})
    result = deepcopy(data)
    if snapshot is not None:
        translated = apply_overlay(snapshot, state, language, channel=channel,
                                   source_language=stored.get('language_override'))
        # Preserve the serializer's visibility/filtering decisions. Never add
        # private/missing source fields or replace collections with raw rows.
        for field in SCALARS:
            if field in result and field in translated and data[field] == snapshot.get(field):
                result[field] = translated[field]
        for field in COLLECTIONS:
            if field in result and data[field] == snapshot.get(field):
                result[field] = translated.get(field, data[field])
    result['translation_status'] = translation_status(snapshot or {}, state, channel, stored.get('language_override'))
    return result


@transaction.atomic
def apply_owner_translation(business, language, key, value, expected_hash, channel='draft'):
    """CAS edit for the shared field-review UI; blank owner values stay protected."""
    business = Business.objects.select_for_update().get(pk=business.pk)
    current = status(business, channel)
    if expected_hash != current['hash']:
        raise ValueError('Translation source changed; reload before editing.')
    if language == current['source_language']:
        raise ValueError('Edit source content directly, not through a translation.')
    if saved_snapshot(business, channel) is None:
        raise ValueError('No saved snapshot for this channel.')
    job = translation_job_for_business(business)
    override = job.state.get('channels', {}).get(channel, {}).get('language_override') if job else None
    enqueue(business, channel=channel, source_language=override, owner_targets={language: {key: value}})
    return status(business, channel)


def _fail(row, error):
    row.update(status='failed', error=error)
    active = row.get('active_targets')
    for lang, cells in row['targets'].items():
        if lang == row.get('source_language') or active is not None and lang not in active:
            continue
        for key, cell in cells.items():
            if (cell['status'] in ('missing', 'stale')
                    and not original_text_is_protected(key, cell, row.get('fields', {}).get(key))):
                cell['status'] = 'failed'


def _restore_reconfirmed_cells(row):
    """Reuse accepted copy only after both source language and field reconfirm."""
    for cells in row['targets'].values():
        for key, cell in cells.items():
            if (cell.get('status') == 'stale' and cell.get('source_language') == row['source_language']
                    and key in row['fields'] and cell.get('source') == digest(row['fields'][key])
                    and isinstance(cell.get('value'), str) and cell['value'].strip()):
                cell['status'] = 'generated'


def process_one(business_id=None, *, v1_only=False, target_language=None, channel_filter=None):
    # Fail closed: recovery installs queue/read/edit support, but no worker may
    # detect or generate text until the provider path is separately approved.
    from django.conf import settings
    if not getattr(settings, "MICROSITE_TRANSLATION_WORKER_ENABLED", False):
        return False
    if settings.STAGING_NOINDEX is not True and not getattr(
        settings, "MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED", False
    ):
        return False
    """One leased provider batch, bounded even when workers crash repeatedly."""
    candidate = _next_worker_candidate(
        business_id, v1_only=v1_only, target_language=target_language, channel_filter=channel_filter,
    )
    if not candidate:
        return False
    with transaction.atomic():
        business = Business.objects.select_for_update().get(pk=candidate['business_id'])
        job = BusinessTranslation.objects.select_for_update().get(pk=candidate['pk'])
        if job.status not in ('pending', 'running'):
            return False
        state = deepcopy(job.state)
        if job.status == 'running':
            if job.updated_at > timezone.now()-LEASE:
                return False
            return _recover_stale_worker_claim(business, job, state)
        channel = next((key for key, row in state['channels'].items()
                        if row['status'] == 'pending' and not row.get('draft_only_deferred') and
                        (not v1_only or bool(row.get('active_targets'))) and
                        (channel_filter is None or key == channel_filter) and
                        (target_language is None or row.get('active_targets') == [target_language])), None)
        if channel is None:
            if v1_only:
                # A legacy published channel can still be pending on this
                # business. The V1 timer must never spend on that channel.
                return False
            job.status = _job_status(state)
            job.save(update_fields=['status', 'updated_at'])
            return True
        row = state['channels'][channel]
        if channel == 'draft' and source_language_conflict(business):
            _hold_source_language_conflict(row)
            state['token'] = ''
            job.state = state
            job.status = _job_status(state)
            job.save(update_fields=['state', 'status', 'updated_at'])
            return True
        from .translation_rollout import worker_allowed
        if not worker_allowed(row, business.pk, channel):
            row.update(status='held', error='RolloutApprovalRequired')
            job.state = state
            job.status = _job_status(state)
            job.save(update_fields=['state', 'status', 'updated_at'])
            return True
        snapshot = saved_snapshot(business, channel)
        if snapshot is None or extract_source(snapshot, row.get('language_override'))['hash'] != row['hash']:
            _fail(row, 'SourceChanged')
        elif row['batches'] >= MAX_BATCHES or (not row.get('source_language') and row['attempts'] >= MAX_ATTEMPTS):
            _fail(row, 'TranslationRetryRequired')
        if row['status'] == 'failed':
            job.state = state
            job.status = _job_status(state)
            job.save(update_fields=['state', 'status', 'updated_at'])
            return True
        language = None
        fields = {}
        oversized_key = None
        if row['source_language']:
            for lang, cells in row['targets'].items():
                if lang == row['source_language'] or row.get('active_targets') is not None and lang not in row['active_targets']:
                    continue
                allowed_credit_fields = None
                blocked_credit_fields = set()
                if row.get('credit_version'):
                    allowed_credit_fields = set(row.get('credit_fields_by_target', {}).get(lang, [])) | set(row.get('credit_exempt_fields_by_target', {}).get(lang, []))
                    blocked_credit_fields = set(row.get('credit_blocked_fields_by_target', {}).get(lang, []))
                field_scope = row.get('active_field_scope')
                pending = {key: row['fields'][key] for key, cell in cells.items()
                           if cell['status'] in ('missing', 'stale')
                           and not original_text_is_protected(key, cell, row['fields'].get(key))
                           and (field_scope is None or key in field_scope)
                           and (allowed_credit_fields is None or key in allowed_credit_fields)
                           and key not in blocked_credit_fields}
                if pending:
                    language = lang
                    size = 0
                    for key, value in pending.items():
                        if size + len(value) > 6000:
                            if not fields:
                                oversized_key = key
                            break
                        fields[key] = value
                        size += len(value)
                    break
        if oversized_key:
            target_cells = row['targets'][language]
            target_cells[oversized_key]['status'] = 'failed'
            row.setdefault('target_errors', {})[language] = 'TranslationFieldTooLong'
            row['status'] = _row_status(row)
            state['token'] = ''
            job.state = state
            job.status = _job_status(state)
            job.save(update_fields=['state', 'status', 'updated_at'])
            return True
        if language and row.setdefault('attempts_by_language', {}).get(language, 0) >= MAX_ATTEMPTS:
            _fail_language(row, language, row.get('target_errors', {}).get(language, 'TranslationRetryRequired'))
            job.state = state
            job.status = _job_status(state)
            job.save(update_fields=['state', 'status', 'updated_at'])
            return True
        token = uuid.uuid4().hex
        state['token'] = token
        state['active_attempt'] = {
            'token': token, 'phase': 'claimed', 'field_keys': list(fields),
        }
        state['active_channel'] = channel
        if language:
            state['active_language'] = language
            state['active_field_keys'] = list(fields)
        else:
            state.pop('active_language', None)
            state.pop('active_field_keys', None)
        row['attempts'] += 1
        row['batches'] += 1
        if language:
            attempts = row.setdefault('attempts_by_language', {})
            attempts[language] = attempts.get(language, 0) + 1
        job.state = state
        job.status = 'running'
        job.save(update_fields=['state', 'status', 'updated_at'])
        expected = deepcopy(row)
    error, translated, detected, budget_failed = '', {}, None, False
    provider_error_code, provider_error_message, provider_request_id = '', '', ''
    from .translation_provider_budget import rollout_budget, platform_budget, BudgetError
    marker = expected.get('rollout')
    try:
        if not _mark_translation_dispatching(candidate['pk'], token, expected['hash']):
            error = 'SourceChanged'
        else:
            with platform_budget(), (rollout_budget(marker['run_id']) if marker else nullcontext()):
                if not expected['source_language']:
                    detection = detect_source_language(SimpleNamespace(), snapshot)
                    detected = resolve_source_language(SimpleNamespace(), snapshot, detection=detection)['language']
                    if not detected:
                        error = 'Confirm the source content language before translating (' + detection.get('reason', 'unresolved') + ').'
                elif fields:
                    translated = generate_website_translation({
                        'source_language': expected['source_language'],
                        **translation_target(language),
                        'business_name': expected['business_name'], 'fields': fields})
                    if not isinstance(translated, dict) or set(translated) != set(fields) or any(
                            not isinstance(value, str) or not value.strip() or len(value) > 5000
                            for value in translated.values()):
                        raise ValueError('InvalidTranslation')
    except BudgetError:
        error, budget_failed = ('RolloutBudgetStopped' if marker else 'PlatformBudgetStopped'), True
        translated, detected = {}, None
    except Exception as exc:
        if isinstance(exc, urllib.error.HTTPError):
            error = f'ProviderHTTP{exc.code}'
        elif isinstance(exc, urllib.error.URLError):
            error = 'ProviderNetworkError'
        else:
            error = type(exc).__name__
        diagnostic = sanitize_provider_error_code(getattr(exc, 'diagnostic_code', ''), '')
        provider_error_code = sanitize_provider_error_code(getattr(exc, 'provider_error_code', ''), '')
        provider_error_message = sanitize_provider_error_message(getattr(exc, 'diagnostic_message', ''))
        provider_request_id = sanitize_provider_request_id(getattr(exc, 'provider_request_id', ''))
        logger.warning('business_translation_provider_failure business_id=%s channel=%s language=%s units=%s error=%s provider_code=%s diagnostic=%s request_id=%s provider_message=%s retryable=%s',
                       business_id or candidate['business_id'], channel, language,
                       ','.join(sorted({json.loads(key)[0] for key in fields})), error,
                       provider_error_code, diagnostic, provider_request_id, provider_error_message,
                       error in ('ProviderHTTP429', 'ProviderNetworkError', 'TimeoutError', 'URLError'))
    with transaction.atomic():
        business = Business.objects.select_for_update().get(pk=candidate['business_id'])
        job = BusinessTranslation.objects.select_for_update().get(pk=candidate['pk'])
        if job.state.get('token') != token:
            return True
        if marker:
            from listings.models import TranslationRolloutRun
            TranslationRolloutRun.objects.select_for_update().get(pk=marker['run_id'])
        if marker and not worker_allowed(expected, business.pk, channel):
            state = deepcopy(job.state)
            state['channels'][channel].update(status='held', error='RolloutApprovalRevoked')
            _clear_worker_claim(state)
            job.state = state
            job.status = _job_status(state)
            job.save(update_fields=['state', 'status', 'updated_at'])
            return True
        before_state = deepcopy(job.state)
        state = deepcopy(job.state)
        attempted_field_keys = state.get('active_field_keys') or []
        row = state['channels'][channel]
        snapshot = saved_snapshot(business, channel)
        accepted = 0
        current_hash = (extract_source(snapshot, row.get('language_override'))['hash']
                        if snapshot is not None else None)
        superseded_source = row.get('hash') != expected['hash']
        if snapshot is None or current_hash != expected['hash'] and not superseded_source:
            _fail(row, 'SourceChanged')
        if not superseded_source and row['status'] != 'failed' and not error:
            if detected:
                row['source_language'] = normalize_language(detected)
                row['source_detection'] = deepcopy(detection)
                if not marker or marker.get('action') != 'detect-only':
                    _restore_reconfirmed_cells(row)
                accepted = 1
            for key, value in translated.items():
                if key == _path(('about', 'rich')):
                    value = sanitize_about_rich(value)[0]
                if not value.strip() or value.strip() == fields[key].strip():
                    continue
                current_cell = row['targets'].get(language, {}).get(key, {})
                if current_cell.get('status') not in ('missing', 'stale'):
                    continue
                row['targets'][language][key] = {'value': value, 'source': digest(fields[key]),
                                                'source_language': row['source_language'], 'status': 'generated'}
                accepted += 1
            # Both channels may have been enqueued before either finished.
            # Share only matching source fingerprints and pending target cells.
            for other_channel, other in state['channels'].items():
                if other_channel == channel or other.get('hash') != row['hash']:
                    continue
                # A deferred public queue must remain completely untouched by
                # private draft translation, even when source fingerprints match.
                if other.get('draft_only_deferred'):
                    continue
                if marker or other.get('rollout'):
                    # Reuse only within this run's explicitly approved channels.
                    other_marker = other.get('rollout', {})
                    if (not marker or other_marker.get('run_id') != marker['run_id'] or
                            other_marker.get('action') != 'translate' or not worker_allowed(other, business.pk, other_channel)):
                        continue
                if detected and not other.get('source_language'):
                    other['source_language'] = row['source_language']
                    other['source_detection'] = deepcopy(detection)
                    _restore_reconfirmed_cells(other)
                for key in translated:
                    cell = row['targets'].get(language, {}).get(key, {})
                    target = other.get('targets', {}).get(language, {}).get(key, {})
                    if cell.get('status') == 'generated' and target.get('status') in ('missing', 'stale'):
                        other['targets'][language][key] = deepcopy(cell)
                if other.get('status') == 'pending':
                    other['status'] = _row_status(other)
            if accepted:
                row['attempts'] = 0
                if language:
                    row.setdefault('attempts_by_language', {})[language] = 0
                    row.setdefault('target_errors', {}).pop(language, None)
            row['status'] = _row_status(row)
        field_scope = set(attempted_field_keys)
        language_pending = bool(language and any(
            cell.get('status') in ('missing', 'stale')
            and not original_text_is_protected(key, cell, row.get('fields', {}).get(key))
            and key in field_scope
            for key, cell in row.get('targets', {}).get(language, {}).items()
        ))
        if row['status'] != 'failed' and language and (error or not accepted and language_pending) and not superseded_source:
            failure = error or 'EmptyTranslation'
            row.setdefault('target_errors', {})[language] = failure
            # Provider and response failures end this explicit owner request.
            # A later attempt requires a new owner action; the worker never
            # retries a failed batch on a subsequent polling tick.
            _fail_language(row, language, failure, attempted_field_keys)
            logger.warning('business_translation_batch_incomplete business_id=%s channel=%s language=%s units=%s error=%s provider_code=%s request_id=%s provider_message=%s attempt=%s retryable=%s',
                           business.pk, channel, language,
                           ','.join(sorted({json.loads(key)[0] for key in fields})), failure,
                           provider_error_code, provider_request_id, provider_error_message,
                           row['attempts_by_language'][language],
                           failure in ('ProviderHTTP429', 'ProviderNetworkError', 'TimeoutError', 'URLError'))
        refresh_operation = row.get('refresh_operation_key')
        if refresh_operation and accepted:
            row.pop('refresh_operation_key', None)
        elif refresh_operation and (error or language):
            from .translation_refresh import release_refresh
            release_refresh(business, refresh_operation)
            row.pop('refresh_operation_key', None)
            released = [value for value in row.get('released_refresh_operations', []) if isinstance(value, str)]
            if refresh_operation not in released:
                released.append(refresh_operation)
            row['released_refresh_operations'] = released[-20:]
        row['error'] = row.get('error', '') if row['status'] == 'failed' else (error if not language else '')
        if budget_failed or marker and marker.get('action') == 'detect-only':
            row['status'] = 'held'
            row['error'] = error or 'Source detected; review a new translation manifest.'
        if row['status'] == 'pending' and (row['batches'] >= MAX_BATCHES or not row.get('source_language') and row['attempts'] >= MAX_ATTEMPTS):
            _fail(row, error or 'TranslationRetryRequired')
        if language and row.get('credit_version'):
            reservation_id = row.get('credit_reservations_by_target', {}).get(language)
            charged_fields = row.get('credit_fields_by_target', {}).get(language, [])
            pending_charged = any(row.get('targets', {}).get(language, {}).get(key, {}).get('status') in ('missing', 'stale')
                                  for key in charged_fields)
            terminal = row['status'] in ('failed', 'done')
            if reservation_id and (not pending_charged or terminal) and not budget_failed:
                translated_chars = sum(
                    len(row['fields'].get(key, ''))
                    for key in charged_fields
                    if row.get('targets', {}).get(language, {}).get(key, {}).get('status') == 'generated'
                    and row['targets'][language][key].get('source') == digest(row['fields'].get(key, ''))
                )
                from .translation_credits import settle_job
                settle_job(reservation_id, translated_chars)
                row.get('credit_reservations_by_target', {}).pop(language, None)
                row.get('credit_fields_by_target', {}).pop(language, None)
        _clear_worker_claim(state)
        if marker:
            from .translation_rollout import record_changes
            state = record_changes(marker['run_id'], business.pk, before_state, state)
        job.state = state
        job.status = _job_status(state)
        job.save(update_fields=['state', 'status', 'updated_at'])
    return True
