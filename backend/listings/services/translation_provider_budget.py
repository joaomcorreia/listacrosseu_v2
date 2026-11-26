"""Fail-closed, durable provider reservations for explicitly attributed rollouts.

The hard cap accounts for worst-case reserved cost, not estimates or reported
actual cost. Reservations are never refunded, even on failure, cancellation,
missing usage, process death or a cheaper successful response. No network IO.
Pricing verified 2026-09-30:
https://developers.openai.com/api/docs/models/gpt-4o-mini
Tax and provider billing adjustments are outside this pre-tax token-cost cap.
"""
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation, ROUND_UP
import re
from uuid import UUID
from datetime import date

from django.db import DatabaseError, connection, transaction
from django.db.models import F
from django.utils import timezone


API_URL = 'https://api.openai.com/v1/chat/completions'
MODELS = frozenset({'gpt-4o-mini', 'gpt-4o-mini-2024-07-18'})
PRICING = {
    'version': 'openai-gpt4omini-standard-2026-09-30',
    'input_usd_per_million': '0.15',
    'cached_input_usd_per_million': '0.075',
    'output_usd_per_million': '0.60',
    'input_token_bound': 128000,
    'max_output_tokens': 16384,
    'input_bound_method': 'entire_model_context',
}
_run_id = ContextVar('translation_provider_budget_run', default=None)
_platform_environment = ContextVar('translation_platform_budget_environment', default=None)
_UNIT = Decimal('0.0000000001')


@dataclass(frozen=True)
class ProviderRequestReservation:
    rollout: object = None
    platform: object = None

    @property
    def pk(self):
        return self.platform.pk if self.platform else self.rollout.pk

    @property
    def status(self):
        return self.platform.status if self.platform else self.rollout.status


def rollout_budget_active():
    return _run_id.get() is not None


@contextmanager
def platform_budget(environment=None):
    """Apply the hard monthly cap to ordinary translation provider requests."""
    from django.conf import settings
    selected = environment or ('staging' if settings.STAGING_NOINDEX is True else 'production')
    if selected not in ('staging', 'production'):
        raise BudgetError('Translation environment has no approved platform budget.')
    token = _platform_environment.set(selected)
    try:
        yield
    finally:
        _platform_environment.reset(token)


class BudgetError(RuntimeError):
    """Stop the run; never retry/fall back to an unattributed provider request."""


def _money(value):
    try:
        if isinstance(value, (float, bool)):
            raise ValueError
        amount = Decimal(value)
        if not amount.is_finite() or amount <= 0 or amount >= Decimal('100000000'):
            raise ValueError
        if amount != amount.quantize(_UNIT):
            raise ValueError
        return amount
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise BudgetError('Budget USD must be a positive exact decimal with at most 10 decimal places.') from exc


def budget_config(*, max_requests, max_cost_usd, provider='openai', model='gpt-4o-mini', api_url=API_URL):
    if provider != 'openai' or api_url != API_URL or model not in MODELS:
        raise BudgetError('Provider, endpoint or model has no approved pricing.')
    if type(max_requests) is not int or not 1 <= max_requests <= 2147483647:
        raise BudgetError('A positive integer request cap is required.')
    return {'provider': provider, 'model': model, 'api_url': api_url,
            'max_requests': max_requests, 'max_cost_usd': format(_money(max_cost_usd), '.10f'),
            'pricing': dict(PRICING)}


def build_budget_config(max_requests, max_cost_usd):
    """Bind the existing configured provider; never return or store credentials."""
    from .ai_suggestions import _get_api_config
    _, url, model = _get_api_config()
    return budget_config(max_requests=max_requests, max_cost_usd=max_cost_usd, model=model, api_url=url)


def _validate_config(config):
    if not isinstance(config, dict):
        raise BudgetError('Missing approved provider budget.')
    try:
        canonical = budget_config(**{key: config[key] for key in
                                    ('max_requests', 'max_cost_usd', 'provider', 'model', 'api_url')})
    except (KeyError, TypeError) as exc:
        raise BudgetError('Incomplete provider budget configuration.') from exc
    if config != canonical:
        raise BudgetError('Budget or pricing changed; approve a new manifest.')
    return canonical


def initialize_run_budget(run, config):
    """Called inside rollout approval. Idempotent; never resets spent counters."""
    from listings.models import TranslationProviderBudget, TranslationRolloutRun
    canonical = _validate_config(config)
    with transaction.atomic():
        stored = TranslationRolloutRun.objects.select_for_update().get(pk=run.pk)
        if stored.status != 'approved' or stored.manifest.get('budget') != canonical:
            raise BudgetError('Budget must exactly match an approved run manifest.')
        budget, _ = TranslationProviderBudget.objects.get_or_create(run=stored, defaults={
            'config': canonical, 'max_requests': canonical['max_requests'],
            'max_cost_usd': Decimal(canonical['max_cost_usd']),
            'max_cost_units': int(Decimal(canonical['max_cost_usd']) / _UNIT),
        })
        if (budget.config != canonical or budget.max_requests != canonical['max_requests']
                or budget.max_cost_usd != Decimal(canonical['max_cost_usd'])
                or budget.max_cost_units != int(Decimal(canonical['max_cost_usd']) / _UNIT)):
            raise BudgetError('Existing budget cannot be changed or reset.')
        return budget


@contextmanager
def rollout_budget(run_id):
    """Explicit execution context inherited by detection, proofread and retries."""
    try:
        run_id = str(UUID(str(run_id)))
    except (ValueError, TypeError, AttributeError) as exc:
        raise BudgetError('A valid rollout run ID is required.') from exc
    if _run_id.get() not in (None, run_id):
        raise BudgetError('Invalid or conflicting rollout budget context.')
    token = _run_id.set(run_id)
    try:
        yield
    finally:
        _run_id.reset(token)


def _output_bound(payload):
    allowed = {'model', 'messages', 'temperature', 'top_p', 'max_tokens', 'max_completion_tokens',
               'response_format', 'n', 'stream', 'service_tier'}
    if not isinstance(payload, dict) or set(payload) - allowed:
        raise BudgetError('Only priced text-only chat requests are allowed in a rollout.')
    if (type(payload.get('n', 1)) is not int or payload.get('n', 1) != 1
            or payload.get('stream', False) is not False or payload.get('service_tier', 'default') != 'default'):
        raise BudgetError('Only one non-streaming standard-tier completion is priced.')
    messages = payload.get('messages')
    if not isinstance(messages, list) or not messages:
        raise BudgetError('Text messages are required.')
    for message in messages:
        if (not isinstance(message, dict) or set(message) != {'role', 'content'}
                or message['role'] not in ('system', 'developer', 'user', 'assistant')
                or not isinstance(message['content'], str)):
            raise BudgetError('Tools, images, audio and non-text messages are not priced.')
    response_format = payload.get('response_format')
    if response_format is not None and (not isinstance(response_format, dict)
            or response_format.get('type') not in ('text', 'json_object', 'json_schema')):
        raise BudgetError('Unrecognized response format has no approved pricing.')
    caps = [payload[key] for key in ('max_tokens', 'max_completion_tokens') if key in payload]
    if len(caps) != 1 or type(caps[0]) is not int or not 1 <= caps[0] <= PRICING['max_output_tokens']:
        raise BudgetError('Set exactly one explicit supported output-token maximum.')
    return caps[0]


def reserve_request(api_url, payload):
    """Durably reserve applicable hard budgets before provider IO."""
    run_id = _run_id.get()
    environment = _platform_environment.get()
    if run_id is None and environment is None:
        return None
    if connection.in_atomic_block or not connection.get_autocommit():
        raise BudgetError('Provider calls require autocommit: reservation must survive caller rollback.')
    from listings.models import TranslationProviderBudget, TranslationProviderRequest
    output = _output_bound(payload)
    cost = ((Decimal(PRICING['input_token_bound']) * Decimal(PRICING['input_usd_per_million'])
             + Decimal(output) * Decimal(PRICING['output_usd_per_million'])) / Decimal(1000000)).quantize(_UNIT, rounding=ROUND_UP)
    units = int(cost / _UNIT)
    rollout_request = None
    platform_request = None
    if environment is not None:
        platform_request = _reserve_platform_request(environment, api_url, payload, output, cost)
    if run_id is None:
        return ProviderRequestReservation(platform=platform_request)
    try:
        with transaction.atomic(durable=True):
            budget = TranslationProviderBudget.objects.select_related('run').get(run_id=run_id)
            config = _validate_config(budget.config)
            if (budget.run.status != 'approved' or budget.run.manifest.get('budget') != config
                    or budget.max_requests != config['max_requests']
                    or budget.max_cost_usd != Decimal(config['max_cost_usd'])
                    or budget.max_cost_units != int(Decimal(config['max_cost_usd']) / _UNIT)
                    or api_url != config['api_url'] or payload.get('model') != config['model']):
                raise BudgetError('Provider request does not match the approved run budget.')
            # Conditional UPDATE is authoritative under concurrency (including
            # SQLite, where SELECT FOR UPDATE alone does not acquire a row lock).
            changed = TranslationProviderBudget.objects.filter(
                run_id=run_id, run__status='approved', config=config,
                max_requests=config['max_requests'], max_cost_usd=config['max_cost_usd'],
                reserved_requests__lt=F('max_requests'),
                reserved_cost_units__lte=F('max_cost_units') - units,
            ).update(reserved_requests=F('reserved_requests') + 1,
                     reserved_cost_units=F('reserved_cost_units') + units,
                     reserved_cost_usd=F('reserved_cost_usd') + cost)
            if changed != 1:
                raise BudgetError('Provider request or reserved USD cap exhausted; no request sent.')
            reservation = TranslationProviderRequest.objects.create(
                run_id=run_id, provider=config['provider'], api_url=api_url, model=payload['model'],
                pricing=config['pricing'], input_tokens_reserved=PRICING['input_token_bound'],
                output_tokens_reserved=output, reserved_cost_usd=cost,
            )
        rollout_request = reservation
        return ProviderRequestReservation(rollout=rollout_request, platform=platform_request)
    except TranslationProviderBudget.DoesNotExist as exc:
        raise BudgetError('No initialized budget for this run; no request sent.') from exc
    except DatabaseError as exc:
        raise BudgetError('Budget reservation could not be committed; no request sent.') from exc


def _platform_config(environment):
    from django.conf import settings
    configured = getattr(settings, 'TRANSLATION_PLATFORM_BUDGETS', None)
    value = configured.get(environment) if isinstance(configured, dict) else None
    if not isinstance(value, dict):
        raise BudgetError('Platform translation budget is missing; no request sent.')
    try:
        max_requests = value['max_requests']
        max_cost = _money(value['max_cost_usd'])
    except (KeyError, TypeError) as exc:
        raise BudgetError('Platform translation budget is incomplete; no request sent.') from exc
    if type(max_requests) is not int or max_requests < 1:
        raise BudgetError('Platform request ceiling is invalid; no request sent.')
    return {'environment': environment, 'max_requests': max_requests,
            'max_cost_usd': format(max_cost, '.10f'), 'pricing': dict(PRICING),
            'provider': 'openai', 'model': settings.TRANSLATION_PLATFORM_MODEL, 'api_url': API_URL}


def _apply_platform_budget_increase(budget, config, max_units):
    """Apply settings-authorized increases only; never clear use or an emergency block."""
    if (budget.config == config and budget.max_requests == config['max_requests']
            and budget.max_cost_units == max_units):
        return budget
    previous = budget.config if isinstance(budget.config, dict) else {}
    comparable = lambda value: {key: item for key, item in value.items()
                                if key not in ('max_requests', 'max_cost_usd')}
    if (comparable(previous) != comparable(config)
            or config['max_requests'] < budget.max_requests
            or max_units < budget.max_cost_units
            or config['max_requests'] < budget.used_requests
            or max_units < budget.reserved_cost_units + budget.settled_cost_units):
        raise BudgetError('Platform budget configuration changed incompatibly; no request sent.')
    budget.config = config
    budget.max_requests = config['max_requests']
    budget.max_cost_units = max_units
    budget.save(update_fields=('config', 'max_requests', 'max_cost_units', 'updated_at'))
    return budget


def _reserve_platform_request(environment, api_url, payload, output, cost):
    from listings.models import TranslationPlatformBudget, TranslationPlatformRequest
    config = _platform_config(environment)
    if api_url != config['api_url'] or payload.get('model') not in MODELS or payload.get('model') != config['model']:
        raise BudgetError('Provider configuration has no approved platform pricing; no request sent.')
    max_units = int(Decimal(config['max_cost_usd']) / _UNIT)
    cost_units = int(cost / _UNIT)
    period = timezone.localdate().replace(day=1)
    try:
        with transaction.atomic(durable=True):
            budget, _ = TranslationPlatformBudget.objects.get_or_create(
                environment=environment, period_start=period,
                defaults={'max_requests': config['max_requests'], 'max_cost_units': max_units, 'config': config},
            )
            budget = TranslationPlatformBudget.objects.select_for_update().get(pk=budget.pk)
            budget = _apply_platform_budget_increase(budget, config, max_units)
            if budget.blocked:
                raise BudgetError('Platform budget configuration is unavailable or blocked; no request sent.')
            changed = TranslationPlatformBudget.objects.filter(
                pk=budget.pk, config=config, max_requests=config['max_requests'],
                max_cost_units=max_units, blocked=False,
                used_requests__lt=F('max_requests'),
                reserved_cost_units__lte=F('max_cost_units') - F('settled_cost_units') - cost_units,
            ).update(used_requests=F('used_requests') + 1,
                     reserved_cost_units=F('reserved_cost_units') + cost_units)
            if changed != 1:
                raise BudgetError('Platform translation budget exhausted; no request sent.')
            return TranslationPlatformRequest.objects.create(
                budget=budget, provider=config['provider'], api_url=api_url, model=payload['model'],
                pricing=config['pricing'], input_tokens_reserved=PRICING['input_token_bound'],
                output_tokens_reserved=output, reserved_cost_units=cost_units,
            )
    except DatabaseError as exc:
        raise BudgetError('Platform budget reservation could not be committed; no request sent.') from exc


def record_response(reservation, parsed):
    """Reconcile reliable usage in every applicable budget ledger."""
    if reservation is None or not isinstance(parsed, dict):
        return
    if isinstance(reservation, ProviderRequestReservation):
        if reservation.rollout:
            _record_rollout_response(reservation.rollout, parsed)
        if reservation.platform:
            _record_platform_response(reservation.platform, parsed)
        return
    _record_rollout_response(reservation, parsed)


def _record_rollout_response(reservation, parsed):
    from listings.models import TranslationProviderRequest, TranslationRolloutRun
    usage = parsed.get('usage')
    values = {'status': 'response_received'}
    anomaly = None
    if usage is not None:
        # Usage is numeric provider metadata only, never response text or prompts.
        keys = ('prompt_tokens', 'completion_tokens', 'total_tokens')
        usage_map = usage if isinstance(usage, dict) else {}
        clean = {key: usage_map[key] for key in keys
                 if type(usage_map.get(key)) is int and usage_map[key] >= 0}
        details = usage_map.get('prompt_tokens_details')
        cached = details.get('cached_tokens', 0) if isinstance(details, dict) else 0
        if (len(clean) != len(keys) or (details is not None and not isinstance(details, dict))
                or type(cached) is not int or cached < 0):
            anomaly = 'Malformed provider usage.'
        if not anomaly and (cached > clean['prompt_tokens']
                            or clean['total_tokens'] != clean['prompt_tokens'] + clean['completion_tokens']):
            anomaly = 'Inconsistent provider usage totals.'
        for detail_key, total_key in (('prompt_tokens_details', 'prompt_tokens'),
                                      ('completion_tokens_details', 'completion_tokens')):
            counts = usage_map.get(detail_key)
            if counts is not None and (not isinstance(counts, dict) or any(
                    type(count) is not int or count < 0 or count > clean.get(total_key, 0)
                    for count in counts.values())):
                anomaly = 'Malformed provider token details.'
            if isinstance(counts, dict) and counts.get('audio_tokens', 0):
                anomaly = 'Provider reported unpriced audio usage.'
        if type(cached) is int and cached >= 0:
            clean['cached_tokens'] = cached
        values['actual_usage'] = clean
        if (clean.get('prompt_tokens', 0) > reservation.input_tokens_reserved
                or clean.get('completion_tokens', 0) > reservation.output_tokens_reserved):
            anomaly = 'Provider usage exceeded its approved model bounds.'
        if not anomaly:
            rates = reservation.pricing
            actual = ((clean['prompt_tokens'] - cached) * Decimal(rates['input_usd_per_million'])
                      + cached * Decimal(rates['cached_input_usd_per_million'])
                      + clean['completion_tokens'] * Decimal(rates['output_usd_per_million'])) / Decimal(1000000)
            values['actual_cost_usd'] = actual.quantize(_UNIT, rounding=ROUND_UP)
    if parsed.get('service_tier', 'default') not in ('default', None):
        anomaly = 'Provider responded with an unpriced service tier.'
    if parsed.get('model') is not None and parsed['model'] not in MODELS:
        anomaly = 'Provider responded with an unpriced model.'
    TranslationProviderRequest.objects.filter(pk=reservation.pk).update(**values)
    if anomaly:
        TranslationRolloutRun.objects.filter(pk=reservation.run_id, status='approved').update(status='failed')
        raise BudgetError(anomaly + ' Run halted; reservation retained.')


def _provider_usage(parsed, reservation):
    usage = parsed.get('usage')
    if not isinstance(usage, dict):
        return None
    keys = ('prompt_tokens', 'completion_tokens', 'total_tokens')
    clean = {key: usage[key] for key in keys if type(usage.get(key)) is int and usage[key] >= 0}
    details = usage.get('prompt_tokens_details')
    cached = details.get('cached_tokens', 0) if isinstance(details, dict) else 0
    invalid = (len(clean) != len(keys) or details is not None and not isinstance(details, dict)
               or type(cached) is not int or cached < 0)
    if not invalid and (cached > clean['prompt_tokens'] or clean['total_tokens'] != clean['prompt_tokens'] + clean['completion_tokens']):
        invalid = True
    for detail_key, total_key in (('prompt_tokens_details', 'prompt_tokens'), ('completion_tokens_details', 'completion_tokens')):
        counts = usage.get(detail_key)
        if counts is not None and (not isinstance(counts, dict) or any(
                type(count) is not int or count < 0 or count > clean.get(total_key, 0) for count in counts.values())):
            invalid = True
        if isinstance(counts, dict) and counts.get('audio_tokens', 0):
            invalid = True
    if type(cached) is int and cached >= 0:
        clean['cached_tokens'] = cached
    if (invalid or clean.get('prompt_tokens', 0) > reservation.input_tokens_reserved
            or clean.get('completion_tokens', 0) > reservation.output_tokens_reserved
            or parsed.get('service_tier', 'default') not in ('default', None)
            or parsed.get('model') is not None and parsed['model'] not in MODELS):
        return False
    rates = reservation.pricing
    actual = ((clean['prompt_tokens'] - cached) * Decimal(rates['input_usd_per_million'])
              + cached * Decimal(rates['cached_input_usd_per_million'])
              + clean['completion_tokens'] * Decimal(rates['output_usd_per_million'])) / Decimal(1000000)
    return clean, int(actual.quantize(_UNIT, rounding=ROUND_UP) / _UNIT)


def _record_platform_response(reservation, parsed):
    from listings.models import TranslationPlatformBudget, TranslationPlatformRequest
    result = _provider_usage(parsed, reservation)
    if result is False:
        TranslationPlatformBudget.objects.filter(pk=reservation.budget_id).update(blocked=True)
        TranslationPlatformRequest.objects.filter(pk=reservation.pk).update(status='uncertain', error_code='UnpricedProviderUsage')
        raise BudgetError('Provider usage could not be priced; platform period blocked and reservation retained.')
    values = {'status': 'response_received'}
    if result:
        usage, actual_units = result
        if actual_units > reservation.reserved_cost_units:
            TranslationPlatformBudget.objects.filter(pk=reservation.budget_id).update(blocked=True)
            TranslationPlatformRequest.objects.filter(pk=reservation.pk).update(status='uncertain', actual_usage=usage, error_code='UsageExceededReservation')
            raise BudgetError('Provider usage exceeded its reservation; platform period blocked.')
        values.update(actual_usage=usage, actual_cost_units=actual_units)
        with transaction.atomic():
            budget = TranslationPlatformBudget.objects.select_for_update().get(pk=reservation.budget_id)
            request = TranslationPlatformRequest.objects.select_for_update().get(pk=reservation.pk)
            if request.actual_cost_units is None:
                TranslationPlatformBudget.objects.filter(pk=budget.pk).update(
                    reserved_cost_units=F('reserved_cost_units') - request.reserved_cost_units,
                    settled_cost_units=F('settled_cost_units') + actual_units,
                )
            TranslationPlatformRequest.objects.filter(pk=reservation.pk, actual_cost_units__isnull=True).update(**values)
    else:
        TranslationPlatformRequest.objects.filter(pk=reservation.pk).update(**values)


def record_request_id(reservation, request_id):
    if not reservation or not request_id:
        return
    value = str(request_id)[:255]
    if isinstance(reservation, ProviderRequestReservation):
        if reservation.rollout:
            from listings.models import TranslationProviderRequest
            TranslationProviderRequest.objects.filter(pk=reservation.rollout.pk).update(provider_request_id=value)
        if reservation.platform:
            from listings.models import TranslationPlatformRequest
            TranslationPlatformRequest.objects.filter(pk=reservation.platform.pk).update(provider_request_id=value)
    else:
        from listings.models import TranslationProviderRequest
        TranslationProviderRequest.objects.filter(pk=reservation.pk).update(provider_request_id=value)


def finish_request(reservation, *, error=None, request_id=''):
    if reservation is None:
        return
    if isinstance(reservation, ProviderRequestReservation):
        if reservation.rollout:
            _finish_rollout_request(reservation.rollout, error=error, request_id=request_id)
        if reservation.platform:
            _finish_platform_request(reservation.platform, error=error, request_id=request_id)
        return
    _finish_rollout_request(reservation, error=error, request_id=request_id)


def _finish_rollout_request(reservation, *, error=None, request_id=''):
    from listings.models import TranslationProviderRequest
    values = {'status': 'uncertain' if error else 'completed', 'completed_at': timezone.now()}
    if error:
        code = getattr(error, 'diagnostic_code', type(error).__name__)
        values['error_code'] = re.sub(r'[^A-Za-z0-9_.-]', '', str(code))[:80]
    if request_id:
        values['provider_request_id'] = str(request_id)[:255]
    TranslationProviderRequest.objects.filter(pk=reservation.pk).update(**values)


def _finish_platform_request(reservation, *, error=None, request_id=''):
    from listings.models import TranslationPlatformRequest
    row = TranslationPlatformRequest.objects.filter(pk=reservation.pk).only('actual_cost_units').first()
    reconciled = row is not None and row.actual_cost_units is not None
    values = {'status': 'uncertain' if error or not reconciled else 'completed', 'completed_at': timezone.now()}
    if error:
        code = getattr(error, 'diagnostic_code', type(error).__name__)
        values['error_code'] = re.sub(r'[^A-Za-z0-9_.-]', '', str(code))[:80]
    elif not reconciled:
        values['error_code'] = 'UsageUnavailable'
    if request_id:
        values['provider_request_id'] = str(request_id)[:255]
    TranslationPlatformRequest.objects.filter(pk=reservation.pk).update(**values)


def platform_budget_status(environment=None, *, allow_increase=False):
    """Report monthly usage; optionally apply a settings-authorized cap increase."""
    from django.conf import settings
    from listings.models import TranslationPlatformBudget
    selected = environment or ('staging' if settings.STAGING_NOINDEX is True else 'production')
    config = _platform_config(selected)
    period = timezone.localdate().replace(day=1)
    budget = TranslationPlatformBudget.objects.filter(environment=selected, period_start=period).first()
    max_units = int(Decimal(config['max_cost_usd']) / _UNIT)
    if not budget:
        return {'environment': selected, 'period_start': period.isoformat(),
                'configured': True, 'max_requests': config['max_requests'], 'used_requests': 0,
                'remaining_requests': config['max_requests'], 'max_cost_usd': config['max_cost_usd'],
                'reserved_cost_usd': '0.0000000000', 'settled_cost_usd': '0.0000000000',
                'remaining_cost_usd': format(max_units * _UNIT, '.10f'), 'blocked': False,
                'uncertain_requests': 0}
    if (budget.config != config or budget.max_requests != config['max_requests']
            or budget.max_cost_units != max_units):
        if not allow_increase:
            raise BudgetError('Platform budget configuration changed during this period; operator review required.')
        with transaction.atomic():
            budget = TranslationPlatformBudget.objects.select_for_update().get(pk=budget.pk)
            budget = _apply_platform_budget_increase(budget, config, max_units)
    held = max(0, budget.reserved_cost_units)
    settled = max(0, budget.settled_cost_units)
    return {'environment': selected, 'period_start': period.isoformat(), 'configured': True,
            'max_requests': budget.max_requests, 'used_requests': budget.used_requests,
            'remaining_requests': max(0, budget.max_requests - budget.used_requests),
            'max_cost_usd': format(budget.max_cost_units * _UNIT, '.10f'),
            'reserved_cost_usd': format(held * _UNIT, '.10f'),
            'settled_cost_usd': format(settled * _UNIT, '.10f'),
            'remaining_cost_usd': format(max(0, budget.max_cost_units - held - settled) * _UNIT, '.10f'),
            'blocked': budget.blocked,
            'uncertain_requests': budget.requests.exclude(status='completed').count()}


def budget_status(run_id):
    """Read-only hard-limit report. Reported actual cost is not spend capacity."""
    from django.db.models import Sum
    from listings.models import TranslationProviderBudget, TranslationProviderRequest
    budget = TranslationProviderBudget.objects.get(run_id=run_id)
    rows = TranslationProviderRequest.objects.filter(run_id=run_id)
    reported = rows.exclude(actual_cost_usd=None)
    total = reported.aggregate(total=Sum('actual_cost_usd'))['total']
    remaining = max(0, budget.max_cost_units - budget.reserved_cost_units)
    remaining_requests = max(0, budget.max_requests - budget.reserved_requests)
    rates = budget.config['pricing']
    per_call = ((rates['input_token_bound'] * Decimal(rates['input_usd_per_million'])
                 + 8000 * Decimal(rates['output_usd_per_million'])) / Decimal(1000000)).quantize(_UNIT, rounding=ROUND_UP)
    return {
        'run_id': str(run_id), 'config': budget.config,
        'max_requests': budget.max_requests, 'reserved_requests': budget.reserved_requests,
        'remaining_requests': remaining_requests,
        'reserved_hard_limit_usd': format(budget.max_cost_units * _UNIT, '.10f'),
        'reserved_cost_usd': format(budget.reserved_cost_units * _UNIT, '.10f'),
        'remaining_reserved_budget_usd': format(remaining * _UNIT, '.10f'),
        'reported_actual_cost_usd': format(total, '.10f') if total is not None else None,
        'requests_with_reported_actual_cost': reported.count(),
        'requests_without_reported_actual_cost': rows.filter(actual_cost_usd=None).count(),
        'uncertain_or_incomplete_requests': rows.exclude(status='completed').count(),
        'reserved_usd_per_8000_output_call': format(per_call, '.10f'),
        'remaining_8000_output_calls': min(remaining_requests, remaining // int(per_call / _UNIT)),
        'tax_included': False,
    }
