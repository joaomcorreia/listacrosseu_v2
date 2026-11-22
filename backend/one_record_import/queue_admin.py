"""A staff-managed candidate queue; saving a candidate never creates a listing."""

from urllib.parse import urlencode

from django import forms
from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.db import IntegrityError, transaction
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404, render
from django.urls import path, reverse
from django.utils import timezone
from django.utils.html import format_html

from listings.models import Business, Category, Country
from .models import ImportedSource, ImportQueueItem
from .service import ReviewError, fetch_source, parse_source


class SaveCandidateForm(forms.Form):
    source_id = forms.CharField(max_length=500, label="OpenStreetMap URL or source ID")
    name = forms.CharField(max_length=255)
    city_name = forms.CharField(max_length=120, required=False, label="City or locality")
    address = forms.CharField(max_length=255, required=False)
    country = forms.ModelChoiceField(queryset=Country.objects.exclude(code=""), required=False)
    category = forms.ModelChoiceField(queryset=Category.objects.all(), required=False)


def _review_url(item):
    params = {"source": item.source_id}
    if item.country_id:
        params["country_id"] = item.country_id
    if item.city_name:
        params["city_query"] = item.city_name
    return f'{reverse("admin:one_record_import_one")}?{urlencode(params)}'


def _next_pending_url():
    item = ImportQueueItem.objects.filter(status="pending").order_by("created_at", "id").first()
    return _review_url(item) if item else reverse("admin:one_record_import_importqueueitem_changelist")


@admin.register(ImportQueueItem)
class ImportQueueItemAdmin(admin.ModelAdmin):
    change_list_template = "admin/one_record_import/importqueueitem/change_list.html"
    list_display = ("name", "location", "source", "origin_dataset", "status", "review_note", "country", "category", "review_action", "status_action")
    list_display_links = None
    list_filter = ("status", "origin_dataset", ("country", admin.RelatedOnlyFieldListFilter), ("category", admin.RelatedOnlyFieldListFilter))
    search_fields = ("name", "city_name", "address", "source_id", "origin_dataset")
    ordering = ("created_at", "id")
    list_per_page = 50
    actions = None

    def has_module_permission(self, request):
        return bool(request.user.is_active and request.user.is_staff)

    def has_view_permission(self, request, obj=None):
        return bool(request.user.is_active and request.user.is_staff)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.display(description="Location")
    def location(self, item):
        return ", ".join(part for part in (item.address, item.city_name, item.country.name if item.country else "") if part) or "—"

    @admin.display(description="Source review")
    def review_note(self, item):
        return item.skip_reason if item.status == "held" else "—"

    @admin.display(description="Review")
    def review_action(self, item):
        if item.status == "completed":
            if item.business_id:
                return format_html('<a href="{}">Open listing</a>', reverse("admin:listings_business_change", args=[item.business_id]))
            return "Imported"
        if item.status == "skipped":
            return "Deferred"
        return format_html('<a href="{}">Review source</a>', _review_url(item))

    @admin.display(description="Action")
    def status_action(self, item):
        if item.status == "completed":
            return "—"
        action = "skip" if item.status == "pending" else "return"
        label = "Skip" if action == "skip" else "Return to pending"
        return format_html('<a href="{}">{}</a>', reverse("admin:one_record_import_queue_status", args=[item.pk, action]), label)

    def get_urls(self):
        return [
            path("save-candidate/", self.admin_site.admin_view(self.save_candidate_view), name="one_record_import_queue_save"),
            path("<int:item_id>/<str:action>/", self.admin_site.admin_view(self.status_view), name="one_record_import_queue_status"),
        ] + super().get_urls()

    def save_candidate_view(self, request):
        if not request.user.is_active or not request.user.is_staff:
            raise PermissionDenied
        error = ""
        source_input = (request.GET.get("source") or "").strip()
        initial = {"source_id": source_input}
        if source_input and request.method == "GET":
            try:
                source = fetch_source(source_input)
                initial.update(name=source["name"], city_name=source["city_name"], address=source["address"])
                if source["country_code"]:
                    initial["country"] = Country.objects.filter(code__iexact=source["country_code"]).first()
            except ReviewError as exc:
                error = str(exc)
        form = SaveCandidateForm(request.POST or None, initial=initial)
        if request.method == "POST" and form.is_valid():
            data = form.cleaned_data
            try:
                source_id, source_url, _, _ = parse_source(data["source_id"])
                if Business.objects.filter(source="openstreetmap", external_id=source_id).exists() or ImportedSource.objects.filter(source_id=source_id).exists():
                    raise ReviewError("This source ID already belongs to an imported listing; no candidate was saved.")
                if ImportQueueItem.objects.filter(source_id=source_id).exists():
                    raise ReviewError("This source ID is already in the queue.")
                with transaction.atomic():
                    ImportQueueItem.objects.create(
                        source_id=source_id, source_url=source_url, name=data["name"].strip(),
                        city_name=data["city_name"].strip(), address=data["address"].strip(),
                        country=data["country"], category=data["category"], created_by=request.user,
                    )
            except (ReviewError, IntegrityError) as exc:
                error = str(exc) if isinstance(exc, ReviewError) else "The source was queued concurrently. Reload the queue."
            else:
                self.message_user(request, "Candidate saved for review. No listing was created.", messages.SUCCESS)
                return HttpResponseRedirect(reverse("admin:one_record_import_importqueueitem_changelist"))
        context = {
            **self.admin_site.each_context(request), "title": "Save source candidate",
            "form": form, "error": error, "source_input": source_input,
            "save_url": reverse("admin:one_record_import_queue_save"),
            "queue_url": reverse("admin:one_record_import_importqueueitem_changelist"),
        }
        response = render(request, "admin/one_record_import/importqueueitem/save.html", context)
        response["Cache-Control"] = "private, no-store"
        return response

    def status_view(self, request, item_id, action):
        if not request.user.is_active or not request.user.is_staff:
            raise PermissionDenied
        if action not in {"skip", "return"}:
            raise PermissionDenied
        item = get_object_or_404(ImportQueueItem, pk=item_id)
        expected = {"pending"} if action == "skip" else {"skipped", "held"}
        if item.status not in expected:
            self.message_user(request, "This candidate's review status changed. Reload the queue.", messages.WARNING)
            return HttpResponseRedirect(reverse("admin:one_record_import_importqueueitem_changelist"))
        if request.method == "POST":
            reason = (request.POST.get("reason") or "").strip()[:500] if action == "skip" else ""
            changed = ImportQueueItem.objects.filter(pk=item.pk, status__in=expected).update(
                status="skipped" if action == "skip" else "pending",
                skip_reason=reason, reviewed_at=timezone.now() if action == "skip" else None,
                updated_at=timezone.now(),
            )
            if changed != 1:
                self.message_user(request, "This candidate changed during review. Reload the queue.", messages.WARNING)
                return HttpResponseRedirect(reverse("admin:one_record_import_importqueueitem_changelist"))
            self.message_user(request, "Candidate skipped; it can be returned to pending." if action == "skip" else "Candidate returned to pending.", messages.SUCCESS)
            return HttpResponseRedirect(_next_pending_url() if action == "skip" else reverse("admin:one_record_import_importqueueitem_changelist"))
        context = {
            **self.admin_site.each_context(request), "title": "Skip candidate" if action == "skip" else "Return candidate to pending",
            "item": item, "action": action,
            "action_url": reverse("admin:one_record_import_queue_status", args=[item.pk, action]),
            "queue_url": reverse("admin:one_record_import_importqueueitem_changelist"),
        }
        response = render(request, "admin/one_record_import/importqueueitem/status.html", context)
        response["Cache-Control"] = "private, no-store"
        return response
