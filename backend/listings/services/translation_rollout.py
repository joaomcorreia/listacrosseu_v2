"""Approval and rollback boundaries around the existing business translation job."""
from copy import deepcopy
import uuid

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from listings.models import Business, BusinessClaimRequest, BusinessTranslation, TranslationRolloutRun
from .business_translation import CHANNELS, PUBLIC_TARGETS, digest, enqueue, extract_source, saved_snapshot, _job_status, _pending, _restore_reconfirmed_cells

SALT = 'business-translation-rollout-v1'


def require_staging():
    if not (getattr(settings, 'STAGING_NOINDEX', False) is True and
            getattr(settings, 'TRANSLATION_ROLLOUT_STAGING_ENABLED', False) is True):
        raise ValueError('Rollout is staging-only; explicit staging rollout enablement and STAGING_NOINDEX are required.')


def scope_query(scope):
    owners = (Q(premium_sidebar___claimed_listing__has_key='draft') |
              Q(premium_sidebar___claimed_listing__has_key='published') |
              Q(pk__in=BusinessClaimRequest.objects.filter(status='verified', owner__isnull=False).values('listing_id')))
    if scope not in ('owner', 'directory'):
        raise ValueError('Choose owner or directory scope.')
    return Business.objects.filter(owners) if scope == 'owner' else Business.objects.exclude(owners)


def _selection(business, channel, state):
    snapshot = saved_snapshot(business, channel)
    if snapshot is None:
        raise ValueError('Selected snapshot is no longer available.')
    source = extract_source(snapshot)
    row = state.get('channels', {}).get(channel, {})
    language = source['source_language']
    if row.get('hash') == source['hash']:
        language = row.get('source_language') or language
    return {'business': business.pk, 'channel': channel, 'source_hash': source['hash'],
            'state_hash': digest(row), 'source_language': language, 'field_count': len(source['fields'])}


def prepare_manifest(ids, *, scope='owner', channels=CHANNELS, budget, authorize_detection=False):
    """Read-only signed proposal. No rows, jobs, or provider calls."""
    if not 1 <= len(set(ids)) <= 20:
        raise ValueError('Select 1–20 explicit business IDs.')
    return prepare_plan(ids, scope=scope, channels=channels, budget=budget,
                        authorize_detection=authorize_detection)['batches'][0]


def prepare_plan(ids, *, scope='owner', channels=CHANNELS, budget, authorize_detection=False):
    """Read-only parent plan; child approvals share one cumulative budget."""
    require_staging()
    ids = sorted(set(ids))
    if not ids or any(type(pk) is not int or pk < 1 for pk in ids):
        raise ValueError('Select explicit positive business IDs.')
    if not channels or not set(channels) <= set(CHANNELS):
        raise ValueError('Invalid snapshot channels.')
    businesses = list(scope_query(scope).filter(pk__in=ids).order_by('pk'))
    if [business.pk for business in businesses] != ids:
        raise ValueError('Selected IDs do not all belong to the approved scope.')
    rows = []
    for business in businesses:
        state = BusinessTranslation.objects.filter(business=business).values_list('state', flat=True).first() or {}
        for channel in channels:
            if saved_snapshot(business, channel) is None:
                continue
            row = _selection(business, channel, state)
            row['action'] = 'translate' if row['source_language'] else 'detect-only' if authorize_detection else 'hold'
            if not row['field_count']:
                row['action'] = 'hold'
            rows.append(row)
    if not rows:
        raise ValueError('No persisted snapshots selected.')
    batches = [ids[offset:offset+20] for offset in range(0, len(ids), 20)]
    manifest = {'version': 1, 'environment': 'staging', 'scope': scope, 'ids': ids, 'batches': batches,
                'targets': list(PUBLIC_TARGETS), 'rows': rows, 'budget': budget,
                'uncertain_authorization': 'detect-only' if authorize_detection else 'hold'}
    proposals = []
    for index, batch_ids in enumerate(batches):
        envelope = {'plan': manifest, 'batch': index}
        proposals.append({'manifest': manifest, 'batch': index, 'ids': batch_ids,
                          'approval_hash': digest(envelope),
                          'signed_manifest': signing.dumps(envelope, salt=SALT, compress=True)})
    return {'plan_hash': digest(manifest), 'manifest': manifest, 'batches': proposals}


def _verify(token, approval_hash):
    require_staging()
    try:
        envelope = signing.loads(token, salt=SALT, max_age=24*60*60)
    except signing.BadSignature as exc:
        raise ValueError('Invalid, tampered, or expired rollout manifest.') from exc
    if not approval_hash or approval_hash != digest(envelope):
        raise ValueError('Explicit approval hash must match the reviewed manifest.')
    manifest, index = envelope['plan'], envelope['batch']
    if manifest.get('version') != 1 or manifest.get('environment') != 'staging':
        raise ValueError('Unsupported manifest.')
    if type(index) is not int or not 0 <= index < len(manifest['batches']) or not 1 <= len(manifest['batches'][index]) <= 20:
        raise ValueError('Invalid approved selection size.')
    return manifest, index


@transaction.atomic
def approve_manifest(token, *, approval_hash, approved_by):
    manifest, index = _verify(token, approval_hash)
    ids = manifest['batches'][index]
    selected_rows = [row for row in manifest['rows'] if row['business'] in ids]
    if not isinstance(approved_by, str) or not approved_by.strip() or len(approved_by) > 200:
        raise ValueError('Record the approving operator.')
    # Stable lock order shared with worker/rollback: businesses, jobs, then run.
    businesses = list(Business.objects.select_for_update().filter(pk__in=ids).order_by('pk'))
    previous = TranslationRolloutRun.objects.filter(manifest_hash=digest(manifest)).first()
    if previous and index in previous.approved_batches:
        return previous  # Replay never restarts, reapproves, or resets budgets.
    if previous and previous.status != 'approved':
        raise ValueError('This rollout is no longer active; prepare a new reviewed plan.')
    if set(scope_query(manifest['scope']).filter(pk__in=ids).values_list('pk', flat=True)) != set(ids):
        raise ValueError('Approved scope changed; prepare a new manifest.')
    by_id = {business.pk: business for business in businesses}
    states = {}
    for business in businesses:
        job = BusinessTranslation.objects.select_for_update().filter(business=business).first()
        if job and job.status == 'running':
            raise ValueError('Selected business has an active worker; review again after it settles.')
        states[business.pk] = deepcopy(job.state) if job else {}
    for selected in selected_rows:
        current = _selection(by_id[selected['business']], selected['channel'], states[selected['business']])
        if any(current[key] != selected[key] for key in current):
            raise ValueError('Source or target state drifted after review; prepare a new manifest.')
    run, created = TranslationRolloutRun.objects.get_or_create(manifest_hash=digest(manifest),
        defaults={'manifest': manifest, 'approved_by': approved_by.strip()})
    run = TranslationRolloutRun.objects.select_for_update().get(pk=run.pk)
    if run.status != 'approved':
        raise ValueError('Rollout is no longer active.')
    from .translation_provider_budget import initialize_run_budget
    if created:
        initialize_run_budget(run, manifest['budget'])
    run.approved_batches = sorted(set(run.approved_batches) | {index})
    run.ledger = deepcopy(run.ledger)
    run.ledger.setdefault('_approvals', {})[str(index)] = {
        'approval_hash': approval_hash, 'approved_by': approved_by.strip(), 'approved_at': timezone.now().isoformat()}
    run.save(update_fields=['approved_batches', 'ledger', 'updated_at'])
    for selected in selected_rows:
        business = by_id[selected['business']]
        job = enqueue(business, channel=selected['channel'])
        state = deepcopy(job.state)
        row = state['channels'][selected['channel']]
        row['rollout'] = {'run_id': str(run.pk), 'source_hash': selected['source_hash'], 'action': selected['action']}
        if selected['action'] == 'hold' or selected['action'] == 'detect-only' and row.get('source_language'):
            row['status'] = 'held'
        elif selected['action'] == 'translate' and row['status'] == 'held':
            _restore_reconfirmed_cells(row)
            row['status'] = 'pending' if _pending(row) else 'done'
        elif selected['action'] == 'detect-only' and row['status'] == 'held':
            row['status'] = 'pending'
        # Existing failed jobs are not silently retried by approval.
        state['token'] = ''
        state = record_changes(run.pk, business.pk, states[business.pk], state)
        job.state = state
        job.status = _job_status(state)
        job.save(update_fields=['state', 'status', 'updated_at'])
        states[business.pk] = deepcopy(state)
    return run


def worker_allowed(row, business_id, channel):
    marker = row.get('rollout')
    if not marker:
        return True
    # The one-shot operator opt-in is not needed by the staging timer. The
    # persistent environment marker remains mandatory, including after restore.
    if getattr(settings, 'STAGING_NOINDEX', False) is not True:
        return False
    if marker.get('source_hash') != row.get('hash'):
        return False
    run = TranslationRolloutRun.objects.filter(pk=marker.get('run_id'), status='approved').first()
    if not run or run.manifest.get('environment') != 'staging' or run.manifest.get('scope') not in ('owner', 'directory'):
        return False
    if not any(business_id in run.manifest['batches'][index] for index in run.approved_batches):
        return False
    selected = next((item for item in run.manifest['rows'] if item['business'] == business_id and item['channel'] == channel), None)
    return bool(selected and selected['source_hash'] == row['hash'] and selected['action'] == marker.get('action') and
                (selected['action'] == 'translate' or selected['action'] == 'detect-only' and not row.get('source_language')))


def record_changes(run_id, business_id, before, after):
    """Caller holds business/job locks; commit ledger and attributed cells together."""
    run = TranslationRolloutRun.objects.select_for_update().get(pk=run_id)
    if run.status != 'approved':
        raise ValueError('Rollout approval is no longer active.')
    ledger = deepcopy(run.ledger)
    for channel, row in after.get('channels', {}).items():
        if row.get('rollout', {}).get('run_id') != str(run.pk):
            continue
        prior = before.get('channels', {}).get(channel, {})
        if row.get('source_detection') and row.get('source_detection') != prior.get('source_detection'):
            row['source_detection']['rollout_write'] = {'run': str(run.pk), 'token': uuid.uuid4().hex}
            address = digest([business_id, channel, 'source_detection'])
            entry = ledger.get(address, {'kind': 'detection', 'business': business_id, 'channel': channel,
                'source_hash': row['hash'], 'before': {key: deepcopy(prior.get(key)) for key in ('source_language', 'source_detection')}})
            entry['after'] = {key: deepcopy(row.get(key)) for key in ('source_language', 'source_detection')}
            ledger[address] = entry
        for language, cells in row.get('targets', {}).items():
            for key, cell in cells.items():
                old = prior.get('targets', {}).get(language, {}).get(key)
                if old == cell or cell.get('status') != 'generated':
                    continue
                cell['rollout_write'] = {'run': str(run.pk), 'token': uuid.uuid4().hex}
                address = digest([business_id, channel, language, key])
                entry = ledger.get(address, {'business': business_id, 'channel': channel, 'language': language,
                                              'key': key, 'before': deepcopy(old), 'source_hash': row['hash']})
                entry['after'] = deepcopy(cell)
                ledger[address] = entry
    run.ledger = ledger
    run.save(update_fields=['ledger', 'updated_at'])
    return after


def rollback_run(run_id, *, apply=False):
    """Dry by default. Never restore a whole Business or overwrite later edits."""
    require_staging()
    run = TranslationRolloutRun.objects.get(pk=run_id)
    if run.manifest.get('scope') not in ('owner', 'directory'):
        raise ValueError('Use the scope-specific rollback service for this run.')
    if apply:
        # Cancel before acquiring business locks; an in-flight completion must
        # recheck approval and cannot publish further attributed cells.
        with transaction.atomic():
            run = TranslationRolloutRun.objects.select_for_update().get(pk=run_id)
            if run.status == 'rolled_back':
                return {'run': str(run.pk), 'mode': 'apply', 'restorable': 0, 'conflicts': 0, 'restored': 0}
            run.status = 'rolling_back'
            run.save(update_fields=['status', 'updated_at'])
    report = {'run': str(run.pk), 'mode': 'apply' if apply else 'dry-run', 'restorable': 0, 'conflicts': 0, 'restored': 0}
    for business_id in run.manifest['ids']:
        with transaction.atomic():
            business_query = Business.objects.select_for_update() if apply else Business.objects
            business = business_query.filter(pk=business_id).first()
            if not business:
                continue
            jobs = BusinessTranslation.objects.select_for_update() if apply else BusinessTranslation.objects
            job = jobs.filter(business_id=business_id).first()
            if not job:
                continue
            state = deepcopy(job.state)
            restored_channels = set()
            for entry in run.ledger.values():
                if not isinstance(entry, dict) or entry.get('business') != business_id:
                    continue
                row = state.get('channels', {}).get(entry['channel'], {})
                marker = row.get('rollout', {}).get('run_id')
                # A later approval or ordinary owner retry owns this channel now.
                if marker != str(run.pk) and (marker or row.get('status') == 'pending' or
                        job.status == 'running' and state.get('active_channel') == entry['channel']):
                    report['conflicts'] += 1
                    continue
                snapshot = saved_snapshot(business, entry['channel'])
                if snapshot is None or extract_source(snapshot, row.get('language_override'))['hash'] != entry['source_hash']:
                    report['conflicts'] += 1
                    continue
                if entry.get('kind') == 'detection':
                    current = {key: row.get(key) for key in ('source_language', 'source_detection')}
                    if current != entry['after']:
                        report['conflicts'] += 1
                        continue
                    report['restorable'] += 1
                    if apply:
                        row.update(deepcopy(entry['before']))
                        restored_channels.add(entry['channel'])
                        report['restored'] += 1
                    continue
                cells = row.get('targets', {}).get(entry['language'], {})
                current = cells.get(entry['key'])
                if (row.get('hash') != entry['source_hash'] or current != entry['after'] or
                        (current or {}).get('rollout_write', {}).get('run') != str(run.pk)):
                    report['conflicts'] += 1
                    continue
                report['restorable'] += 1
                if apply:
                    if entry['before'] is None:
                        cells.pop(entry['key'], None)
                    else:
                        cells[entry['key']] = deepcopy(entry['before'])
                    report['restored'] += 1
                    restored_channels.add(entry['channel'])
            if apply:
                held_channels = set()
                for channel, row in state.get('channels', {}).items():
                    if channel in restored_channels or row.get('rollout', {}).get('run_id') == str(run.pk):
                        row['status'] = 'held'
                        row['error'] = 'Rollout rolled back; requires a new reviewed approval.'
                        held_channels.add(channel)
                preserve_lease = job.status == 'running' and state.get('active_channel') not in held_channels
                if not preserve_lease and held_channels:
                    state['token'] = ''
                if state != job.state:
                    job.state = state
                    if preserve_lease:
                        # Do not extend or invalidate an unrelated in-flight lease.
                        job.save(update_fields=['state'])
                    else:
                        job.status = _job_status(state)
                        job.save(update_fields=['state', 'status', 'updated_at'])
    if apply:
        TranslationRolloutRun.objects.filter(pk=run.pk, status='rolling_back').update(status='rolled_back')
    return report
