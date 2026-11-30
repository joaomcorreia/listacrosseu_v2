from django.db import DatabaseError, transaction
from copy import deepcopy
from django.conf import settings
from django.core.mail import EmailMessage
from django.core.validators import validate_email
from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404
from django.core import signing
from django.utils import timezone
from datetime import timedelta
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .dashboard import _ensure_website_slug, _save_website, _verified_business, _website_attribution_eligible, _website_draft, _website_has_paid_entitlement, _website_response, verified_owned_businesses
from listings.models import Business
from listings.verification_funnel import allow_generated_website_contact


def make_preview_token(business):
    return signing.dumps({"business_id": business.id, "expires": int((timezone.now() + timedelta(minutes=10)).timestamp())})


def preview_business_from_token(token, slug):
    try:
        payload = signing.loads(token, max_age=600)
        if int(payload.get("expires", 0)) < int(timezone.now().timestamp()):
            return None
        business = Business.objects.filter(pk=payload.get("business_id"), tier="claimed").first()
        if not business:
            return None
        draft = (business.premium_sidebar or {}).get("_website")
        return business if isinstance(draft, dict) and draft.get("website_slug") == slug else None
    except (signing.BadSignature, TypeError, ValueError):
        return None


def authorized_preview_business(request, token, slug):
    """A signed preview URL is an identifier, not authorization by itself."""
    business = preview_business_from_token(token, slug)
    user = getattr(request, "user", None)
    if business is None or user is None or not user.is_authenticated:
        return None
    if user.is_staff or user.is_superuser:
        return business
    return verified_owned_businesses(user).filter(pk=business.pk).first()


class DashboardWebsitePublishView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, business_id):
        if not getattr(settings, "GENERATED_WEBSITES_ENABLED", False):
            return Response({"detail": "Generated Websites are coming soon."}, status=404)
        business = _verified_business(request, business_id)
        draft = _website_draft(business)
        if not _website_has_paid_entitlement(draft) and not _website_response(business)["website"]["published"]:
            return Response({"code": "PAYMENT_REQUIRED", "detail": "An active paid Generated Website entitlement is required before publishing."}, status=402)
        draft = _ensure_website_slug(business, draft)
        published_at = timezone.now().isoformat()
        snapshot = deepcopy(draft)
        snapshot.pop("published_snapshot", None)
        snapshot.pop("engine_v2", None)
        snapshot.pop("engine_media", None)
        snapshot["status"] = "published"
        snapshot["published_at"] = published_at
        draft["published_snapshot"] = snapshot
        draft["published_at"] = published_at
        draft["published"] = True
        draft["status"] = "published"
        _save_website(business, draft)
        return Response(_website_response(business))


class DashboardWebsiteUnpublishView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, business_id):
        business = _verified_business(request, business_id)
        draft = _website_draft(business)
        if not isinstance(draft.get("published_snapshot"), dict):
            return Response({"detail": "This Generated Website is not published."}, status=400)
        draft["published"] = False
        draft["status"] = "unpublished"
        _save_website(business, draft)
        return Response(_website_response(business))


class PublicGeneratedWebsiteView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        if not getattr(settings, "GENERATED_WEBSITES_ENABLED", False):
            return Response({"detail": "Generated Websites are coming soon."}, status=404)
        token = request.query_params.get("preview_token", "")
        business = authorized_preview_business(request, token, slug) if token else None
        if not token:
            for candidate in Business.objects.filter(tier="claimed").iterator():
                website = (candidate.premium_sidebar or {}).get("_website")
                website = website if isinstance(website, dict) else {}
                snapshot = website.get("published_snapshot")
                published = website.get("published") is True or ("published" not in website and website.get("status") == "published")
                if isinstance(snapshot, dict) and published and snapshot.get("website_slug") == slug:
                    business = candidate
                    break
        if business is None:
            return Response({"detail": "This Generated Website is not available."}, status=404)
        is_preview = bool(token)
        draft = _website_draft(business)
        snapshot = draft.get("published_snapshot") if isinstance(draft.get("published_snapshot"), dict) else None
        published = draft.get("published") is True or ("published" not in draft and draft.get("status") == "published")
        if not is_preview and (snapshot is None or not published):
            return Response({"detail": "This Generated Website is not published."}, status=404)
        response_draft = deepcopy(draft if is_preview else snapshot)
        response_draft.pop("published_snapshot", None)
        response_draft.pop("billing", None)
        # Source synchronization metadata is dashboard-only. In particular it
        # must not bypass the public contact visibility controls.
        response_draft.pop("source_data", None)
        response_draft.pop("engine_v2", None)
        response_draft.pop("engine_media", None)
        contact = response_draft.get("contact")
        if isinstance(contact, dict):
            contact = deepcopy(contact)
            visibility = contact.get("visibility")
            visibility = visibility if isinstance(visibility, dict) else {}
            if visibility.get("email", False) is False:
                contact["email"] = ""
            response_draft["contact"] = contact
        response_draft = {
            **response_draft,
            "entitlement": {
                "attribution_visibility_unlocked": _website_attribution_eligible(business),
            },
        }
        if isinstance(response_draft.get("contact_form"), dict):
            response_draft["contact_form"] = {"enabled": bool(response_draft["contact_form"].get("enabled", True))}
        response = Response({
            "business_id": business.id,
            "business_slug": business.slug,
            "business_name": business.name,
            "website": response_draft,
        })
        if is_preview:
            response["Cache-Control"] = "private, no-store"
            response["X-Robots-Tag"] = "noindex, nofollow"
        return response


class PublicGeneratedWebsiteContactView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        if not getattr(settings, "GENERATED_WEBSITES_ENABLED", False):
            return Response({"detail": "Generated Websites are coming soon."}, status=404)
        preview_token = request.query_params.get("preview_token", "")
        # A private preview must never trigger outbound customer contact email.
        if preview_token:
            return Response({"detail": "This Generated Website is not available."}, status=404)
        business = None
        for candidate in Business.objects.filter(tier="claimed").iterator():
            website = (candidate.premium_sidebar or {}).get("_website")
            website = website if isinstance(website, dict) else {}
            snapshot = website.get("published_snapshot")
            published = website.get("published") is True or ("published" not in website and website.get("status") == "published")
            if isinstance(snapshot, dict) and published and snapshot.get("website_slug") == slug:
                business = candidate
                break
        if business is None:
            return Response({"detail": "This Generated Website is not available."}, status=404)
        draft = (business.premium_sidebar or {}).get("_website") or {}
        snapshot = draft.get("published_snapshot") if isinstance(draft.get("published_snapshot"), dict) else None
        source = draft if preview_token else (snapshot or {})
        form_config = source.get("contact_form") if isinstance(source.get("contact_form"), dict) else {}
        recipient = str(form_config.get("recipient_email") or "").strip()
        if not form_config.get("enabled", True) or not recipient:
            return Response({"detail": "This Generated Website is not available."}, status=404)
        if str(request.data.get("website_url") or "").strip():
            return Response({"detail": "Unable to send this message."}, status=400)
        try:
            allowed = allow_generated_website_contact(request, recipient)
        except DatabaseError:
            return Response({"detail": "Unable to send your message right now. Please try later."}, status=503)
        if not allowed:
            return Response({"detail": "Unable to send your message right now. Please try later."}, status=429)
        name = str(request.data.get("name") or "").strip()[:120]
        email = str(request.data.get("email") or "").strip()[:254]
        phone = str(request.data.get("phone") or "").strip()[:80]
        subject = str(request.data.get("subject") or "").strip()[:160]
        message = str(request.data.get("message") or "").strip()[:5000]
        if not name or not message or not email:
            return Response({"detail": "Name, email and message are required."}, status=400)
        try:
            validate_email(email)
            validate_email(recipient)
        except ValidationError:
            return Response({"detail": "Enter a valid email address."}, status=400)
        body = "\n".join([
            f"Website: {business.name}", f"Name: {name}", f"Email: {email}",
            f"Phone: {phone or 'Not provided'}", f"Subject: {subject or 'Website contact'}", "", message,
            f"\nOriginating page: /generated/{slug}/contact",
        ])
        try:
            EmailMessage(subject or f"Website contact from {name}", body, settings.DEFAULT_FROM_EMAIL, [recipient], reply_to=[email]).send(fail_silently=False)
        except Exception:
            return Response({"detail": "Unable to send your message right now. Please try later."}, status=503)
        return Response({"detail": "Your message has been sent."})
