import re
from itertools import product
import unicodedata

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from .models import Category, CategoryAlias, CategorySuggestion
from .email_delivery import notify_after_commit, send_mail
from transactional_emails.service import email_content


def normalize_category_term(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    value = value.casefold().replace("&", " and ")
    return re.sub(r"[^\w]+", " ", value, flags=re.UNICODE).strip()


def category_term_variants(value):
    """Return conservative singular/plural variants for a known category phrase.

    These variants are used only when indexed against an existing canonical
    category term or alias. They are deliberately not a general-purpose stemmer.
    """
    normalized = normalize_category_term(value)
    if not normalized:
        return set()

    token_variants = []
    for token in normalized.split():
        variants = {token}
        if len(token) > 3 and token.endswith("s"):
            singular = token[:-1]
            variants.add(singular)
            variants.add(f"{token}es")
            # Portuguese/Spanish plural adjectives such as "portugueses" and
            # "espanoles" become their stable singular form after removing the
            # plural e when the known canonical term uses it.
            if singular.endswith("e") and len(singular) > 3:
                variants.add(singular[:-1])
        elif len(token) > 3:
            # Generate common plural spellings, but only for comparison with
            # another known canonical term or alias (never as global stemming).
            variants.add(f"{token}s")
            variants.add(f"{token}es")
        if len(token) > 4 and token.endswith("en"):
            variants.add(token[:-2])
        token_variants.append(variants)

    variants = {" ".join(tokens) for tokens in product(*token_variants)}
    return variants


def resolve_category_term(term, *, public_only=True, include_search_only=False):
    normalized = normalize_category_term(term)
    if not normalized:
        return None
    categories = Category.objects.all()
    if public_only:
        categories = categories.filter(is_public=True).exclude(slug="uncategorized")
        if not include_search_only:
            categories = categories.filter(visibility_mode="normal")
    for category in categories:
        localized_names = category.localized_names if isinstance(category.localized_names, dict) else {}
        localized_slugs = category.localized_slugs if isinstance(category.localized_slugs, dict) else {}
        known_terms = {
            normalize_category_term(category.name),
            normalize_category_term(category.slug),
            *(normalize_category_term(value) for value in localized_names.values()),
            *(normalize_category_term(value) for value in localized_slugs.values()),
        }
        if any(normalized in category_term_variants(known_term) for known_term in known_terms):
            return category
    aliases = CategoryAlias.objects.filter(normalized_term__in=category_term_variants(normalized)).select_related("category")
    alias = aliases.first()
    if alias and (not public_only or (alias.category.is_public and alias.category.slug != "uncategorized" and (include_search_only or alias.category.visibility_mode == "normal"))):
        return alias.category
    return None


def sync_listing_category(*, listing, category):
    """Apply an approved canonical category to the business and its presentations."""
    sidebar = dict(listing.premium_sidebar or {})
    claimed = sidebar.get("_claimed_listing") if isinstance(sidebar.get("_claimed_listing"), dict) else {}
    for key in ("draft", "published"):
        presentation = claimed.get(key)
        if isinstance(presentation, dict):
            presentation = dict(presentation)
            presentation["category_id"] = category.id
            claimed[key] = presentation
    if claimed:
        sidebar["_claimed_listing"] = claimed
    listing.category = category
    listing.premium_sidebar = sidebar
    listing.save(update_fields=["category", "is_published", "premium_sidebar"])
    if hasattr(listing, "additional_categories"):
        additional = listing.additional_categories.exclude(pk=category.pk).filter(is_public=True)[:2]
        listing.additional_categories.set(additional)


def ensure_category_suggestion(*, proposed_name, listing=None, user=None, email=""):
    proposed_name = str(proposed_name or "").strip()
    if not proposed_name:
        return None
    submitter_email = str(email or getattr(user, "email", "") or "").strip().lower()
    normalized = normalize_category_term(proposed_name)
    existing = CategorySuggestion.objects.filter(
        listing=listing, status="pending", submitter_email__iexact=submitter_email,
    )
    for suggestion in existing:
        if normalize_category_term(suggestion.proposed_name) == normalized:
            return suggestion
    suggestion = CategorySuggestion.objects.create(
        proposed_name=proposed_name,
        listing=listing,
        submitted_by=user if getattr(user, "is_authenticated", False) else None,
        submitter_email=submitter_email,
    )
    if submitter_email:
        notify_after_commit(send_category_received_notification, suggestion)
    return suggestion


def send_category_received_notification(suggestion):
    if not suggestion.submitter_email:
        return
    subject, body = email_content('category_suggestion_received', {
        'first_name': getattr(suggestion.submitted_by, 'first_name', ''),
        'category_name': suggestion.proposed_name,
        'business_name': getattr(suggestion.listing, 'name', ''),
    })
    send_mail(subject, body, settings.LISTING_FROM_EMAIL,
              [suggestion.submitter_email], fail_silently=False)


@transaction.atomic
def create_canonical_category(*, name, requested_slug=""):
    name = str(name or "").strip()
    existing = resolve_category_term(name, public_only=False)
    if existing:
        if not existing.is_public:
            existing.is_public = True
            existing.save(update_fields=["is_public"])
        return existing, False
    base_slug = slugify(str(requested_slug or "").strip()) or slugify(name) or "category"
    candidate = base_slug
    suffix = 2
    while Category.objects.filter(slug=candidate).exists():
        candidate = f"{base_slug}-{suffix}"
        suffix += 1
    return Category.objects.create(name=name, slug=candidate, is_public=True), True


def add_category_alias(*, category, term):
    normalized = normalize_category_term(term)
    if not normalized:
        return None
    existing = CategoryAlias.objects.filter(normalized_term=normalized).first()
    if existing:
        return existing
    return CategoryAlias.objects.create(category=category, term=str(term).strip(), normalized_term=normalized)


@transaction.atomic
def rename_canonical_category(*, category, name, slug):
    """Rename one identity in place and retain the previous route as an alias."""
    name = str(name or "").strip()
    slug = slugify(str(slug or "").strip())
    if not name or not slug:
        raise ValueError("A canonical category name and slug are required.")
    collision = Category.objects.filter(slug=slug).exclude(pk=category.pk).first()
    if collision:
        raise ValueError(f"Canonical slug '{slug}' already belongs to category {collision.pk}.")
    old_name, old_slug = category.name, category.slug
    category.name, category.slug = name, slug
    category.save(update_fields=["name", "slug"])
    for term in (old_name, old_slug):
        if normalize_category_term(term) != normalize_category_term(name):
            add_category_alias(category=category, term=term)
    return category


def resolve_pending_category_suggestions(*, listing, category, note="Superseded by the owner selecting an existing category."):
    if not listing or not category:
        return 0
    return CategorySuggestion.objects.filter(listing=listing, status="pending").update(
        status="rejected",
        category=category,
        reviewer_notes=note,
        reviewed_at=timezone.now(),
    )
