"""No template execution: only one-pass, allowlisted placeholder substitution."""
import logging
import re
from django.db import DatabaseError, transaction
from .defaults import DEFAULTS
from .models import EmailTemplate

logger = logging.getLogger(__name__)
TOKEN = re.compile(r'{{\s*([a-z_]+)\s*}}')


def validate_content(key, subject, text_body):
    allowed = DEFAULTS[key]['variables']
    if not isinstance(subject, str) or not subject.strip() or len(subject) > 255 or '\r' in subject or '\n' in subject:
        raise ValueError('Subject must be non-empty, single-line and at most 255 characters.')
    if not isinstance(text_body, str) or not text_body.strip() or len(text_body) > 20000:
        raise ValueError('Plain-text body must contain 1-20,000 characters.')
    for text in (subject, text_body):
        if set(TOKEN.findall(text)) - set(allowed):
            raise ValueError('Unsupported variable. Use only the listed variables for this email.')
        residue = TOKEN.sub('', text)
        if '{' in residue or '}' in residue:
            raise ValueError('Only {{variable_name}} placeholders are supported; template code is not allowed.')


def render_content(key, subject, text_body, context):
    validate_content(key, subject, text_body)
    def replace(match):
        value = context[match.group(1)]
        if not isinstance(value, str):
            raise ValueError('Placeholder value must be text.')
        return value
    subject, body = TOKEN.sub(replace, subject), TOKEN.sub(replace, text_body)
    if '\r' in subject or '\n' in subject or len(subject) > 255:
        raise ValueError('Rendered subject is invalid.')
    return subject, body


def email_content(key, context):
    default = DEFAULTS[key]
    try:
        # Savepoint prevents a missing/unavailable template table from breaking
        # the caller's existing registration/token transaction.
        with transaction.atomic():
            template = EmailTemplate.objects.filter(key=key, enabled=True).first()
        if template:
            return render_content(key, template.subject, template.text_body, context)
    except (DatabaseError, ValueError, KeyError, TypeError) as exc:
        logger.warning('Email template fallback key=%s error_type=%s', key, type(exc).__name__)
    return render_content(key, default['subject'], default['text_body'], context)
