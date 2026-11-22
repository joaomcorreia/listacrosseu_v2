"""One-time import of claimed owner content into the existing website document."""
from copy import deepcopy
import json
from pathlib import Path
import re
from urllib.parse import unquote

from django.conf import settings
from django.core.files.storage import default_storage
from listings.claim_flow import claimed_listing_container
from listings.models import GeneratedWebsiteDraft
from .generated_engine import require
from .generated_engine_registry import LANGUAGES, language_labels
from .generated_engine_business import business_source, initial_state, shared_business_data, persistable_state, source_media

PRESETS = json.loads((Path(__file__).resolve().parents[3] / 'shared/generated-website-creation-presets.json').read_text(encoding='utf-8'))


def creation_options(business):
    source = business_source(business)
    categories = [source['category'], *source['additional_categories'], source['business_type']]
    words = set(re.findall(r'\w+', ' '.join(categories).casefold()))
    recommended = next((preset['id'] for preset in PRESETS if words.intersection(preset['category_terms'])), 'local-business-classic-v2')
    configured = business.category.recommended_template_family if business.category_id else ''
    if configured in {preset['id'] for preset in PRESETS}:
        recommended = configured
    return {'exists': GeneratedWebsiteDraft.objects.filter(business=business).exclude(document={}).exists(),
            'templates': [{'id':p['id'], 'name':p['name']} for p in PRESETS], 'recommended_preset':recommended,
            'suggested_language': source['source_language'], 'spoken_languages':source['languages'],
            'categories': categories, 'name':source['name'], 'source_summary': {'about':bool(source['about']), 'services':len(source['services']), 'faq':len(source['faq_items']), 'gallery':len(source['gallery']), 'hours':bool(source['opening_hours'])}}


def importable_media(business, source):
    result = {}
    prefix = str(settings.MEDIA_URL)
    for key, asset in source_media(source).items():
        path = unquote(asset['src'])
        if not path.startswith(prefix) or '?' in path or '#' in path or '..' in path.split('/') or '\\' in path:
            continue
        relative = path[len(prefix):]
        owner = re.match(r'generated_website_media/(\d+)/', relative)
        if owner and int(owner[1]) != business.pk:
            continue
        if default_storage.exists(relative):
            result[key] = asset
    return result


def create_website(business, payload):
    """Caller locks Business in a transaction shared by draft/publication writes."""
    record = GeneratedWebsiteDraft.objects.filter(business=business).first()
    if record and record.document:
        return False
    require(isinstance(payload, dict), 'Choose a template and primary language.')
    preset = next((p for p in PRESETS if p['id'] == payload.get('preset')), None)
    require(preset is not None, 'Choose one of the available website templates.')
    primary, enabled = payload.get('primary'), payload.get('enabled')
    require(isinstance(enabled, list) and all(isinstance(lang, str) for lang in enabled), 'Choose enabled website languages.')
    require(1 <= len(enabled) <= 4 and len(set(enabled)) == len(enabled) and set(enabled) <= LANGUAGES and primary in enabled, 'Choose a primary language and up to three additional languages.')
    source = business_source(business)
    require(bool(source['name'].strip()), 'Add your business name to your listing before creating a website.')
    require(primary == source['source_language'] or payload.get('confirm_content_language') is True, 'Confirm that the existing source text is written in your chosen primary language. Creation does not translate it.')
    state = initial_state(business)
    text = deepcopy(state['localized'][state['languages']['primary']])
    labels = language_labels(primary)
    claimed = claimed_listing_container(business).get('draft', {})
    sections = {s['type']:s for s in state['sections']}
    media = importable_media(business, source)
    # Register stable references, not copies of bytes. These selections are no
    # longer replaced when the claimed microsite's media choices change.
    pinned = {'imported-' + key: asset for key, asset in media.items()}
    for section in sections.values():
        section['media'] = ['imported-' + key for key in section['media'] if key in media]
    if 'business-logo' in media:
        state['logoMediaId'] = 'imported-business-logo'
    text['hero'].update(title=source['name'], body=source['about'][:350], action=labels['contact'])
    text['gallery']['title'] = labels['gallery']
    text['opening_hours']['title'] = labels['hours']
    text['contact'].update(title=labels['contact'], action=labels['directions'])
    text['cta'].update(title=labels['contact'], action=labels['phone'])
    if source['why'] and len([p for p in source['why'].split('\n') if p.strip()]) <= 40:
        # Owner paragraphs, without invented benefit labels or claims.
        paragraphs = [p.strip() for p in source['why'].split('\n') if p.strip()]
        sections['highlights']['itemIds'] = [f'reason-{i}' for i in range(len(paragraphs))]
        text['highlights']['items'] = {f'reason-{i}': {'title':'', 'body':p} for i,p in enumerate(paragraphs)}
        text['highlights']['body'] = ''
    supported = {'about':bool(source['about']), 'services':bool(source['services'] or source['services_text']), 'highlights':bool(source['why']), 'gallery':bool(sections['gallery']['media']), 'opening_hours':bool(source['opening_hours']), 'faq':bool(source['faq_items']), 'cta':bool(source['phone']), 'contact':bool(source['address'] or source['city'] or source['country'] or source['phone'] or source['email'] or source['website'] or source['whatsapp'])}
    aliases = {'services':'what_we_do', 'highlights':'why_choose', 'gallery':'photos', 'opening_hours':'hours'}
    for kind, present in supported.items():
        sections[kind]['enabled'] = present and source['section_enabled'].get(aliases.get(kind,kind), True)
    # Carry owned per-section backgrounds as selections, but leave microsite
    # layout/CSS/opacity tokens behind so the selected preset defines appearance.
    backgrounds = claimed.get('microsite_backgrounds', {})
    if isinstance(backgrounds, dict):
        allowed = {asset['src'] for asset in media.values()}
        for kind, section in sections.items():
            image = backgrounds.get(aliases.get(kind,kind))
            if isinstance(image,str) and image in allowed:
                section['appearance']['image'] = image
    state.update(preset=preset['id'], languages={'primary':primary, 'enabled':enabled}, sections=[{**sections[row['type']], 'variant':row['variant']} for row in preset['sections']], localized={primary:text})
    for lang in enabled:
        if lang != primary:
            state['localized'][lang] = {}  # Missing fields resolve to the untouched source.
    record, _ = GeneratedWebsiteDraft.objects.get_or_create(business=business)
    record.media = {**record.media, **pinned}
    require(len({**source_media(source), **record.media}) <= 40, 'This import exceeds the 40-image library limit. Reduce the claimed gallery before creating.')
    record.save(update_fields=['media'])
    document = {**state, 'shared':shared_business_data(business,state)}
    record.document = persistable_state(business,document)
    record.revision += 1
    record.save(update_fields=['document','revision','updated_at'])
    return True
