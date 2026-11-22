"""Staff-only, native Django admin review screen for one OSM business."""

import logging
from urllib.parse import urlencode

from django import forms
from django.contrib import admin
from django.db import transaction
from django.db.models import Q
from django.shortcuts import render
from django.urls import path, reverse
from django.utils import timezone
from django.utils.text import slugify

from listings.models import Category, City, Country
from .models import ImportedSource, ImportQueueItem
from .service import ReviewError, create_one, fetch_source, possible_matches, source_token, verified_source


logger = logging.getLogger(__name__)


class OneRecordForm(forms.Form):
    token = forms.CharField(widget=forms.HiddenInput)
    name = forms.CharField(max_length=255)
    address = forms.CharField(max_length=255, required=False)
    postal_code = forms.CharField(max_length=40, required=False)
    country = forms.ModelChoiceField(queryset=Country.objects.exclude(code=""))
    city = forms.ModelChoiceField(queryset=City.objects.all())
    category = forms.ModelChoiceField(queryset=Category.objects.filter(
        is_public=True, visibility_mode__in=("normal", "search_only")).exclude(slug="uncategorized"))
    website = forms.URLField(max_length=1000, required=False)
    is_published = forms.BooleanField(
        required=False, initial=False, label="Publish this listing (off by default)",
        widget=forms.CheckboxInput(attrs={"autocomplete": "off"}),
    )
    acknowledge_matches = forms.BooleanField(required=False)
    confirm_creation = forms.BooleanField(required=True)

    def clean(self):
        data = super().clean()
        if data.get("city") and data.get("country") and data["city"].country_id != data["country"].pk:
            self.add_error("city", "City must belong to the selected country.")
        return data


@admin.register(ImportedSource)
class ImportedSourceAdmin(admin.ModelAdmin):
    change_list_template = "admin/one_record_import/importedsource/change_list.html"
    list_display = ("source_id", "business", "imported_by", "imported_at")
    search_fields = ("source_id", "business__name")
    readonly_fields = tuple(field.name for field in ImportedSource._meta.fields)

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

    def get_urls(self):
        return [path("one/", self.admin_site.admin_view(self.one_view), name="one_record_import_one")] + super().get_urls()

    def one_view(self, request):
        if not request.user.is_active or not request.user.is_staff:
            from django.core.exceptions import PermissionDenied
            raise PermissionDenied
        source_input = (request.GET.get("source") or "").strip()
        source = None
        error = ""
        result = None
        form = None
        match_rows = []
        country = None
        city = None
        city_options = []
        city_add_url = ""
        if request.method == "POST":
            form_data = request.POST.copy()
            form = OneRecordForm(form_data)
            try:
                source, reviewed_ids = verified_source(request.POST.get("token", ""))
                source_input = source["source_url"]
                # A browser may restore the blank prompt over the exact match selected
                # in the review HTML. Bind that unambiguous match before validation.
                if not form_data.get("city"):
                    posted_country = Country.objects.filter(pk=form_data.get("country")).first() if str(form_data.get("country") or "").isdigit() else None
                    posted_query = (form_data.get("city_query") or source.get("city_name") or "").strip()[:80]
                    if posted_country and posted_query:
                        exact = list(City.objects.filter(country=posted_country).filter(
                            Q(name__iexact=posted_query) | Q(slug__iexact=slugify(posted_query))
                        ).order_by("id")[:2])
                        if len(exact) == 1:
                            form_data["city"] = str(exact[0].pk)
                            form = OneRecordForm(form_data)
                if form.is_valid():
                    data = form.cleaned_data
                    with transaction.atomic():
                        business = create_one(
                            source, reviewed_ids, staff=request.user,
                            name=data["name"].strip(), address=data["address"].strip(),
                            postal_code=data["postal_code"].strip(), country=data["country"], city=data["city"],
                            category=data["category"], website=data["website"].strip(),
                            publish=data["is_published"], acknowledge_matches=data["acknowledge_matches"],
                        )
                        ImportQueueItem.objects.filter(source_id=business.external_id).exclude(status="completed").update(
                            status="completed", business=business, reviewed_at=timezone.now(), skip_reason="",
                        )
                    result = {"id": business.pk, "name": business.name, "published": business.is_published,
                              "source_id": business.external_id, "source_url": business.source_url,
                              "admin_url": reverse("admin:listings_business_change", args=[business.pk])}
                    source = None
                else:
                    error = "Correct the highlighted fields. Nothing was imported."
            except ReviewError as exc:
                error = str(exc)
            except Exception:
                logger.exception("One-record import failed without committing")
                error = "Import failed safely. No listing was created. Review the source and retry."
        elif source_input:
            try:
                source = fetch_source(source_input)
            except ReviewError as exc:
                error = str(exc)

        if source:
            country_id = form.data.get("country") if request.method == "POST" else request.GET.get("country_id")
            country = Country.objects.filter(pk=country_id).first() if str(country_id or "").isdigit() else None
            if country is None and source.get("country_code"):
                country = Country.objects.filter(code__iexact=source["country_code"]).first()
            city_query = ((form.data.get("city_query") if request.method == "POST" else request.GET.get("city_query")) or source.get("city_name") or "").strip()[:80]
            if country:
                city_queryset = City.objects.filter(country=country)
                if city_query:
                    city_queryset = city_queryset.filter(Q(name__icontains=city_query) | Q(slug__icontains=city_query))
                city_options = list(city_queryset.order_by("name", "id")[:30])
                selected_city = form.data.get("city") if request.method == "POST" else None
                city = City.objects.filter(pk=selected_city, country=country).first() if str(selected_city or "").isdigit() else None
                if city and all(item.pk != city.pk for item in city_options):
                    city_options.append(city)
                if city is None and not selected_city and city_query:
                    exact = list(City.objects.filter(country=country).filter(
                        Q(name__iexact=city_query) | Q(slug__iexact=slugify(city_query))
                    ).order_by("id")[:2])
                    if len(exact) == 1:
                        city = exact[0]
                        if all(item.pk != city.pk for item in city_options):
                            city_options.insert(0, city)
                if not city_options and request.user.has_perm("listings.add_city"):
                    city_add_url = reverse("admin:listings_city_add") + "?" + urlencode({
                        "country": country.pk, "name": city_query, "slug": slugify(city_query),
                    })
            matches = possible_matches(
                source, country=country, city=city,
                name=request.POST.get("name") if request.method == "POST" else None,
                address=request.POST.get("address") if request.method == "POST" else None,
                website=request.POST.get("website") if request.method == "POST" else None,
            )
            match_rows = [{**item, "admin_url": reverse("admin:listings_business_change", args=[item["id"]])} for item in matches]
            if request.method == "POST" and error.startswith("Possible matches changed"):
                retry_data = form_data.copy()
                retry_data["token"] = source_token(source, [item["id"] for item in matches])
                form = OneRecordForm(retry_data)
            if request.method != "POST":
                form = OneRecordForm(initial={
                    "token": source_token(source, [item["id"] for item in matches]),
                    "name": source["name"], "address": source["address"], "postal_code": source["postal_code"],
                    "country": country, "city": city, "website": source["website"], "is_published": False,
                })
        context = {
            **self.admin_site.each_context(request), "title": "Import one business",
            "source_input": source_input, "source": source, "form": form, "error": error,
            "result": result, "matches": match_rows, "countries": Country.objects.exclude(code="").order_by("name"),
            "city_options": city_options, "selected_city_id": city.pk if city else None,
            "city_add_url": city_add_url,
            "selected_country_id": country.pk if country else None,
            "city_query": (form.data.get("city_query") if request.method == "POST" and form else request.GET.get("city_query")) or (source or {}).get("city_name", ""),
            "one_url": reverse("admin:one_record_import_one"),
            "queue_url": reverse("admin:one_record_import_importqueueitem_changelist"),
        }
        next_item = ImportQueueItem.objects.filter(status="pending").order_by("created_at", "id").first()
        if next_item:
            next_params = {"source": next_item.source_id}
            if next_item.country_id:
                next_params["country_id"] = next_item.country_id
            if next_item.city_name:
                next_params["city_query"] = next_item.city_name
            context["next_url"] = f'{context["one_url"]}?{urlencode(next_params)}'
        if source:
            context["queue_item"] = ImportQueueItem.objects.filter(source_id=source["source_id"]).first()
        response = render(request, "admin/one_record_import/one_record.html", context)
        response["Cache-Control"] = "private, no-store"
        return response


from . import queue_admin  # noqa: E402,F401 - registers the separate queue model.
