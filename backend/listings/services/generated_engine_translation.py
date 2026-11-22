"""Independent, explicit source translations. No work on reads or publication."""
from copy import deepcopy
import json

from .generated_engine import require
from .generated_engine_registry import normalize_language
from .generated_engine_business import document_revision, resolved_document, persistable_state


def text_fields(document, language):
    result = {}
    for section_id, text in document.get('localized', {}).get(language, {}).items():
        for field, value in text.items():
            if field == 'items':
                for item_id, item in value.items():
                    for name, content in item.items():
                        result[json.dumps([section_id, 'items', item_id, name], ensure_ascii=False, separators=(',', ':'))] = content
            else:
                result[json.dumps([section_id, field], ensure_ascii=False, separators=(',', ':'))] = value
    for key, value in document.get('seo', {}).get(language, {}).items():
        result[json.dumps(['seo', key], separators=(',', ':'))] = value
    return result


def translation_context(business, payload, revision):
    require(isinstance(payload, dict) and set(payload) == {'language'}, 'Choose a target website language.')
    document = resolved_document(business)
    require(revision == document_revision(document), 'Save or reload the current draft before translating.')
    language = normalize_language(payload['language'])
    source = document['languages']['primary']
    require(language in document['languages']['enabled'] and language != source, 'Choose an enabled target language, not the source.')
    require(bool(getattr(business, 'pk', None)), 'Save the business first.')
    target = text_fields(document, language)
    missing = {key: value for key, value in text_fields(document, source).items()
               if isinstance(value, str) and value.strip() and not target.get(key, '').strip()}
    # Bounded provider responses; the editor continues with the next saved batch.
    fields, size = {}, 0
    for key, value in missing.items():
        if fields and size + len(value) > 6000:
            break
        fields[key] = value
        size += len(value)
    return {'source_language': source, 'language': language, 'business_name': document['shared']['name'], 'fields': fields}, len(missing) - len(fields)


def apply_translation(business, document, language, fields):
    language = normalize_language(language)
    require(language in document["languages"]["enabled"] and language != document["languages"]["primary"], "Choose an enabled target language.")
    result = deepcopy(document)
    target = result['localized'].setdefault(language, {})
    meta = result.setdefault('translationMeta', {}).setdefault(language, {})
    for key, value in fields.items():
        path = json.loads(key)
        if path[0] == 'seo':
            destination = result.setdefault('seo', {}).setdefault(language, {})
        else:
            destination = target
            for part in path[:-1]:
                destination = destination.setdefault(part, {})
        require(not destination.get(path[-1], '').strip(), 'Translation changed while generating; reload.')
        destination[path[-1]] = value
        meta[key] = 'generated'
    return persistable_state(business, result)
