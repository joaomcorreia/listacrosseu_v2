"""Post-commit invalidation for pre-generated public sitemap snapshots.

The marker is outside release directories. The systemd path unit watches changes
to this single atomically replaced file; writes are coalesced to at most one per five seconds; generation itself never edits it.
"""
import json
import logging
import os
try:
    import fcntl
except ImportError:  # Windows development does not use a production marker path.
    fcntl = None
from pathlib import Path
import tempfile
import time
import uuid

from django.apps import apps
from django.db import transaction
from django.db.models.signals import m2m_changed, post_delete, post_save, pre_save

logger = logging.getLogger(__name__)
WATCHED_MODELS = (
    ("listings", "BusinessClaimRequest"),
    ("listings", "Category"),
    ("listings", "City"),
    ("listings", "Country"),
    ("listings", "BusinessAdditionalLanguagePolicy"),
    ("content", "LandingPage"),
    ("content", "Page"),
    ("blog", "BlogPost"),
    ("blog", "BlogPostTranslation"),
)


def _published_state(value):
    if not isinstance(value, dict):
        return {}
    channels = value.get("channels")
    if not isinstance(channels, dict):
        return {}
    published = channels.get("published")
    return published if isinstance(published, dict) else {}


def _business_signature(values):
    if not values:
        return None
    sidebar = values.get("premium_sidebar")
    sidebar = sidebar if isinstance(sidebar, dict) else {}
    claimed = sidebar.get("_claimed_listing")
    claimed = claimed if isinstance(claimed, dict) else {}
    website = sidebar.get("_website")
    website = website if isinstance(website, dict) else {}
    published_website = {
        "published": website.get("published"),
        "status": website.get("status"),
        "published_snapshot": website.get("published_snapshot"),
        "published_at": website.get("published_at"),
    }
    source_metadata = values.get("onboarding_source_data")
    source_metadata = source_metadata if isinstance(source_metadata, dict) else {}
    return (
        values.get("slug"), values.get("is_published"), values.get("moderation_visibility"),
        values.get("category_id"), values.get("city_id"), values.get("country_id"), values.get("tier"),
        bool(claimed.get("draft")), claimed.get("published"), published_website,
        tuple((key, source_metadata.get(key)) for key in ("source_content_language", "source_language", "content_language")),
    )


def _business_pre_save(sender, instance, raw=False, **kwargs):
    if raw:
        return
    if instance.pk:
        old_values = sender.objects.filter(pk=instance.pk).values(
            "slug", "is_published", "moderation_visibility", "category_id", "city_id",
            "country_id", "tier", "premium_sidebar", "onboarding_source_data",
        ).first()
    else:
        old_values = None
    instance._sitemap_previous_business_signature = _business_signature(old_values)


def _business_post_save(sender, instance, raw=False, **kwargs):
    if raw:
        return
    current = {
        "slug": instance.slug, "is_published": instance.is_published,
        "moderation_visibility": instance.moderation_visibility, "category_id": instance.category_id,
        "city_id": instance.city_id, "country_id": instance.country_id, "tier": instance.tier,
        "premium_sidebar": instance.premium_sidebar, "onboarding_source_data": instance.onboarding_source_data,
    }
    if getattr(instance, "_sitemap_previous_business_signature", None) != _business_signature(current):
        mark_sitemaps_dirty(sender)


def _translation_pre_save(sender, instance, raw=False, **kwargs):
    if raw:
        return
    if instance.pk:
        old_state = sender.objects.filter(pk=instance.pk).values_list("state", flat=True).first()
    else:
        old_state = None
    instance._sitemap_previous_published_state = _published_state(old_state)


def _schedule_if_published_changed(sender, instance, raw=False, **kwargs):
    if raw or _published_state(getattr(instance, "_sitemap_previous_published_state", None)) == _published_state(instance.state):
        return
    mark_sitemaps_dirty(sender)


def _deleted_published_translation(sender, instance, **kwargs):
    if _published_state(instance.state):
        mark_sitemaps_dirty(sender)


def mark_sitemaps_dirty(sender=None, **kwargs):
    """Atomically replace a small marker after transaction commit; no content data is written."""
    configured_root = os.environ.get("LISTACROSSEU_SITEMAP_ROOT", "").strip()
    if not configured_root:
        return
    marker_dir = Path(configured_root) / "state"
    marker = marker_dir / "regenerate.request"
    payload = json.dumps({"requested_at": time.time_ns(), "nonce": uuid.uuid4().hex}) + "\n"

    def write_marker():
        temporary = None
        try:
            marker_dir.mkdir(parents=True, exist_ok=True)
            with (marker_dir / "request.lock").open("a+b") as lock:
                if fcntl is not None:
                    fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
                try:
                    if marker.exists() and time.time_ns() - marker.stat().st_mtime_ns < 5_000_000_000:
                        return
                    fd, name = tempfile.mkstemp(prefix=".request-", dir=marker_dir)
                    temporary = Path(name)
                    with os.fdopen(fd, "w", encoding="utf-8") as handle:
                        handle.write(payload)
                        handle.flush()
                        os.fsync(handle.fileno())
                    os.replace(temporary, marker)
                finally:
                    if fcntl is not None:
                        fcntl.flock(lock.fileno(), fcntl.LOCK_UN)
        except OSError as exc:
            logger.error("Sitemap regeneration marker failed (%s).", type(exc).__name__)
            if temporary:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    pass

    transaction.on_commit(write_marker)


def register_sitemap_refresh_signals():
    for app_label, model_name in WATCHED_MODELS:
        model = apps.get_model(app_label, model_name)
        post_save.connect(
            mark_sitemaps_dirty, sender=model, weak=False,
            dispatch_uid=f"sitemap-refresh-save-{app_label}-{model_name}",
        )
        post_delete.connect(
            mark_sitemaps_dirty, sender=model, weak=False,
            dispatch_uid=f"sitemap-refresh-delete-{app_label}-{model_name}",
        )

    business_model = apps.get_model("listings", "Business")
    pre_save.connect(
        _business_pre_save, sender=business_model, weak=False,
        dispatch_uid="sitemap-refresh-business-pre-save",
    )
    post_save.connect(
        _business_post_save, sender=business_model, weak=False,
        dispatch_uid="sitemap-refresh-business-save",
    )
    post_delete.connect(
        mark_sitemaps_dirty, sender=business_model, weak=False,
        dispatch_uid="sitemap-refresh-business-delete",
    )

    translation_model = apps.get_model("listings", "BusinessTranslation")
    pre_save.connect(
        _translation_pre_save, sender=translation_model, weak=False,
        dispatch_uid="sitemap-refresh-translation-pre-save",
    )
    post_save.connect(
        _schedule_if_published_changed, sender=translation_model, weak=False,
        dispatch_uid="sitemap-refresh-translation-published-save",
    )
    post_delete.connect(
        _deleted_published_translation, sender=translation_model, weak=False,
        dispatch_uid="sitemap-refresh-translation-published-delete",
    )
    business = apps.get_model("listings", "Business")
    m2m_changed.connect(
        mark_sitemaps_dirty, sender=business.additional_categories.through, weak=False,
        dispatch_uid="sitemap-refresh-additional-categories",
    )
