"""Translate the section engine contract into the existing single-field provider."""
import json

from .ai_suggestions import build_suggestion_context
from .generated_engine import require
from .generated_engine_business import business_source, persistable_state
from .generated_engine_registry import LANGUAGE_REGISTRY


def suggestion_context(business, payload):
    required = {"document", "language", "target"}
    require(isinstance(payload, dict) and required <= set(payload) <= required | {"previous_suggestion"}, "Send one document, language and text target.")
    document = payload["document"]
    persistable_state(business, document)  # Validate ownership/facts/media; never save.
    language = payload["language"]
    require(isinstance(language, str) and language in document["languages"]["enabled"], "Choose an enabled website language.")
    target = payload["target"]
    require(isinstance(target, dict) and {"sectionId", "field"} <= set(target) <= {"sectionId", "field", "itemId"}, "Invalid text target.")
    section = next((row for row in document["sections"] if row["id"] == target["sectionId"]), None)
    require(section is not None, "Unknown section.")
    kind, field = section["type"], target["field"]
    require(field in ("eyebrow", "title", "body"), "This field is not eligible for AI.")
    kind = {"highlights": "why_choose"}.get(kind, kind)
    require(kind in {"hero", "about", "services", "why_choose", "faq", "cta", "contact"}, "This section is not eligible for AI.")

    def localized(row):
        primary = document["localized"].get(document["languages"]["primary"], {}).get(row["id"], {})
        current = document["localized"].get(language, {}).get(row["id"], {})
        items = {key: {**primary.get("items", {}).get(key, {}), **current.get("items", {}).get(key, {})} for key in [*row["itemIds"], *[slide["id"] for slide in row.get("slides", []) if slide["id"] != "primary"]]}
        return {**primary, **current, "items": items}

    text = localized(section)
    if "itemId" in target and kind == "hero":
        require(target["itemId"] in [slide["id"] for slide in section.get("slides", []) if slide["id"] != "primary"], "Unknown hero slide.")
        provider_field = f"hero.{'tagline' if field == 'body' else field}"
        original = text["items"][target["itemId"]].get(field, "")
    elif "itemId" in target:
        require(target["itemId"] in section["itemIds"] and field in {"title", "body"} and kind in {"services", "faq", "why_choose"}, "Unknown or unsupported text item.")
        index = section["itemIds"].index(target["itemId"])
        role = ("question" if field == "title" else "answer") if kind == "faq" else ("name" if kind == "services" else "title") if field == "title" else "description"
        provider_field = f"{kind}.{index}.{role}"
        original = text["items"][target["itemId"]].get(field, "")
    else:
        require(kind != "faq" or field == "title", "Select an FAQ question or answer.")
        role = {"hero": "tagline", "contact": "message"}.get(kind, "text") if field == "body" else field
        provider_field = f"{kind}.{role}"
        original = text.get(field, "")
    require(len(original) <= 4000, "This field is too long for an AI suggestion.")
    context = build_suggestion_context(business=business, draft={}, field=provider_field, current_value=original, language=language, section_context={"title": text.get("title", ""), "content": text.get("body", ""), "items": text["items"]})
    if "itemId" in target:
        context["current_item"] = text["items"][target["itemId"]]
    source = business_source(business)
    context["known_business_facts"] = {key: source[key] for key in ("name", "category", "city", "country", "services", "opening_hours")}
    context["nearby_owner_content"] = {row["type"]: localized(row) for row in document["sections"] if row["type"] in {"hero", "about", "services"} and row["id"] != section["id"]}
    context["language_name"] = LANGUAGE_REGISTRY[language]["name"]
    context["max_characters"] = 180 if field in {"title", "eyebrow"} else 1600
    if "previous_suggestion" in payload:
        previous = payload["previous_suggestion"]
        require(isinstance(previous, str) and len(previous) <= context["max_characters"], "Invalid previous suggestion.")
        context["previous_suggestion"] = previous
    require(len(json.dumps(context, ensure_ascii=False)) <= 24000, "The writing context is too large. Shorten the section before requesting a suggestion.")
    return context, provider_field
