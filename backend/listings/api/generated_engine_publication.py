"""Local-only publication proof. Deliberately independent of public product routes."""
from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import Http404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.models import GeneratedWebsiteDraft
from listings.services.generated_engine_entitlements import website_entitlement
from listings.services.generated_engine_publication import publish, unpublish, valid_slug
from .generated_engine import GeneratedEngineDraftView, response_payload


def publication_enabled():
    return settings.DEBUG and getattr(settings, "GENERATED_ENGINE_PUBLICATION_LOCAL", False)


def require_local(request):
    if not publication_enabled() or request.get_host().split(":")[0] not in {"localhost", "127.0.0.1"}:
        raise Http404


class GeneratedEnginePublicationView(GeneratedEngineDraftView):
    http_method_names = ["get", "post", "patch", "options"]

    def initial(self, request, *args, **kwargs):
        require_local(request)
        return super().initial(request, *args, **kwargs)

    def get(self, request, business_id):
        business = self.business(request, business_id)
        website = GeneratedWebsiteDraft.objects.filter(business=business).first()
        events = list(website.publication_events.order_by('-created_at', '-pk').values('action', 'actor_id', 'created_at', 'revision_id')[:20]) if website else []
        return Response({'publication': response_payload(business)['publication'], 'events': events})

    def post(self, request, business_id):
        try:
            with transaction.atomic():
                business = self.business(request, business_id, lock=True)
                action = request.data.get("action")
                if action == "publish":
                    publish(business, request.user, request.headers.get("If-Match"))
                elif action == "unpublish":
                    unpublish(business, request.user)
                else:
                    raise ValueError("Choose publish or unpublish.")
            return Response(response_payload(business))
        except (ValueError, OSError) as error:
            return Response({"detail": str(error)}, status=400)
        except IntegrityError:
            return Response({"detail": "Publication conflicted with another update. Reload and try again; the previous revision is unchanged."}, status=409)

    def patch(self, request, business_id):
        try:
            with transaction.atomic():
                business = self.business(request, business_id, lock=True)
                website, _ = GeneratedWebsiteDraft.objects.get_or_create(business=business)
                if website.publications.exists():
                    raise ValueError("Site address is fixed after first publication.")
                slug = request.data.get("slug")
                valid_slug(slug)
                if GeneratedWebsiteDraft.objects.filter(site_slug=slug).exclude(pk=website.pk).exists():
                    raise ValueError("That site address is already taken. Choose another.")
                website.site_slug = slug
                website.save(update_fields=["site_slug"])
            return Response(response_payload(business))
        except (ValueError, IntegrityError) as error:
            return Response({"detail": str(error) if isinstance(error, ValueError) else "That site address was just taken. Choose another."}, status=400)


@method_decorator(never_cache, name="dispatch")
class GeneratedEnginePublishedView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, slug):
        require_local(request)
        website = GeneratedWebsiteDraft.objects.select_related("current_publication").filter(site_slug=slug, publication_status="published").first()
        if not website or not website.current_publication_id or not website_entitlement(website)["can_serve"]:
            raise Http404
        revision = website.current_publication
        if revision.website_id != website.pk:
            raise Http404
        response = Response({"document": revision.document, "revision": revision.pk, "published_at": revision.created_at})
        response["X-Robots-Tag"] = "noindex, nofollow"
        return response
