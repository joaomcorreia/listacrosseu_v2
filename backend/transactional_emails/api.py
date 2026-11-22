import logging
from django.conf import settings
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView
from listings.email_delivery import send_mail
from .defaults import DEFAULTS, sample_context
from .models import EmailTemplate
from .service import render_content, validate_content

logger = logging.getLogger(__name__)


class TestEmailThrottle(UserRateThrottle):
    scope = 'email_template_test'
    rate = '10/hour'


class ContentSerializer(serializers.Serializer):
    subject = serializers.CharField(max_length=255, trim_whitespace=False)
    text_body = serializers.CharField(max_length=20000, trim_whitespace=False)
    enabled = serializers.BooleanField()
    recipient = serializers.EmailField(required=False)

    def validate(self, data):
        unexpected = set(self.initial_data) - set(self.fields)
        if unexpected:
            raise serializers.ValidationError('Only subject, text_body, enabled and test recipient are accepted.')
        try:
            validate_content(self.context['key'], data['subject'], data['text_body'])
        except ValueError as exc:
            raise serializers.ValidationError(str(exc))
        return data


def describe(key, row=None):
    default = DEFAULTS[key]
    return {'key': key, 'display_name': default['name'], 'variables': default['variables'],
            'subject': row.subject if row else default['subject'],
            'text_body': row.text_body if row else default['text_body'],
            'enabled': row.enabled if row else False,
            'updated_at': row.updated_at.isoformat() if row else None}


@method_decorator(never_cache, name='dispatch')
class TemplatesView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        rows = {row.key: row for row in EmailTemplate.objects.filter(key__in=DEFAULTS)}
        return Response([describe(key, rows.get(key)) for key in DEFAULTS])


@method_decorator(never_cache, name='dispatch')
class TemplateActionView(APIView):
    permission_classes = [IsAdminUser]

    def get_throttles(self):
        return [TestEmailThrottle()] if self.kwargs.get('action') == 'test' else []

    def post(self, request, key, action):
        if key not in DEFAULTS or action not in {'save', 'preview', 'reset', 'test'}:
            raise NotFound()
        default = DEFAULTS[key]
        if action == 'reset':
            if request.data:
                return Response({'detail': 'Reset does not accept content.'}, status=400)
            row, _ = EmailTemplate.objects.update_or_create(key=key, defaults={
                'subject': default['subject'], 'text_body': default['text_body'], 'enabled': True})
            return Response(describe(key, row))
        serializer = ContentSerializer(data=request.data, context={'key': key})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if action == 'save':
            row, _ = EmailTemplate.objects.update_or_create(key=key, defaults={k: data[k] for k in ('subject', 'text_body', 'enabled')})
            return Response(describe(key, row))
        selected = data if data['enabled'] else default
        subject, body = render_content(key, selected['subject'], selected['text_body'], sample_context(key))
        if action == 'preview':
            return Response({'subject': subject, 'text_body': body, 'using_default': not data['enabled']})
        if not data.get('recipient'):
            return Response({'detail': 'Enter a test recipient email address.'}, status=400)
        try:
            send_mail('[TEST] ' + subject, 'TEST EMAIL - sample data only. No real tokens or listing actions.\n\n' + body,
                      getattr(settings, default['sender_setting']), [data['recipient']], fail_silently=False)
        except Exception as exc:
            logger.error('Email template test failed key=%s error_type=%s', key, type(exc).__name__)
            return Response({'detail': 'Test email could not be sent. No template changes were saved.'}, status=503)
        return Response({'detail': 'Test email accepted by the configured delivery provider. No template changes were saved.'})
