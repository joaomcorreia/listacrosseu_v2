from copy import deepcopy

from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.dashboard_announcement import (
    ANNOUNCEMENT_TEXT_FIELDS,
    DEFAULT_DASHBOARD_ANNOUNCEMENT,
    SUPPORTED_DASHBOARD_ANNOUNCEMENT_LANGUAGES,
)
from listings.models import CustomerDashboardAnnouncement


def _default_translations():
    return deepcopy(DEFAULT_DASHBOARD_ANNOUNCEMENT)


def _customer_payload(announcement, language):
    if not announcement or not announcement.enabled:
        return {"enabled": False}
    translations = announcement.translations or {}
    copy = translations.get(language) or translations.get("en") or {}
    return {
        "enabled": True,
        "id": announcement.pk,
        "revision": announcement.revision,
        "support_email": announcement.support_email,
        "content": {field: str(copy.get(field) or "") for field in ANNOUNCEMENT_TEXT_FIELDS},
    }


def _operations_payload(announcement):
    return {
        "enabled": announcement.enabled,
        "revision": announcement.revision,
        "support_email": announcement.support_email,
        "translations": announcement.translations or _default_translations(),
    }


class CustomerDashboardAnnouncementView(APIView):
    """Return the active announcement only to an authenticated account dashboard."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        language = str(request.query_params.get("lang") or "en").lower().split("-")[0]
        if language not in SUPPORTED_DASHBOARD_ANNOUNCEMENT_LANGUAGES:
            language = "en"
        announcement = CustomerDashboardAnnouncement.objects.filter(pk=1).first()
        return Response(_customer_payload(announcement, language))


class OperationsDashboardAnnouncementView(APIView):
    """Staff-only controls for publishing and editing the dashboard notice."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        announcement = CustomerDashboardAnnouncement.objects.filter(pk=1).first()
        if not announcement:
            return Response({
                "enabled": False,
                "revision": 0,
                "support_email": "support@listacross.eu",
                "translations": _default_translations(),
            })
        return Response(_operations_payload(announcement))

    def put(self, request):
        enabled = request.data.get("enabled")
        translations = request.data.get("translations")
        support_email = str(request.data.get("support_email") or "").strip()
        if type(enabled) is not bool:
            return Response({"detail": "enabled must be true or false."}, status=400)
        if not isinstance(translations, dict) or set(translations) != set(SUPPORTED_DASHBOARD_ANNOUNCEMENT_LANGUAGES):
            return Response({"detail": "Provide announcement copy for every supported dashboard language."}, status=400)
        try:
            validate_email(support_email)
        except ValidationError:
            return Response({"detail": "Enter a valid support email address."}, status=400)

        cleaned_translations = {}
        for language in SUPPORTED_DASHBOARD_ANNOUNCEMENT_LANGUAGES:
            localized = translations.get(language)
            if not isinstance(localized, dict) or any(not isinstance(localized.get(field), str) for field in ANNOUNCEMENT_TEXT_FIELDS):
                return Response({"detail": f"Complete all announcement text fields for {language}."}, status=400)
            cleaned = {field: localized[field].strip() for field in ANNOUNCEMENT_TEXT_FIELDS}
            if any(not value for value in cleaned.values()):
                return Response({"detail": f"Announcement text fields cannot be blank for {language}."}, status=400)
            if any(len(value) > 1200 for value in cleaned.values()):
                return Response({"detail": f"Announcement text fields are too long for {language}."}, status=400)
            cleaned_translations[language] = cleaned

        with transaction.atomic():
            announcement, _ = CustomerDashboardAnnouncement.objects.select_for_update().get_or_create(
                pk=1,
                defaults={
                    "enabled": False,
                    "revision": 1,
                    "support_email": "support@listacross.eu",
                    "translations": _default_translations(),
                },
            )
            changed = (
                announcement.enabled != enabled
                or announcement.support_email != support_email
                or announcement.translations != cleaned_translations
            )
            announcement.enabled = enabled
            announcement.support_email = support_email
            announcement.translations = cleaned_translations
            announcement.updated_by = request.user
            if changed:
                announcement.revision += 1
            announcement.save()

        return Response(_operations_payload(announcement))
