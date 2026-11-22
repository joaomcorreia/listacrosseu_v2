"""Authenticated, feature-gated draft APIs. No publishing, entitlement or AI side effects."""
import uuid

from django.conf import settings
from django.core.files.storage import default_storage
from django.db import transaction
from django.http import Http404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.media_urls import browser_media_url
from listings.models import Business, GeneratedWebsiteDraft
from listings.services.generated_engine_business import document_revision, persistable_state, resolved_document
from listings.services.website_media import validate_website_image
from .dashboard import _verified_business


def drafts_enabled(request=None):
    """Enable the authenticated draft proof on local development and staging only."""
    if settings.DEBUG and getattr(settings, "GENERATED_ENGINE_DRAFTS_ENABLED", False):
        return True
    host = request.get_host().split(":", 1)[0].lower() if request is not None else ""
    return host == "staging.listacross.eu"


def response_payload(business):
    document = resolved_document(business)
    from .generated_engine_publication import publication_enabled
    from listings.services.generated_engine_publication import publication_payload
    publication = publication_payload(business, document) if publication_enabled() else None
    return {"business_id": business.pk, "document": document, "revision": document_revision(document), "saved": GeneratedWebsiteDraft.objects.filter(business=business).exclude(document={}).exists(), "status": publication["status"] if publication else "draft", "published": bool(publication and publication["available"]), "can_publish": bool(publication and publication["entitlement"]["can_publish"]), "publication": publication}


@method_decorator(never_cache, name="dispatch")
class GeneratedEngineDraftView(APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        if not drafts_enabled(request):
            raise Http404
        return super().initial(request, *args, **kwargs)

    def business(self, request, business_id, lock=False):
        owned = _verified_business(request, business_id)
        return Business.objects.select_for_update().get(pk=owned.pk) if lock else owned

    def get(self, request, business_id):
        response = Response(response_payload(self.business(request, business_id)))
        response["X-Robots-Tag"] = "noindex, nofollow"
        return response

    @transaction.atomic
    def put(self, request, business_id):
        business = self.business(request, business_id, lock=True)
        if request.headers.get("If-Match") != document_revision(resolved_document(business)):
            return Response({"detail": "This draft or business data changed. Reload before saving."}, status=409)
        try:
            state = persistable_state(business, request.data)
        except (ValueError, TypeError, KeyError, AttributeError) as error:
            return Response({"detail": str(error)}, status=400)
        record, _ = GeneratedWebsiteDraft.objects.get_or_create(business=business)
        record.document = state
        record.revision += 1
        record.save(update_fields=["document", "revision", "updated_at"])
        return Response(response_payload(business))


class GeneratedEngineMediaView(GeneratedEngineDraftView):
    parser_classes = [MultiPartParser, FormParser]
    http_method_names = ["post", "options"]

    @transaction.atomic
    def post(self, request, business_id):
        business = self.business(request, business_id, lock=True)
        document = resolved_document(business)
        if request.headers.get("If-Match") != document_revision(document):
            return Response({"detail": "The draft changed. Reload before uploading."}, status=409)
        error = validate_website_image(request.FILES.get("image"))
        if error:
            return Response({"detail": error}, status=400)
        if len(document["shared"]["media"]) >= 40:
            return Response({"detail": "This website has reached its 40-image limit."}, status=400)
        upload = request.FILES["image"]
        asset_id = f"asset-{uuid.uuid4().hex}"
        extension = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}[upload.content_type]
        stored = default_storage.save(f"generated_website_media/{business.pk}/{asset_id}{extension}", upload)
        asset = {"src": browser_media_url(default_storage.url(stored))}
        try:
            record, _ = GeneratedWebsiteDraft.objects.get_or_create(business=business)
            record.media = {**record.media, asset_id: asset}
            record.revision += 1
            record.save(update_fields=["media", "revision", "updated_at"])
        except Exception:
            default_storage.delete(stored)
            raise
        # Register the asset, not an unsaved section selection. Never delete a
        # replaced file here: another saved section may still reference it.
        return Response({"asset_id": asset_id, "asset": asset, "revision": document_revision(resolved_document(business))}, status=201)
