"""Compact card feeds; no full microsite serialization or per-card queries."""
import re
from collections import defaultdict

from django.db.models import Count, Q, Case, When, Value, IntegerField, Exists, OuterRef, Max
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.claim_flow import public_claimed_presentation, is_public_claimed_listing
from listings.media_urls import browser_media_url
from listings.microsite_defaults import platform_defaults
from listings.models import Country, BusinessPhysicalLocation, BusinessServiceArea
from listings.public_querysets import public_businesses, public_claimed_businesses
from listings.url_localization import public_business_slug, country_slug, city_slug, STRUCTURAL_SEGMENTS
from .serializers import requested_language


def precompute_homepage_slugs(businesses):
    """Bulk-prime public slug collision results for a serialized page."""
    from django.db.models import Q
    from django.utils.text import slugify
    from listings.models import Business
    items=list(businesses); conditions=Q()
    bases={}
    for business in items:
        base=slugify(business.name) or slugify(business.slug) or str(business.pk)
        bases[business.pk]=base
        if business.pk and business.city_id:
            conditions |= Q(country_id=business.country_id, city_id=business.city_id, slug__startswith=base)
    candidates=Business.objects.filter(conditions).only("id","name","slug","country_id","city_id") if conditions else Business.objects.none()
    grouped={}
    for row in candidates:
        grouped.setdefault((row.country_id,row.city_id),[]).append(row)
    for business in items:
        base=bases[business.pk]
        collision=any(row.id != business.pk and (slugify(row.name) or slugify(row.slug)) == base for row in grouped.get((business.country_id,business.city_id),[]))
        setattr(business,"_homepage_public_slug", business.slug if collision and business.slug else base)


def homepage_slug(business):
    cached = getattr(business, '_homepage_public_slug', None)
    return cached if cached is not None else public_business_slug(business)


def homepage_path(business, language):
    if not business.city_id or not business.country_id:
        segment = STRUCTURAL_SEGMENTS.get(language, STRUCTURAL_SEGMENTS['en'])['business']
        return f"/{language}/{segment}/{business.slug}"
    return f"/{language}/{country_slug(business.country, language)}/{city_slug(business.city, language)}/{homepage_slug(business)}"


def identity(obj, language):
    if obj is None:
        return None
    names = obj.localized_names if isinstance(obj.localized_names, dict) else {}
    slugs = obj.localized_slugs if isinstance(obj.localized_slugs, dict) else {}
    return {'id': obj.pk, 'name': obj.name, 'slug': obj.slug,
            'localized_name': names.get(language) or obj.name,
            'localized_slug': slugs.get(language) or obj.slug}


def color(value, fallback):
    return value if isinstance(value, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', value) else fallback


def card_appearance(data, section, defaults):
    selected = (data.get('microsite_appearance') or {}).get(section) or {}
    platform = defaults.get(section, {})
    selected_color = color(selected.get('background_color'), '')
    image = selected.get('background_image') or (data.get('microsite_backgrounds') or {}).get(section)
    image = image or ('' if selected_color else data.get('background_image')) or ('' if selected_color else platform.get('background_image'))
    image = image or ('/images/eu-map-default-background.png' if section == 'business' else '')
    opacity = selected.get('overlay_opacity')
    if opacity is None:
        opacity = platform.get('overlay_opacity', data.get('overlay_opacity', .72))
    return {'background_image': browser_media_url(image),
            'background_color': color(selected.get('background_color'), color(platform.get('background_color'), '#0F172A')),
            'overlay_color': color(selected.get('overlay_color'), color(platform.get('overlay_color'), color(data.get('overlay_color'), '#0F172A'))),
            'overlay_opacity': max(0, min(1, float(opacity))),
            'border_color': color(selected.get('border_color'), color(platform.get('border_color'), color(data.get('accent_color'), '#2563EB')))}


def serialize_card(business, language, defaults, country_context=None):
    published = public_claimed_presentation(business) or {}
    sidebar = business.premium_sidebar if isinstance(business.premium_sidebar, dict) else {}
    dashboard = sidebar.get('_dashboard') or {}
    # Whitelist only public card fields. The ordinary listing URL/detail API
    # remains the source for full descriptions and address/profile content.
    keys = ('name', 'phone', 'website',
            'contact_email', 'whatsapp_number', 'image_url', 'background_image', 'accent_color',
            'overlay_color', 'overlay_opacity', 'card_text_color', 'microsite_backgrounds', 'microsite_appearance')
    data = {key: published.get(key, getattr(business, key, '')) for key in keys}
    data['logo_url'] = browser_media_url(published.get('logo_url', business.logo_file.url if business.logo_file else business.logo_url))
    visibility = published.get('visibility') if published else dashboard.get('visibility', {})
    visibility = visibility if isinstance(visibility, dict) else {}
    for key in ('phone', 'website'):
        if visibility.get(key, True) is False:
            data[key] = ''
    if not visibility.get('email', False): data['contact_email'] = ''
    if not visibility.get('whatsapp', False): data['whatsapp_number'] = ''
    data.update(id=business.pk, slug=business.slug, public_slug=homepage_slug(business),
                canonical_path=homepage_path(business, language), tier=business.tier,
                claimed_listing_published=is_public_claimed_listing(business),
                category=identity(business.category, language),
                country=identity(business.country, language) if visibility.get('country', True) else None,
                city=identity(business.city, language) if visibility.get('city', True) else None)
    if business.town_id:
        data['town'] = {'id': business.town_id, 'name': business.town.name, 'slug': business.town.slug}
    if business.tier == 'claimed':
        data['card_appearance'] = {section: card_appearance(data, section, defaults) for section in ('business', 'contact')}
    for key in ('microsite_backgrounds', 'microsite_appearance', 'background_image', 'overlay_color', 'overlay_opacity'):
        data.pop(key, None)
    if business.tier == 'free':
        # Match the established unclaimed public-field policy exactly.
        for key in ('website', 'phone', 'contact_email',
                    'whatsapp_number', 'logo_url', 'image_url', 'accent_color'):
            data[key] = ''
        service = next((item for item in getattr(business, '_homepage_services', []) if item.country_id == country_context), None)
        if service:
            data['location_context'] = {'type': 'service_area', 'label': service.city.name if service.city_id else service.country.name}
    return data


def cards(queryset):
    result = list(queryset.select_related('country', 'city__country', 'town__city__country', 'category'))
    precompute_homepage_slugs(result)
    return result


class HomepageCardsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        language = requested_language({'request': request})
        queryset = public_claimed_businesses().exclude(country_id=None)
        counts = list(queryset.order_by().values('country_id').annotate(total=Count('pk', distinct=True)))
        countries = Country.objects.in_bulk([row['country_id'] for row in counts])
        counts.sort(key=lambda row: (-row['total'], identity(countries[row['country_id']], language)['localized_name'].casefold(), row['country_id']))
        selected = counts[:6]
        # Preserve Python Unicode casefold ordering exactly. Stream only ranking
        # metadata, keeping 12 identifiers per country, not full microsite rows.
        winners = defaultdict(list)
        for pk, country_id, name in queryset.filter(country_id__in=[row['country_id'] for row in selected]).order_by().values_list('pk', 'country_id', 'name').iterator(chunk_size=1000):
            bucket = winners[country_id]
            bucket.append((name.casefold(), pk))
            bucket.sort()
            del bucket[12:]
        items = cards(queryset.filter(pk__in=[pk for bucket in winners.values() for _, pk in bucket]))
        defaults = platform_defaults()
        grouped = defaultdict(list)
        for business in items:
            grouped[business.country_id].append(business)
        return Response({'total': sum(row['total'] for row in counts), 'country_count': len(counts), 'groups': [
            {'country': identity(countries[row['country_id']], language), 'count': row['total'],
             'businesses': [serialize_card(b, language, defaults) for b in sorted(grouped[row['country_id']], key=lambda b: (b.name.casefold(), b.id))]}
            for row in selected]})


class HomepageDiscoveryView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        language = requested_language({'request': request})
        try:
            limit = max(1, min(10, int(request.query_params.get('limit', 10))))
            max_countries = max(1, min(10, int(request.query_params.get('max_countries', 10))))
        except ValueError:
            return Response({'detail': 'Invalid bounds'}, status=400)
        base = public_businesses().filter(tier='free')
        countries = list(Country.objects.filter(businesses__in=public_businesses()).distinct().order_by('name')[:max_countries])
        # Bounded country queries preserve secondary physical/service-area matches
        # and ordering from the existing country search. Serialization is one batch.
        groups, ids = [], set()
        for country in countries:
            selected = list(base.annotate(
                has_physical=Exists(BusinessPhysicalLocation.objects.filter(business_id=OuterRef('pk'), country=country)),
                has_service=Exists(BusinessServiceArea.objects.filter(business_id=OuterRef('pk'), country=country)))
                .filter(Q(country=country) | Q(has_physical=True) | Q(has_service=True))
                .annotate(location_order=Case(When(Q(country=country) | Q(has_physical=True), then=Value(0)), default=Value(1), output_field=IntegerField()))
                .annotate(claimed_published_at=Max('businessclaimrequest__verified_at',filter=Q(businessclaimrequest__status='verified')))
                .order_by('location_order', '-claimed_published_at', '-created_at', 'name', 'id').values_list('pk', flat=True).distinct()[:limit])
            groups.append((country, selected)); ids.update(selected)
        objects = {item.pk: item for item in cards(base.filter(pk__in=ids))}
        for obj in objects.values(): obj._homepage_services = []
        for service in BusinessServiceArea.objects.filter(business_id__in=ids).select_related('city', 'country'):
            objects[service.business_id]._homepage_services.append(service)
        defaults = platform_defaults()
        return Response({'groups': [{'country': identity(country, language),
            'businesses': [serialize_card(objects[pk], language, defaults, country.pk) for pk in dict.fromkeys(selected) if pk in objects]}
            for country, selected in groups]})
