"""Transactional publication of immutable render snapshots; no hostname coupling."""
from copy import deepcopy
from pathlib import PurePosixPath
import hashlib
import re
from urllib.parse import unquote, urlsplit

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from listings.models import GeneratedWebsiteDraft, GeneratedWebsiteRevision, GeneratedWebsitePublicationEvent
from .generated_engine import validate_document, require
from .generated_engine_business import resolved_document, document_revision, persistable_state
from .generated_engine_entitlements import website_entitlement, require_publication_entitlement

RESERVED = set("www api admin staging mail support blog status dashboard app help cdn static media".split())


def public_document(document):
    """Do not send disabled translations, hidden section copy or unused media."""
    result = deepcopy(document)
    result.pop('translationMeta', None)
    if 'seo' in result:
        result['seo'] = {lang: text for lang, text in result['seo'].items() if lang in result['languages']['enabled']}
    visible = {section['id'] for section in result['sections'] if section['enabled']}
    result['localized'] = {lang: {key: text for key, text in content.items() if key in visible} for lang, content in result['localized'].items() if lang in result['languages']['enabled']}
    selected_media = {result.get('logoMediaId', '')}
    offer_ids = set()
    for section in result['sections']:
        if section['enabled']:
            selected_media.update(section['media'])
            if section['type'] == 'services':
                offer_ids.update(section['itemIds'])
        else:
            section['media'], section['itemIds'], section['appearance'] = [], [], {}
    result['shared']['offers'] = {key: offer for key, offer in result['shared']['offers'].items() if key in offer_ids}
    selected_media.update(offer.get('mediaId') for offer in result['shared']['offers'].values())
    direct_urls = {result['shared']['logo']} | {section['appearance'].get('image') for section in result['sections']}
    result['shared']['media'] = {key: asset for key, asset in result['shared']['media'].items() if key in selected_media or asset['src'] in direct_urls}
    return result


def valid_slug(slug):
    require(isinstance(slug, str) and bool(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", slug)) and slug not in RESERVED, "Choose a lowercase site address of 1–63 letters, numbers or hyphens; reserved names are unavailable.")


def suggested_slug(business):
    base = slugify(business.name)[:50].strip("-") or "website"
    if base in RESERVED:
        base += "-site"
    candidate, suffix = base, 2
    while GeneratedWebsiteDraft.objects.filter(site_slug=candidate).exclude(business=business).exists():
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


def publication_payload(business, document):
    website = GeneratedWebsiteDraft.objects.select_related("current_publication").filter(business=business).first()
    entitlement = website_entitlement(website)
    revision = website.current_publication if website else None
    return {
        "status": website.publication_status if website else "draft",
        "slug": website.site_slug if website and website.site_slug else suggested_slug(business),
        "slug_editable": not (website and website.publications.exists()),
        "published_revision": revision.pk if revision else None,
        "published_at": website.published_at if website else None,
        "unpublished_at": website.unpublished_at if website else None,
        "draft_modified_at": website.updated_at if website else None,
        "has_draft_changes": not revision or revision.source_hash != document_revision(document),
        "available": bool(revision and website.publication_status == "published" and entitlement["can_serve"]),
        "entitlement": entitlement,
    }


def frozen_media(document):
    """Copy referenced local image bytes to content-addressed revision assets.

    No network fetches. Original uploads may change or disappear later without
    changing a published revision. Failed transactions can leave harmless,
    reusable image blobs; they never expose a partial publication.
    """
    result = deepcopy(document)
    urls = {asset["src"] for asset in result["shared"]["media"].values()}
    urls.add(result["shared"]["logo"])
    urls.update(section["appearance"].get("image", "") for section in result["sections"])
    replacements = {"": ""}
    prefix = urlsplit(settings.MEDIA_URL).path
    for url in urls - {""}:
        parsed = urlsplit(url)
        path = unquote(parsed.path)
        require(not parsed.scheme and not parsed.netloc and not parsed.query and not parsed.fragment and path.startswith(prefix), "A website image is unavailable. Choose an uploaded business image before publishing.")
        name = path[len(prefix):]
        require(name and ".." not in PurePosixPath(name).parts and "\\" not in name, "Invalid publication media path.")
        require(default_storage.exists(name), "A website image is missing. Replace it before publishing.")
        with default_storage.open(name, "rb") as source:
            data = source.read(10 * 1024 * 1024 + 1)
        require(len(data) <= 10 * 1024 * 1024, "A website image exceeds 10 MB.")
        from io import BytesIO
        from PIL import Image
        try:
            with Image.open(BytesIO(data)) as image:
                extension = {"PNG": ".png", "JPEG": ".jpg", "WEBP": ".webp"}.get(image.format)
                image.verify()
            require(extension, "Use PNG, JPEG or WebP publication images.")
        except (OSError, SyntaxError) as error:
            raise ValueError("A website image is invalid. Replace it before publishing.") from error
        destination = f"generated_website_revisions/{hashlib.sha256(data).hexdigest()}{extension}"
        if not default_storage.exists(destination):
            destination = default_storage.save(destination, ContentFile(data))
        replacements[url] = default_storage.url(destination)
    result["shared"]["logo"] = replacements[result["shared"]["logo"]]
    for asset in result["shared"]["media"].values():
        asset["src"] = replacements[asset["src"]]
    for section in result["sections"]:
        if "image" in section["appearance"]:
            section["appearance"]["image"] = replacements[section["appearance"]["image"]]
    return validate_document(result)


@transaction.atomic
def publish(business, actor, expected_hash):
    # Caller holds the Business row lock, shared with draft/media writes.
    website = GeneratedWebsiteDraft.objects.select_for_update().filter(business=business).first()
    require(website is not None and bool(website.document), "Save your draft before publishing.")
    document = resolved_document(business)
    require(expected_hash == document_revision(document), "The draft or business details changed. Reload and review before publishing.")
    persistable_state(business, document)
    require(document["shared"]["name"].strip(), "Add your business name before publishing.")
    require_publication_entitlement(website, len(document["languages"]["enabled"]))
    slug = website.site_slug or suggested_slug(business)
    valid_slug(slug)
    require(not GeneratedWebsiteDraft.objects.filter(site_slug=slug).exclude(pk=website.pk).exists(), "That site address is already taken. Choose another.")
    snapshot = frozen_media(public_document(document))
    revision = GeneratedWebsiteRevision.objects.create(website=website, document=snapshot, source_hash=document_revision(document), created_by=actor)
    action = "publish_changes" if website.current_publication_id else "publish"
    website.site_slug = slug
    website.publication_status = "published"
    website.published_at = timezone.now()
    website.unpublished_at = None
    website.current_publication = revision
    website.save(update_fields=["site_slug", "publication_status", "published_at", "unpublished_at", "current_publication"])
    GeneratedWebsitePublicationEvent.objects.create(website=website, revision=revision, actor=actor, action=action)
    return revision


@transaction.atomic
def unpublish(business, actor):
    website = GeneratedWebsiteDraft.objects.select_for_update().filter(business=business).first()
    require(website is not None and website.current_publication_id, "This website has not been published.")
    if website.publication_status == "unpublished":
        return
    website.publication_status = "unpublished"
    website.unpublished_at = timezone.now()
    website.save(update_fields=["publication_status", "unpublished_at"])
    GeneratedWebsitePublicationEvent.objects.create(website=website, revision=website.current_publication, actor=actor, action="unpublish")
