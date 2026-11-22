import logging
import time
import uuid

from django.conf import settings
from django.core.cache import cache
from rest_framework.response import Response

from listings.services.ai_suggestions import generate_field_suggestion, suggestions_are_available
from listings.services.generated_engine_ai import suggestion_context
from .generated_engine import GeneratedEngineDraftView

logger = logging.getLogger(__name__)


class GeneratedEngineSuggestionView(GeneratedEngineDraftView):
    """Non-persistent proposals; no legacy draft reader, save, billing or publish."""
    http_method_names = ["post", "options"]

    def context(self, business, request):
        return suggestion_context(business, request.data)

    def generate(self, context):
        return generate_field_suggestion(context)

    def result(self, business, request, context, field, suggestion, request_id):
        return Response({'suggestion': suggestion, 'language': context['language'], 'field': field, 'target': request.data['target'], 'source': 'existing-ai-provider', 'request_id': request_id})

    def post(self, request, business_id):
        business = self.business(request, business_id)
        if int(request.META.get("CONTENT_LENGTH") or 0) > 131072 or len(request.body) > 131072:
            return Response({"detail": "Suggestion input must be 128 KiB or smaller."}, status=413)
        try:
            context, field = self.context(business, request)
        except (ValueError, TypeError, KeyError, AttributeError):
            if isinstance(self, GeneratedEngineTranslationView):
                return Response({"detail": "Save or reload your draft first, then choose an enabled target language different from the source."}, status=400)
            return Response({"detail": "Invalid suggestion context. Choose an enabled language and eligible field; keep the field below 4,000 characters and writing context below 24,000 characters."}, status=400)
        if not suggestions_are_available():
            return Response({"detail": "AI suggestions are not configured or are disabled on this server. Your edits are unchanged."}, status=503)
        request_id = uuid.uuid4().hex
        locks = []
        started = time.monotonic()
        result_status = 429
        try:
            # Existing cache.add pattern, extended to both owner and business.
            # A shared atomic cache is required for a multi-process deployment.
            for scope in (f"user:{request.user.pk}", f"business:{business.pk}"):
                key = f"website-ai:active:{scope}"
                if not cache.add(key, request_id, timeout=90):
                    return Response({"detail": "A suggestion is already generating. Wait for it to finish before retrying."}, status=429, headers={"Retry-After": "5"})
                locks.append(key)
            window = int(time.time()) // 600
            limits = [(f"user:{request.user.pk}", getattr(settings, "GENERATED_AI_USER_LIMIT", 20)), (f"business:{business.pk}", getattr(settings, "GENERATED_AI_BUSINESS_LIMIT", 12))]
            for scope, limit in limits:
                key = f"website-ai:rate:{scope}:{window}"
                cache.add(key, 0, timeout=660)
                if cache.get(key, 0) >= limit:
                    return Response({"detail": "Suggestion limit reached. Try again in a few minutes; your edits are unchanged."}, status=429, headers={"Retry-After": str(600 - int(time.time()) % 600)})
            for scope, _ in limits:
                cache.incr(f"website-ai:rate:{scope}:{window}")
            try:
                suggestion = self.generate(context)
            except Exception as error:
                # Never expose provider responses, credentials, prompts or copy.
                result_status = 503
                logger.warning("website_ai_failure request=%s error_type=%s", request_id, type(error).__name__)
                return Response({"detail": "The AI provider could not generate a suggestion. Your edits are unchanged. Please retry.", "request_id": request_id}, status=503)
            result_status = 200
            response = self.result(business, request, context, field, suggestion, request_id)
            result_status = response.status_code
            return response
        finally:
            for key in locks:
                if cache.get(key) == request_id:
                    cache.delete(key)
            logger.info("website_ai_request request=%s user=%s business=%s language=%s field=%s status=%s duration_ms=%d", request_id, request.user.pk, business.pk, context["language"], field, result_status, (time.monotonic() - started) * 1000)


class GeneratedEngineTranslationView(GeneratedEngineSuggestionView):
    """Reuse ownership/staging gates and rate limits; commit after provider work."""
    def context(self, business, request):
        from listings.models import GeneratedWebsiteDraft
        from listings.services.generated_engine_translation import translation_context
        if not GeneratedWebsiteDraft.objects.filter(business=business).exclude(document={}).exists():
            raise ValueError('Save the draft before translating.')
        context, self.remaining = translation_context(business, request.data, request.headers.get('If-Match'))
        return context, 'translation'

    def generate(self, context):
        from listings.services.ai_suggestions import generate_website_translation
        return generate_website_translation(context) if context['fields'] else {}

    def result(self, business, request, context, field, suggestion, request_id):
        from django.db import transaction
        from listings.models import GeneratedWebsiteDraft
        from listings.services.generated_engine_business import resolved_document, document_revision
        from listings.services.generated_engine_translation import apply_translation
        from .generated_engine import response_payload
        # No long-lived database transaction during external provider I/O.
        with transaction.atomic():
            business = self.business(request, business.pk, lock=True)
            document = resolved_document(business)
            if request.headers.get('If-Match') != document_revision(document):
                return Response({'detail': 'The draft changed during translation. Reload; existing edits are unchanged.'}, status=409)
            if suggestion:
                record = GeneratedWebsiteDraft.objects.get(business=business)
                record.document = apply_translation(business, document, context['language'], suggestion)
                record.revision += 1
                record.save(update_fields=['document', 'revision', 'updated_at'])
            return Response({**response_payload(business), 'remaining': self.remaining, 'translated': len(suggestion), 'language': context['language']})
