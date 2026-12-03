import uuid

from django.db import models
from django.db.models import Q
from django.conf import settings
from django.utils.text import slugify


class Country(models.Model):
    name = models.CharField(max_length=120, unique=True)
    code = models.CharField(max_length=2, blank=True)
    slug = models.SlugField(max_length=150, unique=True, blank=True)
    localized_names = models.JSONField(default=dict, blank=True)
    localized_slugs = models.JSONField(default=dict, blank=True)
    image = models.ImageField(upload_to="country_media/%Y/%m/", blank=True, null=True, help_text="Optional public country discovery image")

    class Meta:
        ordering = ["name"]

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class City(models.Model):
    country = models.ForeignKey(Country, on_delete=models.CASCADE, related_name="cities")
    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=150, blank=True)
    image = models.ImageField(upload_to="city_media/%Y/%m/", blank=True, null=True, help_text="Optional canonical image for public city cards")
    homepage_popular_order = models.PositiveSmallIntegerField(null=True, blank=True, db_index=True, help_text="Explicit homepage Popular Cities position; blank means not selected.")
    localized_names = models.JSONField(default=dict, blank=True)
    localized_slugs = models.JSONField(default=dict, blank=True)
    # Optional GeoNames reference metadata. Existing curated City identities
    # remain stable while the catalogue is reconciled incrementally.
    geonames_id = models.BigIntegerField(null=True, blank=True, unique=True, db_index=True)
    ascii_name = models.CharField(max_length=200, blank=True)
    alternate_names = models.JSONField(default=list, blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    population = models.BigIntegerField(null=True, blank=True)
    feature_code = models.CharField(max_length=10, blank=True)
    admin1_code = models.CharField(max_length=20, blank=True)
    admin2_code = models.CharField(max_length=20, blank=True)
    admin3_code = models.CharField(max_length=20, blank=True)
    admin4_code = models.CharField(max_length=20, blank=True)
    source_name = models.CharField(max_length=50, blank=True)
    source_url = models.URLField(max_length=500, blank=True)

    class Meta:
        ordering = ["name"]
        unique_together = ("country", "slug")

    def save(self, *args, **kwargs):
        if not self.slug:
            from listings.city_slugs import generated_city_slug

            self.slug = generated_city_slug(self.name, self.pk)
            if kwargs.get("update_fields") is not None:
                kwargs["update_fields"] = set(kwargs["update_fields"]) | {"slug"}
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name}, {self.country.name}"


class Town(models.Model):
    city = models.ForeignKey(City, on_delete=models.CASCADE, related_name="towns")
    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=150, blank=True)

    class Meta:
        ordering = ["name"]
        unique_together = ("city", "slug")

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name}, {self.city.name}, {self.city.country.name}"


class Category(models.Model):
    """Language-neutral canonical category identity.

    ``name`` is the current default display label for compatibility. Localized
    labels can be added later without changing IDs, slugs, or assignments.
    """
    name = models.CharField(max_length=200)
    card_image = models.ImageField(upload_to="category_cards/%Y/%m/", blank=True, null=True)
    card_appearance = models.JSONField(default=dict, blank=True, help_text="Optional directory card appearance overrides.")
    icon_image = models.ImageField(upload_to="category_icons/%Y/%m/", blank=True, null=True, help_text="Optional optimized transparent icon for the homepage Popular Categories carousel.")
    homepage_popular_order = models.PositiveSmallIntegerField(null=True, blank=True, db_index=True, help_text="Explicit homepage Popular Categories position; blank means not selected.")
    description = models.TextField(blank=True, default="")
    slug = models.SlugField(max_length=200, unique=True, blank=True)
    VISIBILITY_MODE_CHOICES = [
        ("normal", "Normal"),
        ("search_only", "Search only"),
        ("prohibited", "Prohibited"),
    ]
    visibility_mode = models.CharField(
        max_length=20,
        choices=VISIBILITY_MODE_CHOICES,
        default="normal",
        db_index=True,
        help_text="Controls whether this category participates in passive discovery or only explicit relevant search.",
    )
    localized_names = models.JSONField(
        default=dict,
        blank=True,
        help_text="Optional display labels keyed by supported language code; identity remains id/slug.",
    )
    localized_slugs = models.JSONField(default=dict, blank=True, help_text="Optional stable URL slugs keyed by language code; canonical slug remains the fallback.")
    parent = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="children",
        help_text="Optional canonical parent category used for directory hierarchy and SEO pages.",
    )
    recommended_template_family = models.CharField(
        max_length=50,
        blank=True,
        help_text="Optional starting Generated Website family recommendation; availability is checked separately.",
    )
    is_public = models.BooleanField(
        default=True,
        verbose_name="Publish category publicly",
        help_text="Publish this category in the public directory and SEO pages.",
    )

    class Meta:
        ordering = ["name"]

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class CategoryCardDefaults(models.Model):
    """Singleton defaults inherited by public directory category cards."""

    key = models.CharField(max_length=32, default="default", unique=True)
    appearance = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return "Category card appearance defaults"


class ListAcrossEUSocialSettings(models.Model):
    """Singleton configuration for ListAcrossEU's own social profiles."""

    networks = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return "ListAcrossEU social networks"


class HomepageCategoryGroup(models.Model):
    """Curated homepage group pointing at an existing canonical category."""

    parent_category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="homepage_category_groups")
    position = models.PositiveSmallIntegerField(default=0, db_index=True)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["position", "pk"]
        constraints = [models.UniqueConstraint(fields=("parent_category",), name="unique_homepage_category_group_parent")]

    def __str__(self):
        return f"Homepage category group: {self.parent_category.name}"


class HomepageCategoryGroupItem(models.Model):
    """An ordered canonical descendant selected for one homepage group."""

    group = models.ForeignKey(HomepageCategoryGroup, on_delete=models.CASCADE, related_name="items")
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="homepage_category_group_items")
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "pk"]
        constraints = [models.UniqueConstraint(fields=("group", "category"), name="unique_homepage_category_group_item")]

    def clean(self):
        from django.core.exceptions import ValidationError
        from listings.category_hierarchy import category_tree_ids

        if self.group_id and self.category_id:
            parent_id = self.group.parent_category_id if "group" in self._state.fields_cache else HomepageCategoryGroup.objects.values_list("parent_category_id", flat=True).get(pk=self.group_id)
            parent = Category.objects.only("id").get(pk=parent_id)
            if self.category_id not in category_tree_ids(parent):
                raise ValidationError({"category": "Choose a category within the selected parent category."})

    def __str__(self):
        return f"{self.group.parent_category.name} · {self.category.name}"


class BusinessPublicationSettings(models.Model):
    """Private Operations controls for new business submissions and notices."""

    manual_approval_required = models.BooleanField(default=False)
    notify_new_account = models.BooleanField(default=False)
    notify_business_submission = models.BooleanField(default=False)
    notify_suspicious_registration = models.BooleanField(default=False)
    admin_recipient = models.EmailField(blank=True, default="")
    updated_by = models.ForeignKey(
        "auth.User", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="business_publication_settings_updates",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Business publication settings"
        verbose_name_plural = "Business publication settings"


class BusinessSubmissionReview(models.Model):
    """Approval requirement and staff decision for one new-business claim."""

    STATUS_CHOICES = (
        ("pending", "Pending approval"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
        ("not_required", "Approval not required"),
    )

    claim = models.OneToOneField(
        "BusinessClaimRequest", on_delete=models.CASCADE,
        related_name="submission_review",
    )
    requires_approval = models.BooleanField(default=False)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="not_required", db_index=True)
    reviewed_by = models.ForeignKey(
        "auth.User", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="business_submission_reviews",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.CharField(max_length=500, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class BusinessApprovalAudit(models.Model):
    actor = models.ForeignKey(
        "auth.User", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="business_approval_audits",
    )
    claim = models.ForeignKey(
        "BusinessClaimRequest", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="approval_audits",
    )
    action = models.CharField(max_length=40)
    details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class OperationsNotificationDelivery(models.Model):
    EVENT_CHOICES = (
        ("account_registration", "Account registration"),
        ("business_submission", "Business submission"),
        ("suspicious_registration", "Registration requiring review"),
    )
    STATUS_CHOICES = (
        ("queued", "Queued"),
        ("sending", "Sending"),
        ("sent", "Sent"),
        ("failed", "Failed"),
    )

    idempotency_key = models.CharField(max_length=180, unique=True)
    event_type = models.CharField(max_length=32, choices=EVENT_CHOICES)
    recipient = models.EmailField()
    claim = models.ForeignKey(
        "BusinessClaimRequest", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="admin_notifications",
    )
    user = models.ForeignKey(
        "auth.User", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="admin_notifications",
    )
    status = models.CharField(max_length=8, choices=STATUS_CHOICES, default="queued")
    error_type = models.CharField(max_length=100, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class MicrositeSectionDefault(models.Model):
    """Platform appearance defaults inherited by claimed microsite sections."""

    background_mode = models.CharField(max_length=12, blank=True, null=True)
    gradient_color_1 = models.CharField(max_length=7, blank=True, null=True)
    gradient_color_2 = models.CharField(max_length=7, blank=True, null=True)
    gradient_direction = models.CharField(max_length=20, blank=True, null=True)
    border_width = models.PositiveSmallIntegerField(blank=True, null=True)
    text_color = models.CharField(max_length=7, blank=True, null=True)
    heading_color = models.CharField(max_length=7, blank=True, null=True)
    body_text_color = models.CharField(max_length=7, blank=True, null=True)
    link_color = models.CharField(max_length=7, blank=True, null=True)
    link_hover_color = models.CharField(max_length=7, blank=True, null=True)
    available_to_businesses = models.BooleanField(default=True)
    section_key = models.CharField(max_length=40, unique=True)
    background_image = models.CharField(max_length=500, blank=True)
    background_color = models.CharField(max_length=7, blank=True)
    overlay_color = models.CharField(max_length=7, blank=True)
    overlay_opacity = models.FloatField(default=0.72)
    border_color = models.CharField(max_length=7, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["section_key"]


class MicrositePageOrderSettings(models.Model):
    """Global ordering for registered MicroSite pages."""

    page_order = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "MicroSite page order settings"

    def __str__(self):
        return f"Microsite default: {self.section_key}"


class CategoryAlias(models.Model):
    """A searchable term, in any supported language, for one canonical category."""
    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name="aliases")
    term = models.CharField(max_length=200)
    normalized_term = models.CharField(max_length=200, unique=True, db_index=True)
    language_code = models.CharField(max_length=12, blank=True, default="")

    class Meta:
        ordering = ["term"]

    def save(self, *args, **kwargs):
        from .category_suggestions import normalize_category_term

        self.term = str(self.term or "").strip()
        self.normalized_term = normalize_category_term(self.term)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.term} → {self.category.name}"


class CategoryClassificationReference(models.Model):
    """Traceable, non-user-facing reference mapping for a public category."""

    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name="classification_references")
    scheme = models.CharField(max_length=50, default="nace_rev_2_1")
    code = models.CharField(max_length=255)
    label = models.CharField(max_length=500, blank=True)
    level = models.CharField(max_length=20, blank=True)
    source_url = models.URLField(max_length=500, blank=True)
    source_version = models.CharField(max_length=80, blank=True, default="")
    attribution = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["scheme", "code"]
        constraints = [
            models.UniqueConstraint(
                fields=("category", "scheme", "code"),
                name="unique_category_classification_reference",
            ),
        ]

    def __str__(self):
        return f"{self.category.name} -> {self.scheme}:{self.code}"


class CategoryImportBatch(models.Model):
    """Private audit container for reviewed category import proposals."""
    STATUS_CHOICES = (("review", "In review"), ("completed", "Completed"), ("cancelled", "Cancelled"))
    source_name = models.CharField(max_length=120)
    source_version = models.CharField(max_length=80, blank=True, default="")
    attribution = models.TextField(blank=True, default="")
    source_url = models.URLField(max_length=500, blank=True, default="")
    content_sha256 = models.CharField(max_length=64)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="review", db_index=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="category_import_batches")
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-created_at", "-id")
        constraints = [models.UniqueConstraint(fields=("source_name", "source_version", "content_sha256"), name="unique_category_import_payload")]

    def __str__(self):
        return f"{self.source_name} {self.source_version}".strip()


class CategoryImportCandidate(models.Model):
    """Non-public proposal; public Category rows are created only on approval."""
    STATUS_CHOICES = (("pending", "Pending"), ("approved", "Approved"), ("rejected", "Rejected"), ("imported", "Imported"))
    batch = models.ForeignKey(CategoryImportBatch, on_delete=models.CASCADE, related_name="candidates")
    candidate_key = models.CharField(max_length=180)
    proposed_name = models.CharField(max_length=200)
    proposed_slug = models.SlugField(max_length=200, blank=True, default="")
    description = models.TextField(blank=True, default="")
    industry_section_code = models.CharField(max_length=20, blank=True, default="", db_index=True)
    industry_section = models.CharField(max_length=150, blank=True, default="")
    parent_name = models.CharField(max_length=200, blank=True, default="")
    parent_slug = models.SlugField(max_length=200, blank=True, default="")
    parent_candidate = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT, related_name="child_candidates")
    parent_category = models.ForeignKey(Category, null=True, blank=True, on_delete=models.PROTECT, related_name="child_import_candidates")
    suggested_parent_category = models.ForeignKey(Category, null=True, blank=True, on_delete=models.PROTECT, related_name="suggested_child_import_candidates")
    existing_category = models.ForeignKey(Category, null=True, blank=True, on_delete=models.PROTECT, related_name="import_candidates")
    localized_names = models.JSONField(default=dict, blank=True)
    localized_slugs = models.JSONField(default=dict, blank=True)
    classification_references = models.JSONField(default=list, blank=True)
    proposed_visibility = models.CharField(max_length=20, choices=Category.VISIBILITY_MODE_CHOICES, default="normal")
    restricted_review_required = models.BooleanField(default=False)
    restricted_review_approved = models.BooleanField(default=False)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="pending", db_index=True)
    imported_category = models.ForeignKey(Category, null=True, blank=True, on_delete=models.PROTECT, related_name="imported_from_candidates")
    review_notes = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="reviewed_category_candidates")
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("batch_id", "candidate_key")
        constraints = [models.UniqueConstraint(fields=("batch", "candidate_key"), name="unique_category_import_candidate_key")]

    def __str__(self):
        return self.proposed_name


class CategoryImportAlias(models.Model):
    """Independently reviewed multilingual alias proposal."""
    STATUS_CHOICES = (("pending", "Pending"), ("approved", "Approved"), ("rejected", "Rejected"), ("imported", "Imported"))
    batch = models.ForeignKey(CategoryImportBatch, on_delete=models.CASCADE, related_name="aliases")
    candidate = models.ForeignKey(CategoryImportCandidate, null=True, blank=True, on_delete=models.CASCADE, related_name="alias_proposals")
    term = models.CharField(max_length=200)
    language_code = models.CharField(max_length=12, blank=True, default="")
    target_category = models.ForeignKey(Category, null=True, blank=True, on_delete=models.PROTECT, related_name="import_alias_proposals")
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="pending", db_index=True)
    review_notes = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="reviewed_category_aliases")
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("term", "language_code")

    def __str__(self):
        return self.term


class CategoryImportAudit(models.Model):
    batch = models.ForeignKey(CategoryImportBatch, on_delete=models.CASCADE, related_name="audit_events")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="category_import_audit_events")
    action = models.CharField(max_length=32)
    details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at", "-id")


class CategorySuggestion(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("approved", "Approved"),
        ("rejected", "Rejected"),
    ]

    proposed_name = models.CharField(max_length=200)
    listing = models.ForeignKey("Business", on_delete=models.SET_NULL, null=True, blank=True, related_name="category_suggestions")
    submitted_by = models.ForeignKey("auth.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="category_suggestions")
    submitter_email = models.EmailField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    category = models.ForeignKey(Category, on_delete=models.SET_NULL, null=True, blank=True, related_name="suggestions")
    reviewer_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.proposed_name} ({self.status})"


class Business(models.Model):
    # Directory descriptions are source content; compact MicroSite section
    # fields keep their separate limit below.
    DESCRIPTION_MAX_LENGTH = 2000
    SECTION_CONTENT_MAX_LENGTH = 350
    WEBSITE_MAX_LENGTH = 1000
    # Listing tier choices
    LISTING_TIER_CHOICES = [
        ("free", "Free"),
        ("claimed", "Claimed"),
        ("premium", "Premium"),
    ]

    VISIBILITY_SCOPE_CHOICES = [
        ("country", "Country"),
        ("eu", "EU-wide"),
    ]

    MODERATION_VISIBILITY_CHOICES = [
        ("inherit", "Inherit category/default"),
        ("normal", "Normal"),
        ("search_only", "Search only"),
        ("prohibited", "Prohibited"),
    ]

    PREMIUM_LAYOUT_WIDTH_CHOICES = [
        ("boxed", "Boxed"),
        ("full", "Full width"),
    ]
    
    # Core identifiers
    name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=300, unique=True, blank=True)
    # SQLite identity triggers maintain this derived value, including bulk writes.
    public_lookup_key = models.CharField(max_length=300, default="", db_default="", editable=False)
    
    # Listing tier - determines display and features
    tier = models.CharField(
        max_length=20,
        choices=LISTING_TIER_CHOICES,
        default="free",
        help_text="Listing tier determines display layout and available features"
    )

    is_published = models.BooleanField(
        default=True,
        verbose_name="Published",
        help_text="Include this listing in the public directory and public APIs.",
    )

    moderation_visibility = models.CharField(
        max_length=20,
        choices=MODERATION_VISIBILITY_CHOICES,
        default="inherit",
        db_index=True,
        help_text="Business-level moderation override. It can only make visibility more restrictive than the category.",
    )

    visibility_scope = models.CharField(
        max_length=10,
        choices=VISIBILITY_SCOPE_CHOICES,
        default="eu",
        help_text="Premium visibility scope (country or EU-wide).",
    )
    visibility_country = models.CharField(
        max_length=2,
        blank=True,
        help_text="ISO 2-letter country code required when visibility_scope=country.",
    )

    premium_layout_width = models.CharField(
        max_length=10,
        choices=PREMIUM_LAYOUT_WIDTH_CHOICES,
        default="boxed",
        help_text="Layout width for premium business page.",
    )

    # Location
    country = models.ForeignKey(Country, on_delete=models.PROTECT, related_name="businesses", null=True, blank=True)
    city = models.ForeignKey(City, on_delete=models.PROTECT, related_name="businesses", null=True, blank=True)
    town = models.ForeignKey(Town, on_delete=models.PROTECT, related_name="businesses", null=True, blank=True)
    address = models.TextField(blank=True)
    address_line1 = models.CharField(max_length=255, blank=True)
    postal_code = models.CharField(max_length=40, blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)

    # Business metadata
    category = models.ForeignKey(Category, on_delete=models.SET_NULL, null=True, blank=True)
    additional_categories = models.ManyToManyField(
        Category,
        blank=True,
        related_name="additional_businesses",
        help_text="Optional additional public categories; application logic limits this to two.",
    )
    website = models.URLField(blank=True, max_length=1000)
    phone = models.CharField(max_length=80, blank=True)
    business_contact_email = models.EmailField(blank=True, max_length=254)
    whatsapp_number = models.CharField(max_length=80, blank=True)
    spoken_languages = models.JSONField(default=list, blank=True)
    description = models.TextField(blank=True, max_length=DESCRIPTION_MAX_LENGTH)
    section_1_title = models.CharField(max_length=120, blank=True)
    description_2 = models.TextField(blank=True, max_length=SECTION_CONTENT_MAX_LENGTH)
    section_2_title = models.CharField(max_length=120, blank=True)
    description_3 = models.TextField(blank=True, max_length=SECTION_CONTENT_MAX_LENGTH)
    section_3_title = models.CharField(max_length=120, blank=True)
    keywords = models.JSONField(default=list, blank=True)  # Store as array of strings
    
    # Media fields for different tiers
    logo_url = models.URLField(blank=True, help_text="Business logo URL (for Premium tier)")
    logo_file = models.ImageField(upload_to="business_logos/", blank=True, null=True, help_text="Uploaded logo image")
    claimed_background_file = models.ImageField(upload_to="business_backgrounds/", blank=True, null=True, help_text="Uploaded Claimed Listing background image")
    accent_color = models.CharField(max_length=7, default="#2563EB", blank=True)
    image_url = models.URLField(blank=True, help_text="Main business image URL (for Premium tier)")
    
    # Premium content fields
    premium_content = models.TextField(blank=True, help_text="Rich text content for premium listings (3-4 paragraphs)")
    premium_images = models.JSONField(default=list, blank=True, help_text="Additional image URLs for premium listings (max 3-4)")
    
    # Premium sidebar configuration (JSON field for flexibility)
    premium_sidebar = models.JSONField(default=dict, blank=True, help_text="Premium sidebar configuration: highlight, services, contact_email, etc.")

    onboarding_source_data = models.JSONField(
        default=dict,
        blank=True,
        help_text="Original factual answers collected during free Business MicroSite onboarding.",
    )

    # Micro business indicators (expand later)
    is_micro = models.BooleanField(default=False)
    employee_count = models.IntegerField(null=True, blank=True)

    # Aggregated public-listing traffic. These counters contain no visitor
    # identity or raw IP data and are maintained by the traffic service.
    total_views = models.PositiveBigIntegerField(default=0)
    last_viewed_at = models.DateTimeField(null=True, blank=True)

    # Source tracking (CSV, Google Places, Registry, Manual)
    source = models.CharField(max_length=50, default="unknown")
    external_id = models.CharField(max_length=255, blank=True)
    source_url = models.URLField(max_length=500, blank=True, db_default="")

    # CSV import tracking
    imported_from_csv = models.BooleanField(default=False)
    csv_imported_at = models.DateTimeField(null=True, blank=True)
    csv_source_file = models.CharField(max_length=255, blank=True)

    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

        constraints = [
            models.UniqueConstraint(
                fields=["source", "external_id"],
                condition=Q(source="openstreetmap") & ~Q(external_id=""),
                name="unique_osm_business_source_id",
            ),
        ]

        indexes = [
            models.Index(fields=["country", "city", "public_lookup_key"], name="business_location_public_key"),
            models.Index(fields=["public_lookup_key"], name="business_public_key"),
        ]

    def clean(self):
        from django.core.exceptions import ValidationError

        super().clean()
        if self.pk:
            selected = list(self.additional_categories.all())
            from .category_assignments import max_additional_categories
            limit = max_additional_categories(has_primary=self.category_id is not None)
            if len(selected) > limit:
                raise ValidationError({"additional_categories": f"Select no more than {limit} additional categories."})
            if self.category_id and any(item.pk == self.category_id for item in selected):
                raise ValidationError({"additional_categories": "The primary category cannot also be additional."})

    def save(self, *args, **kwargs):
        if not self.slug:
            base = f"{self.name}-{self.city.name if self.city else ''}-{self.country.name}"
            self.slug = slugify(base)
        if not self._state.adding and not kwargs.get("force_insert"):
            # This field is maintained by SQLite, not by a possibly stale model
            # instance. Preserve normal partial/deferred saves without writing it.
            fields = kwargs.get("update_fields")
            if fields is None:
                deferred = self.get_deferred_fields()
                fields = [f.name for f in self._meta.concrete_fields
                          if not f.primary_key and f.attname not in deferred]
            kwargs["update_fields"] = set(fields) - {"public_lookup_key"}
        super().save(*args, **kwargs)

    def get_canonical_path(self, lang="en"):
        """
        Returns the canonical URL path for this business.
        Location-first format: /{lang}/{country_slug}/{city_slug}/{business_slug}.
        Businesses without a valid location retain the legacy fallback.
        """
        from .url_localization import localized_business_path

        return localized_business_path(self, lang)
    
    def get_sitemap_priority(self):
        """Returns sitemap priority based on tier."""
        return {
            'free': 0.3,
            'claimed': 0.6,
            'premium': 0.9
        }.get(self.tier, 0.3)
    
    def get_sitemap_changefreq(self):
        """Returns sitemap change frequency based on tier."""
        return {
            'free': 'monthly',
            'claimed': 'weekly', 
            'premium': 'weekly'
        }.get(self.tier, 'monthly')

    def __str__(self):
        return self.name


class GeneratedWebsiteDraft(models.Model):
    """Private website state; business identity and commerce are not duplicated."""
    business = models.OneToOneField(Business, on_delete=models.CASCADE, related_name="generated_website_draft")
    document = models.JSONField(default=dict)
    media = models.JSONField(default=dict)
    revision = models.PositiveIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)
    site_slug = models.SlugField(max_length=63, unique=True, null=True, blank=True)
    publication_status = models.CharField(max_length=12, default="draft", choices=[("draft", "Draft"), ("published", "Published"), ("unpublished", "Unpublished")])
    published_at = models.DateTimeField(null=True, blank=True)
    unpublished_at = models.DateTimeField(null=True, blank=True)
    current_publication = models.ForeignKey("GeneratedWebsiteRevision", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    entitlement_plan = models.CharField(max_length=32, default="none", choices=[("none", "None"), ("generated_single", "Single language"), ("generated_multilingual", "Multilingual")])
    entitlement_state = models.CharField(max_length=12, default="expired", choices=[(state, state) for state in ("active", "past_due", "cancelled", "expired")])


class GeneratedWebsiteRevision(models.Model):
    """Append-only rendering snapshot belonging to the existing website."""
    website = models.ForeignKey(GeneratedWebsiteDraft, on_delete=models.CASCADE, related_name="publications")
    document = models.JSONField()
    source_hash = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError("Published revisions are immutable. Create a new revision.")
        return super().save(*args, **kwargs)


class GeneratedWebsitePublicationEvent(models.Model):
    website = models.ForeignKey(GeneratedWebsiteDraft, on_delete=models.CASCADE, related_name="publication_events")
    revision = models.ForeignKey(GeneratedWebsiteRevision, null=True, on_delete=models.SET_NULL)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    action = models.CharField(max_length=20, choices=[(action, action) for action in ("publish", "publish_changes", "unpublish")])
    created_at = models.DateTimeField(auto_now_add=True)


class BusinessPhysicalLocation(models.Model):
    """A real branch belonging to one Business identity."""

    business = models.ForeignKey(Business, on_delete=models.CASCADE, related_name="physical_locations")
    country = models.ForeignKey(Country, on_delete=models.PROTECT, related_name="business_physical_locations")
    city = models.ForeignKey(City, on_delete=models.PROTECT, related_name="business_physical_locations")
    label = models.CharField(max_length=120, blank=True)
    address = models.CharField(max_length=255, blank=True)
    postal_code = models.CharField(max_length=40, blank=True)
    phone = models.CharField(max_length=80, blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    is_primary = models.BooleanField(default=False)

    class Meta:
        ordering = ["is_primary", "city__name", "id"]
        constraints = [models.UniqueConstraint(fields=("business", "city", "address"), name="unique_business_physical_location")]


class BusinessServiceArea(models.Model):
    """A served geography; it deliberately has no address."""

    business = models.ForeignKey(Business, on_delete=models.CASCADE, related_name="service_areas")
    country = models.ForeignKey(Country, null=True, blank=True, on_delete=models.PROTECT, related_name="business_service_areas")
    city = models.ForeignKey(City, null=True, blank=True, on_delete=models.PROTECT, related_name="business_service_areas")
    label = models.CharField(max_length=120, blank=True)

    class Meta:
        ordering = ["country__name", "city__name", "id"]
        constraints = [models.CheckConstraint(condition=models.Q(country__isnull=False) | models.Q(city__isnull=False), name="service_area_has_country_or_city")]


class BusinessTrafficDaily(models.Model):
    """Privacy-preserving daily traffic totals for a public Business page."""

    business = models.ForeignKey(Business, on_delete=models.CASCADE, related_name="traffic_daily")
    date = models.DateField()
    total_views = models.PositiveIntegerField(default=0)
    google_views = models.PositiveIntegerField(default=0)
    facebook_views = models.PositiveIntegerField(default=0)
    instagram_views = models.PositiveIntegerField(default=0)
    bing_views = models.PositiveIntegerField(default=0)
    internal_views = models.PositiveIntegerField(default=0)
    direct_unknown_views = models.PositiveIntegerField(default=0)
    mobile_views = models.PositiveIntegerField(default=0)
    desktop_views = models.PositiveIntegerField(default=0)
    tablet_views = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=("business", "date"), name="unique_business_traffic_daily")]
        ordering = ["-date"]

    def __str__(self):
        return f"{self.business} traffic {self.date}"


class BusinessClaimRequest(models.Model):
    # Associated business (optional, might be new business)
    listing = models.ForeignKey(Business, on_delete=models.CASCADE, null=True, blank=True)

    # Explicit account relationship.  The email remains as the claimant's
    # submitted/audit value, while this relation is authoritative for account
    # ownership once the claim is verified.
    owner = models.ForeignKey(
        "auth.User",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="business_claims",
    )
    
    # Claimant details
    name = models.CharField(max_length=255)
    email = models.EmailField()
    
    # Business details (might differ from current listing)
    business_name = models.CharField(max_length=255)
    business_address = models.TextField()
    business_post_code = models.CharField(max_length=40)

    # Verification fields
    verification_token = models.UUIDField(default=uuid.uuid4, unique=True, db_index=True)
    status = models.CharField(
        max_length=20,
        choices=[
            ("pending", "Pending Verification"),
            ("verified", "Verified"),
            ("expired", "Expired"),
        ],
        default="pending",
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    private_draft = models.JSONField(default=dict, blank=True)
    
    # Tracking
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ["-created_at"]
    
    def __str__(self):
        return f"Claim for {self.business_name} by {self.name}"


class AccountVerificationToken(models.Model):
    user = models.ForeignKey("auth.User", on_delete=models.CASCADE, related_name="account_verification_tokens")
    claim = models.ForeignKey(BusinessClaimRequest, on_delete=models.SET_NULL, null=True, blank=True, related_name="account_verification_tokens")
    token = models.UUIDField(default=uuid.uuid4, unique=True, db_index=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    delivery_requested_at = models.DateTimeField(null=True, blank=True)
    provider_accepted_at = models.DateTimeField(null=True, blank=True)
    delivery_error_type = models.CharField(max_length=100, blank=True, default="")

    class Meta:
        ordering = ["-created_at"]


class PasswordResetToken(models.Model):
    """Single-use recovery link for active, email-verified accounts."""

    user = models.ForeignKey("auth.User", on_delete=models.CASCADE, related_name="password_reset_tokens")
    token = models.UUIDField(default=uuid.uuid4, unique=True, db_index=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class AccountCancellationAudit(models.Model):
    """Non-PII aggregate audit record retained after account deletion."""

    cancelled_at = models.DateTimeField(auto_now_add=True)
    linked_business_count = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-cancelled_at"]


class RegistrationGuard(models.Model):
    """Serialize submissions and throttle recovery without storing addresses."""
    email_key = models.CharField(max_length=64, primary_key=True)
    resend_requested_at = models.DateTimeField(null=True, blank=True)
    rate_window_started_at = models.DateTimeField(null=True, blank=True, db_index=True)
    rate_count = models.PositiveIntegerField(default=0)


class ClaimWelcomeDelivery(models.Model):
    """One durable dispatch reservation per ownership activation."""
    claim = models.OneToOneField(BusinessClaimRequest, on_delete=models.CASCADE)
    requested_at = models.DateTimeField(auto_now_add=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    error_type = models.CharField(max_length=100, blank=True, default="")


class TranslationRolloutRun(models.Model):
    """Approved bounded rollout and exact per-cell rollback attribution."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    manifest_hash = models.CharField(max_length=64, unique=True)
    manifest = models.JSONField(default=dict)
    approved_batches = models.JSONField(default=list)
    status = models.CharField(max_length=20, default="approved")
    approved_by = models.CharField(max_length=200)
    approved_at = models.DateTimeField(auto_now_add=True)
    ledger = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)


class BusinessTranslation(models.Model):
    """Durable MicroSite translation queue with isolated draft/public snapshots."""
    business = models.OneToOneField(Business, on_delete=models.CASCADE)
    state = models.JSONField(default=dict)
    status = models.CharField(max_length=16, default="pending", db_index=True)
    updated_at = models.DateTimeField(auto_now=True)


class BusinessAdditionalLanguagePolicy(models.Model):
    """Tracks owner-selected secondary-language replacement eligibility."""
    business = models.OneToOneField(Business, on_delete=models.CASCADE, related_name="additional_language_policy")
    selected_language = models.CharField(max_length=8)
    last_replaced_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class BusinessTranslationRefresh(models.Model):
    """Idempotent monthly refresh allowance ledger for owner-managed MicroSites."""
    business = models.ForeignKey(Business, on_delete=models.CASCADE, related_name="translation_refreshes")
    period_start = models.DateField(db_index=True)
    operation_key = models.UUIDField()
    quota_slot = models.PositiveSmallIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("business", "operation_key"), name="uniq_biz_trans_refresh_op"),
            models.UniqueConstraint(fields=("business", "period_start", "quota_slot"), name="uniq_biz_trans_refresh_slot"),
            models.CheckConstraint(condition=models.Q(quota_slot__gte=1, quota_slot__lte=5), name="trans_refresh_slot_1_5"),
        ]


class BusinessTranslationCreditAccount(models.Model):
    """Versioned per-MicroSite monthly customer allowance."""
    business = models.ForeignKey(Business, on_delete=models.CASCADE, related_name="translation_credit_accounts")
    period_start = models.DateField(db_index=True)
    policy_version = models.PositiveSmallIntegerField(default=1)
    allowance = models.PositiveIntegerField(default=1000)
    reserved = models.PositiveIntegerField(default=0)
    consumed = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("business", "period_start", "policy_version"), name="uniq_biz_translation_credit_period"),
            models.CheckConstraint(condition=models.Q(reserved__lte=models.F("allowance") - models.F("consumed")), name="translation_credit_balance_bound"),
        ]


class BusinessTranslationCreditReservation(models.Model):
    """Idempotent charge reservation for one logical target-language job."""
    account = models.ForeignKey(BusinessTranslationCreditAccount, on_delete=models.PROTECT, related_name="reservations")
    business = models.ForeignKey(Business, on_delete=models.CASCADE, related_name="translation_credit_reservations")
    operation_key = models.UUIDField()
    source_hash = models.CharField(max_length=64)
    target_language = models.CharField(max_length=8)
    usage_kind = models.CharField(max_length=16, choices=(("initial", "Initial"), ("incremental", "Incremental")))
    source_characters = models.PositiveIntegerField()
    credits = models.PositiveIntegerField()
    settled_credits = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=12, default="reserved", choices=(("reserved", "Reserved"), ("settled", "Settled"), ("released", "Released")))
    created_at = models.DateTimeField(auto_now_add=True)
    settled_at = models.DateTimeField(null=True, blank=True)
    released_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("business", "account", "operation_key", "target_language"), name="uniq_biz_translation_credit_op_target"),
            models.CheckConstraint(condition=models.Q(credits__gte=1), name="translation_credit_reservation_positive"),
        ]


class TranslationPlatformBudget(models.Model):
    """Hard monthly provider cap, separate from customer credits and rollout caps."""
    environment = models.CharField(max_length=12)
    period_start = models.DateField()
    max_requests = models.PositiveIntegerField()
    max_cost_units = models.PositiveBigIntegerField()
    used_requests = models.PositiveIntegerField(default=0)
    reserved_cost_units = models.PositiveBigIntegerField(default=0)
    settled_cost_units = models.PositiveBigIntegerField(default=0)
    blocked = models.BooleanField(default=False)
    config = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("environment", "period_start"), name="uniq_translation_platform_budget_month"),
            models.CheckConstraint(condition=models.Q(used_requests__lte=models.F("max_requests")), name="translation_platform_request_bound"),
            models.CheckConstraint(condition=models.Q(reserved_cost_units__lte=models.F("max_cost_units") - models.F("settled_cost_units")), name="translation_platform_cost_bound"),
        ]


class TranslationPlatformRequest(models.Model):
    """Durable worst-case reservation for one ordinary translated provider call."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    budget = models.ForeignKey(TranslationPlatformBudget, on_delete=models.PROTECT, related_name="requests")
    provider = models.CharField(max_length=32)
    api_url = models.CharField(max_length=255)
    model = models.CharField(max_length=128)
    pricing = models.JSONField(default=dict)
    input_tokens_reserved = models.PositiveIntegerField()
    output_tokens_reserved = models.PositiveIntegerField()
    reserved_cost_units = models.PositiveBigIntegerField()
    actual_usage = models.JSONField(default=dict)
    actual_cost_units = models.PositiveBigIntegerField(null=True)
    status = models.CharField(max_length=24, default="reserved")
    provider_request_id = models.CharField(max_length=255, blank=True)
    error_code = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True)


class TranslationProviderBudget(models.Model):
    """Immutable approved caps for a staging rollout run."""
    run = models.OneToOneField(TranslationRolloutRun, primary_key=True, on_delete=models.PROTECT, related_name="provider_budget")
    config = models.JSONField(default=dict)
    max_requests = models.PositiveIntegerField()
    max_cost_usd = models.DecimalField(max_digits=20, decimal_places=10)
    reserved_requests = models.PositiveIntegerField(default=0)
    reserved_cost_usd = models.DecimalField(max_digits=20, decimal_places=10, default=0)
    max_cost_units = models.PositiveBigIntegerField()
    reserved_cost_units = models.PositiveBigIntegerField(default=0)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(reserved_requests__lte=models.F("max_requests")), name="translation_provider_request_cap"),
            models.CheckConstraint(condition=models.Q(reserved_cost_units__lte=models.F("max_cost_units")), name="translation_provider_cost_cap"),
        ]


class TranslationProviderRequest(models.Model):
    """Pre-HTTP provider reservation, including uncertain outcomes."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    run = models.ForeignKey(TranslationRolloutRun, on_delete=models.PROTECT, related_name="provider_requests")
    model = models.CharField(max_length=128)
    provider = models.CharField(max_length=32)
    api_url = models.CharField(max_length=255)
    pricing = models.JSONField(default=dict)
    input_tokens_reserved = models.PositiveIntegerField()
    output_tokens_reserved = models.PositiveIntegerField()
    reserved_cost_usd = models.DecimalField(max_digits=20, decimal_places=10)
    status = models.CharField(max_length=24, default="reserved")
    actual_usage = models.JSONField(default=dict)
    actual_cost_usd = models.DecimalField(max_digits=20, decimal_places=10, null=True)
    provider_request_id = models.CharField(max_length=255, blank=True)
    error_code = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True)


class StaffMFAState(models.Model):
    """Per-staff MFA activation and session invalidation version."""
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="staff_mfa_state",
    )
    enabled = models.BooleanField(default=False)
    security_version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class StaffTOTPDevice(models.Model):
    """One encrypted, independently enrolled staff authenticator device."""
    state = models.ForeignKey(
        StaffMFAState,
        on_delete=models.CASCADE,
        related_name="devices",
    )
    device_name = models.CharField(max_length=80, blank=True, default="")
    secret_ciphertext = models.BinaryField(blank=True, null=True)
    encryption_key_version = models.PositiveSmallIntegerField(blank=True, null=True)
    confirmed = models.BooleanField(default=False)
    last_accepted_counter = models.BigIntegerField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(secret_ciphertext__isnull=True, encryption_key_version__isnull=True)
                    | Q(secret_ciphertext__isnull=False, encryption_key_version__isnull=False)
                ),
                name="staff_mfa_ciphertext_version_pair",
            ),
        ]


class StaffMFARecoveryCode(models.Model):
    """One-way recovery-code hash; consumption is a conditional atomic update."""
    state = models.ForeignKey(
        StaffMFAState,
        on_delete=models.CASCADE,
        related_name="recovery_codes",
    )
    code_hash = models.CharField(max_length=128)
    created_at = models.DateTimeField(auto_now_add=True)
    used_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        indexes = [models.Index(fields=("state", "used_at"), name="staff_mfa_recovery_used_idx")]


class StaffMFARecoveryEvent(models.Model):
    """Secret-free audit record for a local staff MFA recovery operation."""
    ACTION_CHOICES = (("emergency_reset", "Emergency MFA reset"),)
    REASON_CHOICES = (
        ("lost_devices", "Lost all authenticator devices"),
        ("lost_recovery_codes", "Lost all recovery codes"),
        ("suspected_compromise", "Suspected authenticator compromise"),
    )

    target_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="staff_mfa_recovery_events",
    )
    target_username = models.CharField(max_length=150)
    operator_os_user = models.CharField(max_length=150)
    action = models.CharField(max_length=32, choices=ACTION_CHOICES)
    reason_code = models.CharField(max_length=32, choices=REASON_CHOICES)
    security_version_before = models.PositiveIntegerField()
    security_version_after = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class CustomerDashboardAnnouncement(models.Model):
    """One editable, localized notice shown only inside authenticated dashboards."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    enabled = models.BooleanField(default=True)
    revision = models.PositiveIntegerField(default=1)
    support_email = models.EmailField(default="support@listacross.eu")
    translations = models.JSONField(default=dict)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="dashboard_announcement_updates",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "customer dashboard announcement"
        verbose_name_plural = "customer dashboard announcement"

    def __str__(self):
        return f"Customer dashboard announcement (revision {self.revision})"
