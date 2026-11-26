from listings.email_delivery import notify_after_commit
from datetime import timedelta

from django.contrib import admin, messages
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django import forms
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce, Trim
from django.utils.html import format_html, format_html_join
from urllib.parse import urlsplit
from django.utils import timezone
from .models import Country, City, Town, Category, CategoryAlias, Business, BusinessClaimRequest, CategorySuggestion, CategoryImportBatch, CategoryImportCandidate, CategoryImportAlias, CategoryImportAudit
from .category_suggestions import add_category_alias, create_canonical_category, sync_listing_category
from .claim_flow import approve_claim_for_publication, is_public_claimed_listing, public_claimed_presentation, revoke_claim_publication, send_category_approval_notification, send_claim_approval_notification
from .services.traffic import traffic_summary
from .admin_import_export import CategoryImportExportMixin, BusinessImportExportMixin
from .category_import_engine import decode_import, validate_records, stage_import, approve_candidates, approve_aliases, dry_run_approval


User = get_user_model()


try:
    admin.site.unregister(User)
except admin.sites.NotRegistered:
    pass


@admin.register(User)
class ListAcrossUserAdmin(DjangoUserAdmin):
    search_fields = ("username", "email", "first_name", "last_name")


@admin.register(Country)
class CountryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "code")
    search_fields = ("name", "slug", "code")


@admin.register(City)
class CityAdmin(admin.ModelAdmin):
    list_display = ("name", "country", "slug")
    list_filter = ("country",)
    search_fields = ("name", "slug")


@admin.register(Category)
class CategoryAdmin(CategoryImportExportMixin, admin.ModelAdmin):
    change_list_template = "admin/listings/category_change_list.html"
    actions = ("export_selected",)
    list_display = ("name", "slug", "visibility_mode", "recommended_template_family", "is_public")
    list_filter = ("visibility_mode", "is_public")
    search_fields = ("name", "slug", "aliases__term")

    def get_search_results(self, request, queryset, search_term):
        queryset, use_distinct = super().get_search_results(request, queryset, search_term)
        term = (search_term or "").strip()
        if term:
            multilingual = Q()
            for language in ("en", "pt", "nl", "fr", "de", "es", "it", "pl"):
                multilingual |= Q(**{f"localized_names__{language}__icontains": term})
            queryset = queryset | self.model.objects.filter(multilingual)
            use_distinct = True
        return queryset, use_distinct

    def import_export_view(self, request):
        # Canonical categories must enter through private proposals and explicit
        # staff approval. Keep this legacy route as a redirect; CSV export has
        # its own read-only endpoint.
        from django.shortcuts import redirect
        messages.warning(request, "Direct category imports are disabled. Use the reviewed proposal workflow.")
        return redirect("admin:listings_categoryimportbatch_upload")


@admin.register(CategoryAlias)
class CategoryAliasAdmin(admin.ModelAdmin):
    list_display = ("term", "normalized_term", "category")
    list_filter = ("category",)
    search_fields = ("term", "normalized_term", "category__name", "category__slug")
    readonly_fields = ("normalized_term",)


@admin.register(CategoryImportBatch)
class CategoryImportBatchAdmin(admin.ModelAdmin):
    change_list_template = "admin/listings/category_import_batch_change_list.html"
    list_display = ("source_name", "source_version", "status", "created_by", "created_at", "content_sha256")
    list_filter = ("status", "source_name")
    search_fields = ("source_name", "source_version", "content_sha256")
    readonly_fields = ("source_name", "source_version", "attribution", "source_url", "content_sha256", "created_by", "created_at", "completed_at")

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def get_readonly_fields(self, request, obj=None):
        return tuple(field.name for field in self.model._meta.fields)

    def get_urls(self):
        from django.urls import path
        return [path("upload/", self.admin_site.admin_view(self.upload_view), name="listings_categoryimportbatch_upload")] + super().get_urls()

    def changelist_view(self, request, extra_context=None):
        extra_context = extra_context or {}
        from django.urls import reverse
        extra_context["category_import_upload_url"] = reverse("admin:listings_categoryimportbatch_upload")
        return super().changelist_view(request, extra_context=extra_context)

    def upload_view(self, request):
        from django.core.exceptions import PermissionDenied, ValidationError
        from django.shortcuts import render, redirect
        from django.contrib import messages
        from django.urls import reverse
        if not request.user.has_perm("listings.add_categoryimportbatch"):
            raise PermissionDenied
        context = {**self.admin_site.each_context(request), "opts": self.model._meta, "title": "Import category proposals", "changelist_url": reverse("admin:listings_categoryimportbatch_changelist")}
        if request.method == "POST":
            upload = request.FILES.get("file")
            if not upload:
                messages.error(request, "Choose a CSV or JSON file.")
            else:
                try:
                    raw, metadata, rows, aliases = decode_import(upload)
                    metadata = dict(metadata)
                    for field in ("source_name", "source_version", "attribution", "source_url"):
                        if request.POST.get(field, "").strip():
                            metadata[field] = request.POST[field].strip()
                    preview = validate_records(rows, metadata=metadata)
                    if not str(metadata.get("source_name") or "").strip():
                        preview["errors"].append("Source name is required for import history.")
                    # Validate aliases without storing them.
                    alias_errors = []
                    for index, alias in enumerate(aliases, 1):
                        term = alias if isinstance(alias, str) else alias.get("term", "") if isinstance(alias, dict) else ""
                        if not str(term or "").strip() or len(str(term)) > 200:
                            alias_errors.append(f"Alias {index}: term is required and must be at most 200 characters.")
                    preview["errors"].extend(alias_errors)
                    preview["warnings"] = list(preview["warnings"])
                    preview["alias_count"] = len(aliases) + sum(len(row["aliases"]) for row in preview["rows"])
                    preview["current_category_count"] = Category.objects.count()
                    preview["projected_max_category_count"] = preview["current_category_count"] + preview["candidate_count"]
                    if request.POST.get("action") == "stage":
                        if preview["errors"]:
                            messages.error(request, "Correct validation errors before staging; no records were written.")
                        else:
                            batch, created = stage_import(actor=request.user, raw=raw, metadata=metadata, rows=rows, alias_rows=aliases)
                            if created:
                                messages.success(request, f"Staged {batch.candidates.count()} private proposals for review. None are public or approved.")
                            else:
                                messages.info(request, "This exact source file was already staged; no duplicate batch was created.")
                            return redirect("admin:listings_categoryimportbatch_change", batch.pk)
                    context["preview"] = preview
                    context["file_name"] = upload.name
                except (ValueError, ValidationError, TypeError) as exc:
                    context["import_error"] = str(exc)
        return render(request, "admin/listings/category_import_upload.html", context)


class CategoryImportScopeFilter(admin.SimpleListFilter):
    title = "review scope"
    parameter_name = "review_scope"

    def lookups(self, request, model_admin):
        return (("restricted", "Restricted review"), ("unresolved", "Unresolved parent"))

    def queryset(self, request, queryset):
        if self.value() == "restricted":
            return queryset.filter(Q(restricted_review_required=True) | ~Q(proposed_visibility="normal"))
        if self.value() == "unresolved":
            return queryset.filter(status="pending", parent_name__gt="", parent_category__isnull=True, parent_candidate__isnull=True, parent_slug="")
        return queryset


@admin.register(CategoryImportCandidate)
class CategoryImportCandidateAdmin(admin.ModelAdmin):
    change_list_template = "admin/listings/category_import_batch_change_list.html"
    list_display = ("proposed_name", "industry_section_code", "industry_section", "suggested_parent_category", "parent_category", "status", "restricted_review_required", "imported_category")
    list_filter = (
        "status", "industry_section_code", "restricted_review_required", "proposed_visibility",
        ("parent_category", admin.RelatedOnlyFieldListFilter),
        ("suggested_parent_category", admin.RelatedOnlyFieldListFilter),
        "batch__source_name", CategoryImportScopeFilter,
    )
    search_fields = ("proposed_name", "proposed_slug", "candidate_key", "industry_section", "parent_name", "batch__source_name", "alias_proposals__term")
    actions = ("apply_parent_suggestions", "dry_run_selected", "approve_selected", "reject_selected")
    readonly_fields = ("batch", "candidate_key", "status", "imported_category", "reviewed_by", "reviewed_at", "created_at", "classification_references", "industry_section_code", "industry_section", "suggested_parent_category", "validation_warnings")
    fields = (
        "batch", "candidate_key", "proposed_name", "proposed_slug", "description",
        "industry_section_code", "industry_section", "suggested_parent_category", "parent_category",
        "parent_name", "parent_slug", "parent_candidate", "existing_category", "localized_names",
        "localized_slugs", "classification_references", "proposed_visibility",
        "restricted_review_required", "restricted_review_approved", "validation_warnings", "status",
        "imported_category", "review_notes", "reviewed_by", "reviewed_at", "created_at",
    )
    autocomplete_fields = ("parent_category", "parent_candidate", "existing_category")
    list_select_related = ("batch", "suggested_parent_category", "parent_category", "parent_candidate", "existing_category", "imported_category")
    list_per_page = 50
    show_full_result_count = False

    def changelist_view(self, request, extra_context=None):
        extra_context = extra_context or {}
        from django.urls import reverse
        extra_context["category_import_upload_url"] = reverse("admin:listings_categoryimportbatch_upload")
        extra_context["queue_counts"] = CategoryImportCandidate.objects.aggregate(
            pending=Count("pk", filter=Q(status="pending")),
            approved=Count("pk", filter=Q(status__in=("approved", "imported"))),
            rejected=Count("pk", filter=Q(status="rejected")),
            restricted=Count("pk", filter=Q(restricted_review_required=True) | ~Q(proposed_visibility="normal")),
            unresolved=Count("pk", filter=Q(status="pending", parent_name__gt="", parent_category__isnull=True, parent_candidate__isnull=True, parent_slug="")),
        )
        return super().changelist_view(request, extra_context=extra_context)

    def get_search_results(self, request, queryset, search_term):
        queryset, use_distinct = super().get_search_results(request, queryset, search_term)
        term = (search_term or "").strip()
        if term:
            multilingual = Q()
            for language in ("en", "pt", "nl", "fr", "de", "es", "it", "pl"):
                multilingual |= Q(**{f"localized_names__{language}__icontains": term})
            queryset = queryset | self.model.objects.filter(multilingual)
            use_distinct = True
        return queryset, use_distinct

    @admin.display(description="Validation warnings")
    def validation_warnings(self, obj):
        if not obj:
            return "Save the proposal to see collision and mapping warnings."
        from .category_import_engine import validate_records
        preview = validate_records([{
            "candidate_key": obj.candidate_key, "proposed_name": obj.proposed_name,
            "proposed_slug": obj.proposed_slug, "description": obj.description,
            "localized_names": obj.localized_names, "localized_slugs": obj.localized_slugs,
            "classification_references": obj.classification_references,
            "proposed_visibility": obj.proposed_visibility,
            "restricted_review_required": obj.restricted_review_required,
        }], metadata={"attribution": obj.batch.attribution})
        warnings = list(preview["warnings"])
        if obj.parent_name and not (obj.parent_category_id or obj.parent_candidate_id or obj.parent_slug):
            suggestion = f" Suggested parent: {obj.suggested_parent_category.name}." if obj.suggested_parent_category_id else " No parent suggestion is available."
            warnings.append("Parent source label needs an explicit canonical mapping." + suggestion)
        if preview["errors"]:
            warnings.extend(preview["errors"])
        if not warnings:
            return "No current collision or validation warnings."
        return format_html("<ul>{}</ul>", format_html_join("", "<li>{}</li>", ((warning,) for warning in warnings)))

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="Apply suggested parents to selected proposals", permissions=["change"])
    def apply_parent_suggestions(self, request, queryset):
        pending = queryset.select_for_update().filter(status="pending", parent_category__isnull=True, suggested_parent_category__isnull=False)
        applied = 0
        with transaction.atomic():
            for candidate in pending:
                candidate.parent_category = candidate.suggested_parent_category
                candidate.save(update_fields=("parent_category",))
                CategoryImportAudit.objects.create(batch=candidate.batch, actor=request.user, action="parent_suggestion_applied", details={"candidate_id": candidate.pk, "parent_category_id": candidate.parent_category_id})
                applied += 1
        self.message_user(request, f"Applied {applied} suggested parent mapping(s). Candidates remain pending and unpublished.", level=messages.SUCCESS)

    @admin.action(description="Approve selected proposals", permissions=["change"])
    def approve_selected(self, request, queryset):
        from django.core.exceptions import ValidationError
        try:
            approved = approve_candidates(queryset=queryset, actor=request.user)
        except ValidationError as exc:
            self.message_user(request, "; ".join(exc.messages), level=messages.ERROR)
            return
        self.message_user(request, f"Approved {len(approved)} candidate(s). Public categories are created only for these selected proposals.", level=messages.SUCCESS)

    @admin.action(description="Dry-run selected approvals without saving", permissions=["change"])
    def dry_run_selected(self, request, queryset):
        from django.core.exceptions import ValidationError
        try:
            count = dry_run_approval(queryset=queryset, actor=request.user)
        except ValidationError as exc:
            self.message_user(request, "; ".join(exc.messages), level=messages.ERROR)
            return
        self.message_user(request, f"Dry run passed for {count} candidate(s); all temporary writes were rolled back.", level=messages.SUCCESS)

    @admin.action(description="Reject selected pending proposals", permissions=["change"])
    def reject_selected(self, request, queryset):
        from django.utils import timezone
        pending = queryset.filter(status="pending")
        count = pending.count()
        for obj in pending:
            obj.status = "rejected"
            obj.reviewed_by = request.user
            obj.reviewed_at = timezone.now()
            obj.save(update_fields=("status", "reviewed_by", "reviewed_at"))
            CategoryImportAudit.objects.create(batch=obj.batch, actor=request.user, action="category_rejected", details={"candidate_id": obj.pk})
        from .category_import_engine import refresh_batch_status
        for batch_id in pending.values_list("batch_id", flat=True).distinct():
            refresh_batch_status(CategoryImportBatch.objects.get(pk=batch_id))
        self.message_user(request, f"Rejected {count} proposal(s).", level=messages.SUCCESS)


@admin.register(CategoryImportAlias)
class CategoryImportAliasAdmin(admin.ModelAdmin):
    list_display = ("term", "language_code", "candidate", "target_category", "status", "batch")
    list_filter = ("status", "language_code", "batch__source_name")
    search_fields = ("term", "batch__source_name", "candidate__proposed_name", "target_category__name")
    actions = ("approve_selected", "reject_selected")
    readonly_fields = ("batch", "created_at", "status", "reviewed_by", "reviewed_at")
    fields = ("batch", "candidate", "term", "language_code", "target_category", "status", "review_notes", "reviewed_by", "reviewed_at", "created_at")

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="Approve selected alias proposals", permissions=["change"])
    def approve_selected(self, request, queryset):
        from django.core.exceptions import ValidationError
        try:
            imported = approve_aliases(queryset=queryset, actor=request.user)
        except ValidationError as exc:
            self.message_user(request, "; ".join(exc.messages), level=messages.ERROR)
            return
        self.message_user(request, f"Approved {len(imported)} alias(es).", level=messages.SUCCESS)

    @admin.action(description="Reject selected pending aliases", permissions=["change"])
    def reject_selected(self, request, queryset):
        from django.utils import timezone
        pending = queryset.filter(status="pending")
        count = pending.count()
        for obj in pending:
            obj.status = "rejected"
            obj.reviewed_by = request.user
            obj.reviewed_at = timezone.now()
            obj.save(update_fields=("status", "reviewed_by", "reviewed_at"))
            CategoryImportAudit.objects.create(batch=obj.batch, actor=request.user, action="alias_rejected", details={"alias_id": obj.pk})
        from .category_import_engine import refresh_batch_status
        for batch_id in pending.values_list("batch_id", flat=True).distinct():
            refresh_batch_status(CategoryImportBatch.objects.get(pk=batch_id))
        self.message_user(request, f"Rejected {count} alias(es).", level=messages.SUCCESS)


@admin.register(CategoryImportAudit)
class CategoryImportAuditAdmin(admin.ModelAdmin):
    list_display = ("batch", "actor", "action", "created_at")
    list_filter = ("action", "created_at")
    readonly_fields = tuple(field.name for field in CategoryImportAudit._meta.fields)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class CategorySuggestionAdminForm(forms.ModelForm):
    canonical_name = forms.CharField(required=False, help_text="Used when approving as a new canonical category.")
    canonical_slug = forms.SlugField(required=False, help_text="Optional slug override when approving as a new category.")
    visibility_mode = forms.ChoiceField(choices=Category.VISIBILITY_MODE_CHOICES, required=False, initial="normal")

    class Meta:
        model = CategorySuggestion
        fields = "__all__"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance and self.instance.category_id:
            self.fields["visibility_mode"].initial = self.instance.category.visibility_mode

    def clean(self):
        cleaned = super().clean()
        if cleaned.get("status") == "approved":
            has_existing_category = bool(cleaned.get("category"))
            has_canonical_name = bool(cleaned.get("canonical_name", "").strip())
            if not has_existing_category and not has_canonical_name:
                raise ValidationError("Select an existing category or enter a canonical category name before approving.")
        return cleaned


@admin.register(CategorySuggestion)
class CategorySuggestionAdmin(admin.ModelAdmin):
    form = CategorySuggestionAdminForm
    actions = ["resend_approval_notifications"]
    list_display = ("proposed_name", "status", "category", "listing", "suggestion_country", "submitted_by", "submitter_email", "created_at")
    list_filter = ("status", "created_at")
    search_fields = ("proposed_name", "submitter_email", "listing__name")
    readonly_fields = ("created_at", "updated_at", "reviewed_at")

    @admin.display(description="Country", ordering="listing__country__name")
    def suggestion_country(self, obj):
        return obj.listing.country.name if obj.listing and obj.listing.country else "—"

    def save_model(self, request, obj, form, change):
        previous_status = CategorySuggestion.objects.filter(pk=obj.pk).values_list("status", flat=True).first() if change else None
        if obj.status == "approved":
            category = obj.category
            canonical_name = form.cleaned_data.get("canonical_name", "").strip()
            canonical_slug = form.cleaned_data.get("canonical_slug", "").strip()
            if category is None and canonical_name:
                category, _ = create_canonical_category(name=canonical_name, requested_slug=canonical_slug)
            if category and not category.is_public:
                category.is_public = True
            if category:
                category.visibility_mode = form.cleaned_data.get("visibility_mode") or category.visibility_mode
                category.save(update_fields=["is_public", "visibility_mode"])
            obj.category = category
            if category and obj.proposed_name:
                add_category_alias(category=category, term=obj.proposed_name)
            obj.reviewed_at = timezone.now()
            if obj.listing and category:
                sync_listing_category(listing=obj.listing, category=category)
        elif obj.status == "rejected":
            obj.reviewed_at = timezone.now()
        else:
            obj.reviewed_at = None
        super().save_model(request, obj, form, change)
        if obj.status == "approved" and previous_status != "approved":
            notify_after_commit(send_category_approval_notification, obj, on_failure=lambda: self.message_user(request, "Category saved, but email delivery failed. Use Resend approval notification to retry.", level=messages.WARNING))

    @admin.action(description="Resend approval notification for approved suggestions", permissions=["change"])
    def resend_approval_notifications(self, request, queryset):
        for suggestion in queryset.filter(status="approved").select_related("listing", "category"):
            notify_after_commit(send_category_approval_notification, suggestion, on_failure=lambda: self.message_user(request, "Approval email delivery failed. Check the email log before retrying.", level=messages.WARNING))


@admin.register(Town)
class TownAdmin(admin.ModelAdmin):
    list_display = ("name", "city", "slug")
    list_filter = ("city__country", "city")
    search_fields = ("name", "slug")


class WebsiteStatusFilter(admin.SimpleListFilter):
    title = "Website"
    parameter_name = "website_status"

    def lookups(self, request, model_admin):
        return (("has", "Has website"), ("none", "No website"))

    def queryset(self, request, queryset):
        queryset = queryset.annotate(_website_trimmed=Trim("website"))
        if self.value() == "has":
            return queryset.filter(_website_trimmed__gt="")
        if self.value() == "none":
            return queryset.filter(Q(_website_trimmed="") | Q(website__isnull=True))
        return queryset


class ClaimStateFilter(admin.SimpleListFilter):
    title = "Claim state"
    parameter_name = "claim_state"

    def lookups(self, request, model_admin):
        return (("claimed", "Claimed"), ("not_claimed", "Not claimed"))

    def queryset(self, request, queryset):
        if self.value() == "claimed":
            return queryset.filter(has_verified_claim=True)
        if self.value() == "not_claimed":
            return queryset.filter(has_verified_claim=False)
        return queryset


class BusinessAdminForm(forms.ModelForm):
    class Meta:
        model = Business
        fields = "__all__"

    def clean(self):
        cleaned = super().clean()
        additional = cleaned.get("additional_categories")
        if additional is not None:
            from .category_assignments import max_additional_categories
            primary = cleaned.get("category")
            limit = max_additional_categories(has_primary=primary is not None)
            if additional.count() > limit:
                self.add_error("additional_categories", f"Select no more than {limit} additional categories.")
            elif primary and additional.filter(pk=primary.pk).exists():
                self.add_error("additional_categories", "The primary category cannot also be additional.")
        return cleaned


@admin.register(Business)
class BusinessAdmin(BusinessImportExportMixin, admin.ModelAdmin):
    form = BusinessAdminForm
    change_list_template = "admin/listings/import_export_change_list.html"
    actions = ("export_selected",)
    autocomplete_fields = ("category", "additional_categories")
    list_display = (
        "name",
        "tier",
        "is_published",
        "moderation_visibility",
        "country",
        "city",
        "town",
        "category",
        "website_status",
        "website_link",
        "created_at",
        "claimed_at",
        "claimed_status",
        "views_7d",
        "views_30d",
        "total_views",
        "last_viewed_at",
    )
    list_filter = (
        "tier",
        "is_published",
        "moderation_visibility",
        WebsiteStatusFilter,
        ClaimStateFilter,
        "visibility_scope",
        "country",
        "city",
        "town",
        "category",
        "source",
        "is_micro",
    )
    search_fields = ("name", "description", "website", "phone")
    date_hierarchy = "created_at"

    def get_queryset(self, request):
        today = timezone.localdate()
        return super().get_queryset(request).select_related("country", "city", "town", "category").annotate(
            views_7d=Coalesce(Sum("traffic_daily__total_views", filter=Q(traffic_daily__date__gte=today - timedelta(days=6))), Value(0)),
            views_30d=Coalesce(Sum("traffic_daily__total_views", filter=Q(traffic_daily__date__gte=today - timedelta(days=29))), Value(0)),
            has_verified_claim=Exists(BusinessClaimRequest.objects.filter(listing=OuterRef("pk"), status="verified")),
            latest_verified_claim_at=Subquery(
                BusinessClaimRequest.objects.filter(
                    listing=OuterRef("pk"), status="verified", verified_at__isnull=False,
                ).order_by("-verified_at", "-created_at").values("verified_at")[:1]
            ),
        )

    @admin.display(description="Website status", ordering="website")
    def website_status(self, obj):
        return "Has website" if str(obj.website or "").strip() else "No website"

    @admin.display(description="Website", ordering="website")
    def website_link(self, obj):
        website = str(obj.website or "").strip()
        if not website:
            return "—"
        parsed = urlsplit(website)
        label = parsed.netloc or website
        return format_html('<a href="{}" target="_blank" rel="noopener noreferrer">{}</a>', website, label)

    @admin.display(description="Claimed", ordering="latest_verified_claim_at")
    def claimed_at(self, obj):
        return obj.latest_verified_claim_at or "—"

    @admin.display(description="Claimed status", ordering="has_verified_claim")
    def claimed_status(self, obj):
        return "Verified" if obj.has_verified_claim else "Not verified"

    @admin.display(description="Views 7d", ordering="views_7d")
    def views_7d(self, obj):
        return obj.views_7d

    @admin.display(description="Views 30d", ordering="views_30d")
    def views_30d(self, obj):
        return obj.views_30d

    @admin.display(description="Views today")
    def analytics_views_today(self, obj):
        return traffic_summary(obj, days=1)["views_today"]

    @admin.display(description="Last 7 days")
    def analytics_views_7d(self, obj):
        return traffic_summary(obj, days=7)["total_views"]

    @admin.display(description="Last 30 days")
    def analytics_views_30d(self, obj):
        return traffic_summary(obj, days=30)["total_views"]

    @admin.display(description="Total views")
    def analytics_total_views(self, obj):
        return obj.total_views

    @admin.display(description="Sources, last 30 days")
    def analytics_sources(self, obj):
        totals = traffic_summary(obj)
        return "Google: {google_views}; Facebook: {facebook_views}; Instagram: {instagram_views}; Bing: {bing_views}; ListAcrossEU Internal: {internal_views}; Direct / Unknown: {direct_unknown_views}".format(**totals)

    @admin.display(description="Devices, last 30 days")
    def analytics_devices(self, obj):
        totals = traffic_summary(obj)
        return "Mobile: {mobile_views}; Desktop: {desktop_views}; Tablet: {tablet_views}".format(**totals)

    @admin.display(description="Last viewed")
    def analytics_last_viewed(self, obj):
        return obj.last_viewed_at or "—"

    fieldsets = (
        ("Basic Information", {
            "fields": ("name", "slug", "tier", "is_published", "category", "additional_categories")
        }),
        ("Location", {
            "fields": ("country", "city", "town", "address", "address_line1", "postal_code", "latitude", "longitude")
        }),
        ("Visibility", {
            "fields": ("moderation_visibility", "visibility_scope", "visibility_country"),
            "description": "Controls where this listing is allowed to appear (EU-wide or country-only).",
        }),
        ("Contact & Web", {
            "fields": ("phone", "business_contact_email", "whatsapp_number", "spoken_languages", "website", "description", "keywords")
        }),
        ("Premium Content", {
            "fields": ("logo_url", "logo_file", "claimed_background_file", "image_url", "premium_content", "premium_images", "premium_sidebar", "premium_layout_width"),
            "classes": ("collapse",),
            "description": "Premium tier content and configuration",
        }),
        ("Business Details", {
            "fields": ("is_micro", "employee_count"),
            "classes": ("collapse",),
        }),
        ("Import Tracking", {
            "fields": ("source", "external_id", "source_url", "imported_from_csv", "csv_imported_at", "csv_source_file"),
            "classes": ("collapse",),
        }),
        ("Claim and account relationship (read-only)", {
            "fields": ("claim_id", "claim_status_detail", "claiming_user", "account_email", "public_business_email"),
            "description": "Account/login email belongs to the claiming User. Public business email is stored separately on this Business.",
        }),
        ("Traffic Analytics", {
            "fields": ("analytics_views_today", "analytics_views_7d", "analytics_views_30d", "analytics_total_views", "analytics_last_viewed", "analytics_sources", "analytics_devices"),
        }),
    )

    readonly_fields = ("claim_id", "claim_status_detail", "claiming_user", "account_email", "public_business_email", "analytics_views_today", "analytics_views_7d", "analytics_views_30d", "analytics_total_views", "analytics_last_viewed", "analytics_sources", "analytics_devices")

    def _latest_claim(self, obj):
        return BusinessClaimRequest.objects.filter(listing=obj).order_by("-created_at", "-id").first()

    @admin.display(description="Claim ID")
    def claim_id(self, obj):
        claim = self._latest_claim(obj)
        return claim.pk if claim else "—"

    @admin.display(description="Current claim status")
    def claim_status_detail(self, obj):
        claim = self._latest_claim(obj)
        return claim.get_status_display() if claim else "No claim"

    @admin.display(description="Claiming / owning User")
    def claiming_user(self, obj):
        claim = self._latest_claim(obj)
        if not claim:
            return "—"
        user = User.objects.filter(email__iexact=claim.email).first()
        if user:
            return f"{user.username} (ID {user.pk})"
        return f"No matching User ({claim.email})"

    @admin.display(description="Account / login email")
    def account_email(self, obj):
        claim = self._latest_claim(obj)
        if not claim:
            return "—"
        user = User.objects.filter(email__iexact=claim.email).first()
        return user.email if user else claim.email

    @admin.display(description="Public business email")
    def public_business_email(self, obj):
        return obj.business_contact_email or "—"


@admin.register(BusinessClaimRequest)
class BusinessClaimRequestAdmin(admin.ModelAdmin):
    list_display = ("business_name", "email", "status", "created_at")
    list_per_page = 25
    list_filter = ("status", "listing", "created_at")
    search_fields = ("business_name", "listing__name", "listing__id", "name", "email")
    raw_id_fields = ("listing",)
    readonly_fields = ("created_at", "owner")

    actions = ("approve_claims", "revoke_claims")

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("listing")

    @admin.display(description="Business ID", ordering="listing_id")
    def business_id(self, obj):
        return obj.listing_id or "—"

    @admin.display(description="Claiming User")
    def claiming_user(self, obj):
        user = User.objects.filter(email__iexact=obj.email).first()
        return f"{user.username} (ID {user.pk})" if user else "No matching User"

    def save_model(self, request, obj, form, change):
        previous_status = (
            BusinessClaimRequest.objects.filter(pk=obj.pk).values_list("status", flat=True).first()
            if change else None
        )
        listing = obj.listing
        needs_publication = bool(
            obj.status == "verified"
            and listing
            and (
                previous_status != "verified"
                or not is_public_claimed_listing(listing)
                or public_claimed_presentation(listing) is None
            )
        )
        if not needs_publication:
            super().save_model(request, obj, form, change)
            return

        try:
            with transaction.atomic():
                # Persist the admin's verification decision, then run the
                # canonical claim publication lifecycle against that claim.
                super().save_model(request, obj, form, change)
                approve_claim_for_publication(obj)
                notify_after_commit(send_claim_approval_notification, obj, on_failure=lambda: self.message_user(request, "Listing published, but email delivery failed. Retry using the approve action.", level=messages.WARNING))
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc

    @admin.action(description="Approve selected claims and publish claimed listings")
    def approve_claims(self, request, queryset):
        approved = 0
        for claim in queryset.select_related("listing"):
            try:
                with transaction.atomic():
                    approve_claim_for_publication(claim)
                    notify_after_commit(send_claim_approval_notification, claim, on_failure=lambda: self.message_user(request, "Listing published, but email delivery failed. Retry using the approve action.", level=messages.WARNING))
                approved += 1
            except ValueError as exc:
                self.message_user(request, f"{claim}: {exc}", level=messages.WARNING)
        self.message_user(request, f"Approved and published {approved} claim(s).")

    @admin.action(description="Revoke selected claims and unpublish claimed presentation")
    def revoke_claims(self, request, queryset):
        revoked = 0
        for claim in queryset.select_related("listing"):
            try:
                with transaction.atomic():
                    revoke_claim_publication(claim)
                revoked += 1
            except ValueError as exc:
                self.message_user(request, f"{claim}: {exc}", level=messages.WARNING)
        self.message_user(request, f"Revoked {revoked} claim(s).")
