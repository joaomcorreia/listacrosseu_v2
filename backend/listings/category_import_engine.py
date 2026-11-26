"""Private proposal import and explicit approval for the directory taxonomy."""
import csv
import hashlib
import io
import json
import re
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from .category_suggestions import category_term_variants, normalize_category_term
from .models import (
    Category, CategoryAlias, CategoryClassificationReference, CategoryImportAlias,
    CategoryImportAudit, CategoryImportBatch, CategoryImportCandidate,
)

MAX_IMPORT_BYTES = 5 * 1024 * 1024
VISIBILITIES = {key for key, _label in Category.VISIBILITY_MODE_CHOICES}
SECTION_PARENT_SUGGESTIONS = {
    "A": "Agriculture",
    "C": "Manufacturing & Industrial",
    "D": "Renewable Energy",
    "E": "Environmental Services",
    "F": "Construction",
    "G": "Shopping & Retail",
    "H": "Transportation",
    "I": "Food & Beverage",
    "J": "Information Technology",
    "L": "Real Estate Agencies",
    "M": "Professional Services",
    "N": "Business Services",
    "P": "Education & Training",
    "Q": "Health & Medical",
    "R": "Arts & Entertainment",
    "S": "Personal Services",
}


def decode_import(upload):
    raw = upload.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise ValueError("Import file exceeds the 5 MB limit.")
    try:
        decoded = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("Import file must be UTF-8 encoded.") from exc
    if upload.name.lower().endswith(".json"):
        payload = json.loads(decoded)
        if isinstance(payload, list):
            meta, rows, aliases = {}, payload, []
        elif isinstance(payload, dict):
            meta, rows, aliases = payload.get("metadata", {}), payload.get("candidates", []), payload.get("aliases", [])
        else:
            raise ValueError("JSON must contain a candidate list or an object with candidates.")
    elif upload.name.lower().endswith(".csv"):
        reader = csv.DictReader(io.StringIO(decoded))
        if not reader.fieldnames:
            raise ValueError("CSV requires a header row.")
        meta, rows, aliases = {}, list(reader), []
    else:
        raise ValueError("Use a .csv or .json file.")
    if not isinstance(rows, list) or not isinstance(aliases, list):
        raise ValueError("Candidates and aliases must be lists.")
    if not rows and not aliases:
        raise ValueError("The import contains no category or alias proposals.")
    return raw, meta if isinstance(meta, dict) else {}, rows, aliases


def normalize_record(row):
    if not isinstance(row, dict):
        raise ValueError("Each candidate must be an object/CSV row.")
    name = str(row.get("proposed_name", row.get("proposed_canonical_name", row.get("name", ""))) or "").strip()
    raw_slug = str(row.get("proposed_slug", row.get("slug", "")) or "").strip()
    slug = slugify(raw_slug) if raw_slug else slugify(name)
    if not name:
        raise ValueError("proposed_name is required.")
    if len(name) > 200 or len(slug) > 200:
        raise ValueError("Name or slug exceeds the 200 character limit.")
    if not slug:
        raise ValueError("Candidate needs a canonical slug.")
    if raw_slug and raw_slug != slug:
        raise ValueError(f"Slug '{raw_slug}' is not canonical; use '{slug}'.")
    visibility = str(row.get("proposed_visibility", "normal") or "normal").strip()
    if visibility == "not_public_until_approved":
        # This inventory's publication instruction is embodied by pending
        # proposal status, not by a Category visibility mode.
        visibility = "normal"
    if visibility not in VISIBILITIES:
        raise ValueError(f"Unsupported visibility mode: {visibility}.")
    names = _json_field(row.get("localized_names", {}), dict, "localized_names")
    slugs = _json_field(row.get("localized_slugs", {}), dict, "localized_slugs")
    refs = _references(row)
    aliases = _json_field(row.get("aliases", []), list, "aliases")
    key = str(row.get("candidate_key") or row.get("external_identifier") or slug).strip()
    if len(key) > 180:
        raise ValueError("candidate_key must be at most 180 characters.")
    return {
        "candidate_key": key, "proposed_name": name, "proposed_slug": slug,
        "description": str(row.get("description") or "").strip(),
        "industry_section_code": str(row.get("industry_section_code", "") or "").strip()[:20],
        "industry_section": str(row.get("industry_section", "") or "").strip()[:150],
        "parent_name": str(row.get("parent_name", row.get("parent_source_name", "")) or "").strip(),
        "parent_slug": slugify(str(row.get("parent_slug") or "")),
        "parent_candidate_key": str(row.get("parent_candidate_key") or "").strip(),
        "localized_names": names, "localized_slugs": slugs,
        "classification_references": refs, "proposed_visibility": visibility,
        "restricted_review_required": _truthy(row.get("restricted_review_required", row.get("restricted", False))),
        "aliases": aliases,
    }


def _json_field(value, expected, name):
    if isinstance(value, str):
        try:
            value = json.loads(value) if value.strip() else expected()
        except ValueError as exc:
            raise ValueError(f"{name} must be valid JSON.") from exc
    if not isinstance(value, expected):
        raise ValueError(f"{name} must be a {expected.__name__}.")
    if expected is dict:
        for language, label in value.items():
            if not re.fullmatch(r"[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*", str(language)) or not isinstance(label, str) or not label.strip():
                raise ValueError(f"{name} must use valid language keys and non-empty text values.")
    if name == "localized_slugs":
        for language, localized_slug in value.items():
            if not slugify(str(localized_slug)) or slugify(str(localized_slug)) != str(localized_slug):
                raise ValueError("localized_slugs must contain canonical slugs.")
    return value


def _truthy(value):
    return value is True or str(value).strip().casefold() in {"1", "true", "yes", "restricted"}


def _match_variants(term):
    normalized = normalize_category_term(term)
    if not normalized:
        return set()
    if len(normalized.split()) > 6:
        return {normalized}
    return category_term_variants(normalized)


def _add_category_terms(index, category):
    terms = [category.name, category.slug]
    for localized in (category.localized_names, category.localized_slugs):
        if isinstance(localized, dict):
            terms.extend(localized.values())
    for term in terms:
        for variant in _match_variants(term):
            index.setdefault(variant, category)


def _build_term_index():
    categories = list(Category.objects.all().only("id", "name", "slug", "localized_names", "localized_slugs"))
    canonical_terms = {}
    for category in categories:
        _add_category_terms(canonical_terms, category)
    alias_terms = {}
    for alias in CategoryAlias.objects.select_related("category").all():
        for variant in _match_variants(alias.normalized_term):
            alias_terms.setdefault(variant, alias)
    return categories, canonical_terms, alias_terms


def _find_category_term(term, canonical_terms, alias_terms):
    variants = _match_variants(term)
    existing = next((canonical_terms[variant] for variant in variants if variant in canonical_terms), None)
    if existing is not None:
        return existing
    alias = next((alias_terms[variant] for variant in variants if variant in alias_terms), None)
    return alias.category if alias else None


def _references(row):
    refs = row.get("classification_references", row.get("external_references", []))
    if isinstance(refs, str):
        refs = json.loads(refs) if refs.strip() else []
    if not refs and (row.get("external_source") or row.get("external_identifier")):
        refs = [{
            "scheme": row.get("external_source", ""), "code": row.get("external_identifier", ""),
            "version": row.get("external_version", ""), "label": row.get("source_label", ""),
            "source_url": row.get("source_url", ""), "attribution": row.get("attribution", ""),
            "reference_status": row.get("reference_status", "resolved"),
        }]
    if not isinstance(refs, list):
        raise ValueError("classification_references must be a list.")
    cleaned = []
    for ref in refs:
        if not isinstance(ref, dict) or not ref.get("scheme") or not ref.get("code"):
            raise ValueError("Each external reference requires scheme and code.")
        if not ref.get("version"):
            raise ValueError("Each external reference requires a source version.")
        if str(ref.get("reference_status", "resolved")).casefold() in {"unresolved", "quarantined", "pending"}:
            raise ValueError("Unresolved or quarantined external references cannot be staged for import.")
        item = {key: str(value or "").strip() for key, value in ref.items()}
        if len(item["scheme"]) > 50 or len(item["code"]) > 255 or len(item.get("version", "")) > 80 or len(item.get("label", "")) > 500 or len(item.get("source_url", "")) > 500:
            raise ValueError("External reference fields exceed their supported lengths.")
        if item.get("source_url"):
            try:
                URLValidator()(item["source_url"])
            except ValidationError as exc:
                raise ValueError("External reference source_url must be a valid URL.") from exc
        cleaned.append(item)
    return cleaned


def validate_records(rows, metadata=None):
    """Pure preview validation: no database writes."""
    normalized, errors, warnings = [], [], []
    seen_keys, seen_slugs, seen_names = set(), set(), set()
    categories, canonical_terms, alias_terms = _build_term_index()
    category_slugs = {category.slug: category for category in categories}
    classification_keys = set(CategoryClassificationReference.objects.values_list("scheme", "code"))
    for index, raw in enumerate(rows, 1):
        try:
            row = normalize_record(raw)
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            errors.append(f"Row {index}: {exc}")
            continue
        normalized.append(row)
        if row["candidate_key"] in seen_keys:
            errors.append(f"Row {index}: duplicate candidate key '{row['candidate_key']}'.")
        seen_keys.add(row["candidate_key"])
        if row["proposed_slug"] in seen_slugs:
            errors.append(f"Row {index}: duplicate candidate slug '{row['proposed_slug']}'.")
        seen_slugs.add(row["proposed_slug"])
        key_name = normalize_category_term(row["proposed_name"])
        if key_name in seen_names:
            errors.append(f"Row {index}: duplicate normalized candidate name '{row['proposed_name']}'.")
        seen_names.add(key_name)
        existing_slug = category_slugs.get(row["proposed_slug"])
        if existing_slug:
            warnings.append(f"Row {index}: slug is already used by category {existing_slug.pk} ({existing_slug.name}); candidate remains pending.")
        existing = _find_category_term(row["proposed_name"], canonical_terms, alias_terms)
        if existing:
            warnings.append(f"Row {index}: name may match category {existing.pk} ({existing.name}); review as a reference or reject, do not merge.")
        for ref in row["classification_references"]:
            if (ref["scheme"], ref["code"]) in classification_keys:
                warnings.append(f"Row {index}: external reference {ref['scheme']}:{ref['code']} is already mapped.")
        if row["proposed_visibility"] != "normal" or row["restricted_review_required"]:
            warnings.append(f"Row {index}: restricted visibility requires explicit restricted review approval.")
        for alias in row["aliases"]:
            term = alias if isinstance(alias, str) else alias.get("term", "") if isinstance(alias, dict) else ""
            normalized_alias = normalize_category_term(term)
            if not normalized_alias:
                errors.append(f"Row {index}: alias must contain a non-empty term.")
            else:
                alias_collision = alias_terms.get(normalized_alias)
                if alias_collision:
                    warnings.append(f"Row {index}: alias '{term}' already belongs to category {alias_collision.category_id}.")
                else:
                    alias_category = _find_category_term(term, canonical_terms, alias_terms)
                    if alias_category:
                        warnings.append(f"Row {index}: alias '{term}' matches canonical category {alias_category.pk} ({alias_category.name}).")

    keys = {row["candidate_key"] for row in normalized}
    existing_parent_names = {normalize_category_term(category.name) for category in categories}
    parents = {}
    for index, row in enumerate(normalized, 1):
        pkey = row["parent_candidate_key"]
        if pkey and pkey not in keys:
            errors.append(f"Candidate {row['candidate_key']}: parent_candidate_key '{pkey}' is not in this import.")
        if not pkey and row["parent_name"] and normalize_category_term(row["parent_name"]) not in existing_parent_names and row["parent_slug"] not in category_slugs:
            warnings.append(f"Candidate {row['candidate_key']}: parent '{row['parent_name']}' must be reviewed and resolved before approval.")
        # Parent labels from external source datasets are not canonical parent
        # IDs. Never auto-link by label; require an explicit candidate key or
        # staff-selected existing parent to avoid accidental/self cycles.
        parents[row["candidate_key"]] = pkey
    for key in parents:
        trail, current = set(), key
        while current:
            if current in trail:
                errors.append(f"Hierarchy cycle detected involving '{current}'.")
                break
            trail.add(current)
            current = parents.get(current, "")
    has_refs = any(row["classification_references"] for row in normalized)
    batch_attribution = str((metadata or {}).get("attribution") or "").strip()
    if has_refs and not batch_attribution and any(not ref.get("attribution") for row in normalized for ref in row["classification_references"]):
        errors.append("External classification references require source attribution in the file or import metadata.")
    return {"rows": normalized, "errors": list(dict.fromkeys(errors)), "warnings": list(dict.fromkeys(warnings)), "candidate_count": len(normalized)}


@transaction.atomic
def stage_import(*, actor, raw, metadata, rows, alias_rows):
    source_name = str(metadata.get("source_name") or "").strip()
    if not source_name:
        raise ValidationError("Source name is required for import history.")
    if len(source_name) > 120:
        raise ValidationError("Source name must be at most 120 characters.")
    source_url = str(metadata.get("source_url") or "").strip()
    if source_url:
        try:
            URLValidator()(source_url)
        except ValidationError as exc:
            raise ValidationError("Source URL must be valid.") from exc
    preview = validate_records(rows, metadata=metadata)
    if preview["errors"]:
        raise ValidationError(preview["errors"])
    digest = hashlib.sha256(raw).hexdigest()
    batch, created = CategoryImportBatch.objects.get_or_create(
        source_name=source_name,
        source_version=str(metadata.get("source_version") or metadata.get("version") or "")[:80],
        content_sha256=digest,
        defaults={"attribution": str(metadata.get("attribution") or ""), "source_url": str(metadata.get("source_url") or ""), "created_by": actor},
    )
    if not created:
        return batch, False
    candidates = {}
    parent_suggestion_names = set(SECTION_PARENT_SUGGESTIONS.values())
    parent_suggestions = {category.name: category for category in Category.objects.filter(name__in=parent_suggestion_names).order_by("id")}
    for row in preview["rows"]:
        suggested_parent = parent_suggestions.get(SECTION_PARENT_SUGGESTIONS.get(row["industry_section_code"], ""))
        candidate = CategoryImportCandidate.objects.create(
            batch=batch, candidate_key=row["candidate_key"], proposed_name=row["proposed_name"],
            proposed_slug=row["proposed_slug"], description=row["description"],
            industry_section_code=row["industry_section_code"], industry_section=row["industry_section"],
            parent_name=row["parent_name"], suggested_parent_category=suggested_parent,
            parent_slug=row["parent_slug"], localized_names=row["localized_names"], localized_slugs=row["localized_slugs"],
            classification_references=row["classification_references"], proposed_visibility=row["proposed_visibility"],
            restricted_review_required=row["restricted_review_required"],
        )
        candidates[row["candidate_key"]] = candidate
    for row in preview["rows"]:
        parent_key = row["parent_candidate_key"]
        if parent_key:
            candidate = candidates[row["candidate_key"]]
            candidate.parent_candidate = candidates[parent_key]
            candidate.save(update_fields=["parent_candidate"])
        for alias in row["aliases"]:
            _stage_alias(batch, candidate, alias)
    for alias in alias_rows:
        target = None
        if isinstance(alias, dict) and alias.get("candidate_key"):
            target = candidates.get(str(alias["candidate_key"]))
            if target is None:
                raise ValueError(f"Alias references unknown candidate '{alias['candidate_key']}'.")
        if isinstance(alias, dict) and alias.get("target_category_id"):
            target_category = Category.objects.filter(pk=alias["target_category_id"]).first()
            if target_category is None:
                raise ValueError("Alias target_category_id does not identify a category.")
        else:
            target_category = None
        _stage_alias(batch, target, alias, target_category)
    CategoryImportAudit.objects.create(batch=batch, actor=actor, action="staged", details={"candidates": len(candidates), "aliases": batch.aliases.count(), "sha256": digest})
    return batch, True


def _stage_alias(batch, candidate, alias, target_category=None):
    if isinstance(alias, str):
        term, language = alias, ""
    elif isinstance(alias, dict):
        term, language = alias.get("term", ""), alias.get("language_code", alias.get("language", ""))
    else:
        raise ValueError("Alias must be text or an object with term and language_code.")
    term = str(term or "").strip()
    if not term or len(term) > 200:
        raise ValueError("Alias term is required and must be at most 200 characters.")
    language = str(language or "").strip()
    if len(language) > 12 or (language and not re.fullmatch(r"[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*", language)):
        raise ValueError("Alias language_code must be a valid short language tag.")
    CategoryImportAlias.objects.create(batch=batch, candidate=candidate, target_category=target_category, term=term, language_code=language)


def _resolve_parent(candidate):
    if candidate.parent_category_id:
        return candidate.parent_category
    if candidate.parent_candidate_id:
        parent_candidate = CategoryImportCandidate.objects.get(pk=candidate.parent_candidate_id)
        if not parent_candidate.imported_category_id:
            raise ValidationError(f"Parent candidate '{parent_candidate.proposed_name}' must be approved first.")
        return parent_candidate.imported_category
    if candidate.parent_slug:
        parent = Category.objects.filter(slug=candidate.parent_slug).first()
        if parent:
            return parent
        raise ValidationError(f"Parent slug '{candidate.parent_slug}' was not found. Select a parent category before approval.")
    if candidate.parent_name:
        # Source hierarchy is advisory. Staff may approve a valid category
        # without manually building a parent tree; an explicit selected parent
        # remains honored above.
        return None
    return None


@transaction.atomic
def approve_candidates(*, queryset, actor):
    approved = []
    pending = list(queryset.select_for_update().filter(status="pending").select_related("batch", "parent_candidate", "existing_category"))
    by_id = {obj.pk: obj for obj in pending}
    pending.sort(key=lambda obj: _depth(obj, by_id))
    _categories, canonical_terms, alias_terms = _build_term_index()
    for candidate in pending:
        if (candidate.restricted_review_required or candidate.proposed_visibility != "normal") and not candidate.restricted_review_approved:
            raise ValidationError(f"'{candidate.proposed_name}' requires explicit restricted-category review approval.")
        if candidate.existing_category_id:
            category = candidate.existing_category
        else:
            if Category.objects.filter(slug=candidate.proposed_slug).exists():
                raise ValidationError(f"Slug '{candidate.proposed_slug}' is already in use; edit this proposal before approval.")
            if _find_category_term(candidate.proposed_name, canonical_terms, alias_terms):
                raise ValidationError(f"'{candidate.proposed_name}' collides with an existing category or alias; map it to an existing category or reject it.")
            parent = _resolve_parent(candidate)
            category = Category(
                name=candidate.proposed_name, slug=candidate.proposed_slug, description=candidate.description,
                parent=parent, localized_names=candidate.localized_names, localized_slugs=candidate.localized_slugs,
                visibility_mode=candidate.proposed_visibility, is_public=True,
            )
            category.full_clean()
            category.save()
            _add_category_terms(canonical_terms, category)
        for ref in candidate.classification_references:
            CategoryClassificationReference.objects.get_or_create(
                category=category, scheme=ref["scheme"], code=ref["code"],
                defaults={"label": ref.get("label", ""), "level": ref.get("level", ""), "source_url": ref.get("source_url", "") or candidate.batch.source_url, "source_version": ref.get("version", ""), "attribution": ref.get("attribution", "") or candidate.batch.attribution},
            )
        candidate.imported_category = category
        candidate.status = "imported"
        candidate.reviewed_by = actor
        candidate.reviewed_at = timezone.now()
        candidate.save(update_fields=("imported_category", "status", "reviewed_by", "reviewed_at"))
        CategoryImportAudit.objects.create(batch=candidate.batch, actor=actor, action="category_approved", details={"candidate_id": candidate.pk, "category_id": category.pk})
        approved.append(candidate)
    for batch_id in {candidate.batch_id for candidate in pending}:
        refresh_batch_status(CategoryImportBatch.objects.get(pk=batch_id))
    return approved


def _depth(candidate, pending_by_id):
    depth, parent, visited = 0, candidate.parent_candidate_id, set()
    while parent and parent in pending_by_id and parent not in visited:
        visited.add(parent)
        depth += 1
        parent = pending_by_id[parent].parent_candidate_id
    return depth


class _DryRunRollback(Exception):
    pass


def dry_run_approval(*, queryset, actor):
    """Exercise the exact approval path, then roll every write back."""
    candidate_ids = list(queryset.filter(status="pending").values_list("pk", flat=True))
    if not candidate_ids:
        raise ValidationError("Select at least one pending candidate.")
    try:
        with transaction.atomic():
            approve_candidates(queryset=CategoryImportCandidate.objects.filter(pk__in=candidate_ids), actor=actor)
            raise _DryRunRollback
    except _DryRunRollback:
        return len(candidate_ids)


@transaction.atomic
def approve_aliases(*, queryset, actor):
    imported = []
    for proposal in queryset.select_for_update().filter(status="pending").select_related("candidate", "target_category", "batch"):
        category = proposal.target_category or (proposal.candidate.imported_category if proposal.candidate_id else None)
        if category is None:
            raise ValidationError(f"Alias '{proposal.term}' needs an approved target category.")
        normalized = normalize_category_term(proposal.term)
        if not normalized:
            raise ValidationError("Alias normalizes to an empty value.")
        existing = CategoryAlias.objects.filter(normalized_term=normalized).first()
        if existing and existing.category_id != category.pk:
            raise ValidationError(f"Alias '{proposal.term}' already points to category {existing.category_id}.")
        if not existing:
            CategoryAlias.objects.create(category=category, term=proposal.term, language_code=proposal.language_code)
        proposal.status = "imported"
        proposal.target_category = category
        proposal.reviewed_by = actor
        proposal.reviewed_at = timezone.now()
        proposal.save(update_fields=("status", "target_category", "reviewed_by", "reviewed_at"))
        CategoryImportAudit.objects.create(batch=proposal.batch, actor=actor, action="alias_approved", details={"alias_id": proposal.pk, "category_id": category.pk})
        imported.append(proposal)
    for batch_id in {proposal.batch_id for proposal in imported}:
        refresh_batch_status(CategoryImportBatch.objects.get(pk=batch_id))
    return imported


def refresh_batch_status(batch):
    pending_candidates = batch.candidates.filter(status="pending").exists()
    pending_aliases = batch.aliases.filter(status="pending").exists()
    new_status = "review" if pending_candidates or pending_aliases else "completed"
    if batch.status != new_status:
        batch.status = new_status
        batch.completed_at = None if new_status == "review" else timezone.now()
        batch.save(update_fields=("status", "completed_at"))
