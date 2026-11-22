"""Small, admin-only CSV import/export tools for operational directory data.

This intentionally does not import users, claims, files, or authentication data.
Imports are previewed in the admin session and committed only after confirmation.
"""

import csv
import io
import json
import uuid
import unicodedata
from urllib.parse import urlencode

from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.http import HttpResponse
from django.shortcuts import redirect, render
from django.urls import path, reverse
from django.utils.text import slugify
from django.utils.translation import gettext_lazy as _

from .models import Business, Category, City, Country


def _normalized(value):
    value = unicodedata.normalize("NFKC", str(value or ""))
    return " ".join(value.casefold().split())


def _json_value(value):
    if value in (None, ""):
        return ""
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


def _parse_json(value, default):
    if value in (None, ""):
        return default
    try:
        result = json.loads(value)
    except (TypeError, ValueError):
        raise ValueError("must contain valid JSON")
    return result


class DirectoryImportExportMixin:
    import_fields = ()

    def _admin_url_name(self, suffix):
        return f"{self.model._meta.app_label}_{self.model._meta.model_name}_{suffix}"

    def get_urls(self):
        urls = super().get_urls()
        custom = [
            path(
                "import-export/",
                self.admin_site.admin_view(self.import_export_view),
                name=self._admin_url_name("import_export"),
            ),
            path(
                "export/",
                self.admin_site.admin_view(self.export_view),
                name=self._admin_url_name("export"),
            ),
        ]
        return custom + urls

    def changelist_view(self, request, extra_context=None):
        extra_context = extra_context or {}
        extra_context.update(
            import_export_url=reverse(f"admin:{self._admin_url_name('import_export')}"),
            export_url=reverse(f"admin:{self._admin_url_name('export')}"),
            export_query=urlencode(request.GET),
        )
        return super().changelist_view(request, extra_context=extra_context)

    def export_selected(self, request, queryset):
        return self._csv_response(queryset, filename=f"{self.model._meta.model_name}-selected.csv")

    export_selected.short_description = _("Export selected records as CSV")

    def _csv_response(self, queryset, filename):
        output = io.StringIO(newline="")
        writer = csv.DictWriter(output, fieldnames=self.import_fields, extrasaction="ignore")
        writer.writeheader()
        for obj in queryset:
            writer.writerow(self.export_row(obj))
        response = HttpResponse(output.getvalue(), content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response

    def export_view(self, request):
        queryset = self.get_queryset(request)
        if request.GET.get("scope") == "filtered":
            queryset = self.get_changelist_instance(request).get_queryset(request)
        return self._csv_response(queryset, filename=f"{self.model._meta.model_name}.csv")

    def import_export_view(self, request):
        if request.method == "POST" and not self.has_change_permission(request):
            raise PermissionDenied
        if request.method == "GET" and not self.has_view_permission(request):
            raise PermissionDenied
        context = {
            **self.admin_site.each_context(request),
            "opts": self.model._meta,
            "title": f"Import/export {self.model._meta.verbose_name_plural}",
            "changelist_url": reverse(f"admin:{self.model._meta.app_label}_{self.model._meta.model_name}_changelist"),
            "export_url": reverse(f"admin:{self._admin_url_name('export')}"),
        }
        if request.method == "POST" and request.POST.get("action") == "confirm":
            return self._confirm_import(request, context)
        if request.method == "POST":
            return self._preview_import(request, context)
        return render(request, "admin/listings/import_export.html", context)

    def _preview_import(self, request, context):
        uploaded = request.FILES.get("file")
        if not uploaded:
            messages.error(request, "Choose a CSV file to preview.")
            return render(request, "admin/listings/import_export.html", context)
        try:
            raw = uploaded.read().decode("utf-8-sig")
            rows = list(csv.DictReader(io.StringIO(raw)))
            if not rows:
                raise ValueError("The file contains no data rows.")
            missing = [field for field in self.import_fields if field not in rows[0]]
            if missing:
                raise ValueError(f"Missing required columns: {', '.join(missing)}")
            preview = self.preview_rows(rows)
        except (UnicodeDecodeError, csv.Error, ValueError) as exc:
            messages.error(request, f"Import preview failed: {exc}")
            return render(request, "admin/listings/import_export.html", context)

        token = uuid.uuid4().hex
        request.session[f"admin_import_{token}"] = {"model": self.model._meta.label, "rows": rows}
        request.session.modified = True
        context.update({"preview": preview, "token": token, "file_name": uploaded.name})
        return render(request, "admin/listings/import_export.html", context)

    def _confirm_import(self, request, context):
        token = request.POST.get("token", "")
        payload = request.session.pop(f"admin_import_{token}", None)
        request.session.modified = True
        if not payload or payload.get("model") != self.model._meta.label:
            messages.error(request, "This import preview has expired. Upload the file again.")
            return render(request, "admin/listings/import_export.html", context)
        rows = payload.get("rows", [])
        preview = self.preview_rows(rows)
        if preview["errors"]:
            context["preview"] = preview
            messages.error(request, "The import changed or contains validation errors; no records were modified.")
            return render(request, "admin/listings/import_export.html", context)
        try:
            with transaction.atomic():
                created, updated = self.apply_rows(rows)
        except (ValidationError, ValueError) as exc:
            messages.error(request, f"Import rolled back: {exc}")
            return render(request, "admin/listings/import_export.html", context)
        messages.success(request, f"Import complete: {created} created, {updated} updated.")
        return redirect(context["changelist_url"])


class CategoryImportExportMixin(DirectoryImportExportMixin):
    import_fields = ("id", "name", "slug", "parent_id", "parent_slug", "is_public", "localized_names", "localized_slugs", "recommended_template_family")

    def export_row(self, obj):
        return {
            "id": obj.pk, "name": obj.name, "slug": obj.slug,
            "parent_id": obj.parent_id or "", "parent_slug": obj.parent.slug if obj.parent_id else "",
            "is_public": obj.is_public, "localized_names": _json_value(obj.localized_names),
            "localized_slugs": _json_value(obj.localized_slugs),
            "recommended_template_family": obj.recommended_template_family,
        }

    def preview_rows(self, rows):
        errors, creates, updates, unchanged = [], 0, 0, 0
        seen_names, seen_slugs = set(), set()
        for number, row in enumerate(rows, 2):
            name, slug = row.get("name", "").strip(), row.get("slug", "").strip()
            if not name:
                errors.append(f"Row {number}: name is required.")
                continue
            slug = slug or slugify(name)
            obj = self._resolve_object(row)
            existing_slug = Category.objects.filter(slug=slug).exclude(pk=getattr(obj, "pk", None)).first()
            if existing_slug:
                errors.append(f"Row {number}: slug '{slug}' belongs to another category.")
            normalized_name = _normalized(name)
            duplicate = any(
                _normalized(existing.name) == normalized_name
                for existing in Category.objects.exclude(pk=getattr(obj, "pk", None)).only("name")
            )
            if duplicate or normalized_name in seen_names:
                errors.append(f"Row {number}: normalized category name already exists: '{name}'.")
            if slug in seen_slugs:
                errors.append(f"Row {number}: duplicate slug '{slug}'.")
            seen_names.add(normalized_name); seen_slugs.add(slug)
            if obj:
                updates += 1
                if self.export_row(obj).get("name") == name and self.export_row(obj).get("slug") == slug:
                    unchanged += 1
            else:
                creates += 1
            try:
                self._resolve_parent(row)
                _parse_json(row.get("localized_names"), {})
                _parse_json(row.get("localized_slugs"), {})
            except ValueError as exc:
                errors.append(f"Row {number}: {exc}.")
            except Category.DoesNotExist:
                errors.append(f"Row {number}: parent category could not be resolved.")
        return {"creates": creates, "updates": updates, "unchanged": unchanged, "errors": errors}

    def _resolve_object(self, row):
        if row.get("id", "").strip().isdigit():
            obj = Category.objects.filter(pk=int(row["id"])).first()
            if obj:
                return obj
        slug = row.get("slug", "").strip()
        return Category.objects.filter(slug=slug).first() if slug else None

    def _resolve_parent(self, row):
        parent_id = row.get("parent_id", "").strip()
        if parent_id:
            parent = Category.objects.get(pk=int(parent_id))
        elif row.get("parent_slug", "").strip():
            parent = Category.objects.get(slug=row["parent_slug"].strip())
        else:
            parent = None
        if parent and row.get("id", "").strip().isdigit() and parent.pk == int(row["id"]):
            raise ValueError("a category cannot be its own parent")
        return parent

    def apply_rows(self, rows):
        created = updated = 0
        for row in rows:
            obj = self._resolve_object(row)
            if obj is None:
                obj = Category()
                created += 1
            else:
                updated += 1
            obj.name = row["name"].strip()
            obj.slug = row.get("slug", "").strip() or slugify(obj.name)
            obj.parent = self._resolve_parent(row)
            obj.is_public = str(row.get("is_public", "true")).strip().lower() in {"1", "true", "yes", "y"}
            obj.localized_names = _parse_json(row.get("localized_names"), {})
            obj.localized_slugs = _parse_json(row.get("localized_slugs"), {})
            obj.recommended_template_family = row.get("recommended_template_family", "").strip()
            obj.full_clean(); obj.save()
        return created, updated


class BusinessImportExportMixin(DirectoryImportExportMixin):
    import_fields = (
        "id", "name", "slug", "category_slug", "additional_category_slugs", "country_slug", "city_slug",
        "address", "address_line1", "postal_code", "phone", "business_contact_email", "whatsapp_number",
        "spoken_languages", "website", "description", "keywords", "tier", "is_published", "visibility_scope",
        "visibility_country", "is_micro", "employee_count", "source", "external_id", "created_at",
    )

    def export_row(self, obj):
        return {
            "id": obj.pk, "name": obj.name, "slug": obj.slug, "category_slug": obj.category.slug if obj.category_id else "",
            "additional_category_slugs": ";".join(obj.additional_categories.values_list("slug", flat=True)),
            "country_slug": obj.country.slug if obj.country_id else "", "city_slug": obj.city.slug if obj.city_id else "",
            "address": obj.address, "address_line1": obj.address_line1, "postal_code": obj.postal_code,
            "phone": obj.phone, "business_contact_email": obj.business_contact_email, "whatsapp_number": obj.whatsapp_number,
            "spoken_languages": _json_value(obj.spoken_languages), "website": obj.website, "description": obj.description,
            "keywords": _json_value(obj.keywords), "tier": obj.tier, "is_published": obj.is_published,
            "visibility_scope": obj.visibility_scope, "visibility_country": obj.visibility_country, "is_micro": obj.is_micro,
            "employee_count": obj.employee_count or "", "source": obj.source, "external_id": obj.external_id,
            "created_at": obj.created_at.isoformat() if obj.created_at else "",
        }

    def _resolve_object(self, row):
        if row.get("id", "").strip().isdigit():
            obj = Business.objects.filter(pk=int(row["id"])).first()
            if obj:
                return obj
        slug = row.get("slug", "").strip()
        return Business.objects.filter(slug=slug).first() if slug else None

    def _resolve_fk(self, model, slug):
        slug = str(slug or "").strip()
        return model.objects.filter(slug=slug).first() if slug else None

    def preview_rows(self, rows):
        errors, creates, updates, unchanged = [], 0, 0, 0
        seen_slugs = set()
        for number, row in enumerate(rows, 2):
            name, slug = row.get("name", "").strip(), row.get("slug", "").strip()
            if not name:
                errors.append(f"Row {number}: name is required."); continue
            slug = slug or slugify(name)
            obj = self._resolve_object(row)
            conflict = Business.objects.filter(slug=slug).exclude(pk=getattr(obj, "pk", None)).exists()
            if conflict or slug in seen_slugs:
                errors.append(f"Row {number}: duplicate or conflicting slug '{slug}'.")
            seen_slugs.add(slug)
            if row.get("tier", "").strip() and row["tier"].strip() not in dict(Business.LISTING_TIER_CHOICES):
                errors.append(f"Row {number}: invalid tier '{row['tier']}'.")
            for field, model in (("category_slug", Category), ("country_slug", Country), ("city_slug", City)):
                if row.get(field, "").strip() and not self._resolve_fk(model, row[field]):
                    errors.append(f"Row {number}: {field} '{row[field]}' does not resolve; imports never create related records.")
            additional_slugs = [slug.strip() for slug in row.get("additional_category_slugs", "").split(";") if slug.strip()]
            missing_additional = [slug for slug in additional_slugs if not self._resolve_fk(Category, slug)]
            if missing_additional:
                errors.append(f"Row {number}: additional categories do not resolve: {', '.join(missing_additional)}.")
            country = self._resolve_fk(Country, row.get("country_slug"))
            city = self._resolve_fk(City, row.get("city_slug"))
            if country and city and city.country_id != country.pk:
                errors.append(f"Row {number}: city '{city.slug}' belongs to another country.")
            try:
                _parse_json(row.get("spoken_languages"), []); _parse_json(row.get("keywords"), [])
                if row.get("employee_count", "").strip(): int(row["employee_count"])
            except (ValueError, TypeError) as exc:
                errors.append(f"Row {number}: invalid JSON or employee_count ({exc}).")
            if obj:
                updates += 1
                unchanged += int(self.export_row(obj).get("name") == name and self.export_row(obj).get("slug") == slug)
            else:
                creates += 1
        return {"creates": creates, "updates": updates, "unchanged": unchanged, "errors": errors}

    def apply_rows(self, rows):
        created = updated = 0
        for row in rows:
            obj = self._resolve_object(row)
            if obj is None:
                obj = Business(); created += 1
            else:
                updated += 1
            obj.name = row["name"].strip(); obj.slug = row.get("slug", "").strip() or slugify(obj.name)
            obj.category = self._resolve_fk(Category, row.get("category_slug")); obj.country = self._resolve_fk(Country, row.get("country_slug")); obj.city = self._resolve_fk(City, row.get("city_slug"))
            for field in ("address", "address_line1", "postal_code", "phone", "business_contact_email", "whatsapp_number", "website", "description", "visibility_scope", "visibility_country", "source", "external_id"):
                if field in row: setattr(obj, field, row[field].strip())
            for field, default in (("spoken_languages", []), ("keywords", [])):
                setattr(obj, field, _parse_json(row.get(field), default))
            obj.tier = row.get("tier", "free").strip() or "free"; obj.is_published = row.get("is_published", "true").strip().lower() in {"1", "true", "yes", "y"}; obj.is_micro = row.get("is_micro", "false").strip().lower() in {"1", "true", "yes", "y"}
            obj.employee_count = int(row["employee_count"]) if row.get("employee_count", "").strip() else None
            obj.full_clean(exclude=["additional_categories"]); obj.save()
            additional = [self._resolve_fk(Category, slug) for slug in row.get("additional_category_slugs", "").split(";") if slug.strip()]
            obj.additional_categories.set([category for category in additional if category])
        return created, updated
