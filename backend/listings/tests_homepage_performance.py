import hashlib
import tempfile
from io import BytesIO
from pathlib import Path

from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from PIL import Image

from listings.api.homepage import card_appearance, serialize_card
from listings.api.serializers import BusinessSerializer
from listings.microsite_defaults import platform_defaults
from listings.models import Business, Category, City, Country, BusinessPhysicalLocation, BusinessServiceArea


class HomepageFeedTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name='Belgium', slug='be', code='BE', localized_names={'pt': 'Bélgica'}, localized_slugs={'pt': 'belgica'})
        self.city = City.objects.create(name='Antwerp', slug='antwerp', country=self.country)
        self.category = Category.objects.create(name='Restaurant', slug='restaurant', is_public=True)

    def business(self, name='Demo', **kwargs):
        return Business.objects.create(name=name, slug=f'demo-{Business.objects.count()}', country=self.country, city=self.city,
            category=self.category, tier=kwargs.pop('tier', 'claimed'), is_published=True, **kwargs)

    def feed(self):
        return self.client.get('/api/listings/businesses/homepage-claimed/', {'lang': 'pt'})

    def test_compact_published_fields_and_visibility_match_general_serializer(self):
        published={'name':'Published name','description':'Public description','phone':'1234', 'website':'https://example.org',
            'background_image':'/media/business_backgrounds/image.jpg','visibility':{'phone':False,'country':False,'email':True},
            'contact_email':'public@example.org'}
        business=self.business(premium_sidebar={'_claimed_listing':{'published':published,'draft':{'name':'PRIVATE DRAFT'}},'huge':'x'*10000})
        general=BusinessSerializer(business).data
        response=self.feed();self.assertEqual(response.status_code,200)
        card=response.json()['groups'][0]['businesses'][0]
        for key in ('name','phone','contact_email','website','country','claimed_listing_published','public_slug'):
            self.assertEqual(card[key],general[key],key)
        self.assertNotIn('premium_sidebar',card);self.assertNotIn('microsite_defaults',card)
        self.assertNotIn('description',card);self.assertNotIn('address',card)
        self.assertNotIn('PRIVATE DRAFT',response.content.decode())
        self.assertEqual(card['card_appearance']['business']['background_image'],published['background_image'])
        self.assertEqual(response.json()['groups'][0]['country']['localized_slug'],'belgica')
        self.assertLess(len(response.content),4000)

    def test_bound_unicode_order_totals_and_exclusions(self):
        names=['zebra','Apple','apple','Äther','Água']+[f'Business {i}' for i in range(20)]
        created=[self.business(name) for name in names]
        self.business('Hidden',moderation_visibility='search_only')
        self.business('Prohibited',moderation_visibility='prohibited')
        uncategorized=Category.objects.create(name='Uncategorized',slug='uncategorized')
        legacy=self.business('Uncategorized');legacy.category=uncategorized;legacy.save(update_fields=['category'])
        created.append(legacy)
        data=self.feed().json()
        self.assertEqual(data['total'],len(names)+1)
        self.assertEqual([b['id'] for b in data['groups'][0]['businesses']], [b.pk for b in sorted(created,key=lambda b:(b.name.casefold(),b.pk))[:12]])

    def test_only_six_country_groups_with_authoritative_totals(self):
        for index in range(8):
            country=Country.objects.create(name=f'Country {index}',slug=f'country-{index}')
            city=City.objects.create(name='Town',slug='town',country=country)
            Business.objects.create(name='Shop',slug=f'shop-{index}',country=country,city=city,category=self.category,tier='claimed',is_published=True)
        data=self.feed().json()
        self.assertEqual(len(data['groups']),6)
        self.assertEqual(data['country_count'],8);self.assertEqual(data['total'],8)

    def test_query_count_does_not_grow_per_card(self):
        self.business();platform_defaults()
        with CaptureQueriesContext(connection) as small:
            self.assertEqual(self.feed().status_code,200)
        for i in range(30): self.business(f'Large {i}')
        with CaptureQueriesContext(connection) as large:
            self.assertEqual(self.feed().status_code,200)
        self.assertEqual(len(large),len(small))
        self.assertLessEqual(len(large),7)

    def test_discovery_keeps_secondary_locations_without_duplicate_slots(self):
        other=Country.objects.create(name='Austria',slug='at')
        town=City.objects.create(name='Vienna',slug='vienna',country=other)
        a=self.business('Serves two countries',tier='free')
        BusinessPhysicalLocation.objects.create(business=a,country=other,city=town,address='One')
        BusinessPhysicalLocation.objects.create(business=a,country=other,city=town,address='Two')
        BusinessServiceArea.objects.create(business=a,country=other)
        Business.objects.create(name='Local',slug='local',country=other,city=town,category=self.category,is_published=True)
        self.business('Claimed not in free feed')
        response=self.client.get('/api/listings/businesses/homepage-discovery/',{'limit':10})
        self.assertEqual(response.status_code,200)
        groups=response.json()['groups']
        for group in groups:
            ids=[item['id'] for item in group['businesses']]
            self.assertIn(a.pk,ids);self.assertEqual(len(ids),len(set(ids)))
            self.assertTrue(all(item['tier']=='free' for item in group['businesses']))
            reference=self.client.get('/api/listings/businesses/search/',{'country':group['country']['slug'],'tier':'free','limit':10}).json()['results']
            self.assertEqual(ids,[item['id'] for item in reference])
            for card in group['businesses']:
                expected=next(item for item in reference if item['id']==card['id'])
                self.assertEqual(card.get('location_context'),expected.get('location_context'))

    def test_free_feed_preserves_contact_and_media_restrictions(self):
        self.business('Unclaimed',tier='free',phone='PRIVATE PHONE',website='https://example.org',logo_url='/media/logo.png',address='PRIVATE ADDRESS')
        response=self.client.get('/api/listings/businesses/homepage-discovery/')
        card=response.json()['groups'][0]['businesses'][0]
        for field in ('phone','website','logo_url','image_url','contact_email','whatsapp_number'):
            self.assertEqual(card[field],'',field)
        self.assertNotIn('PRIVATE',response.content.decode())


class CardMediaTests(TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.override=override_settings(MEDIA_ROOT=self.temp.name)
        self.override.enable();self.addCleanup(self.override.disable)
        self.source=Path(self.temp.name)/'business_logos/test.png';self.source.parent.mkdir()
        Image.new('RGBA',(1600,1200),(10,120,180,100)).save(self.source)
        self.original=self.source.read_bytes()

    def get(self, **kwargs):
        return self.client.get('/api/listings/card-media/',{'source':'/media/business_logos/test.png','size':'logo64',**kwargs})

    def test_sizes_alpha_original_preservation_cache_and_replacement(self):
        for size,bounds in [('logo64',(64,64)),('logo128',(128,128)),('card320',(320,240)),('card640',(640,480))]:
            response=self.get(size=size);self.assertEqual(response.status_code,200)
            content=b''.join(response.streaming_content);image=Image.open(BytesIO(content))
            self.assertEqual(image.format,'WEBP');self.assertIn('A',image.getbands())
            self.assertLessEqual(image.width,bounds[0]);self.assertLessEqual(image.height,bounds[1])
        self.assertEqual(self.original,self.source.read_bytes())
        response=self.get();etag=response['ETag'];b''.join(response.streaming_content)
        response=self.client.get('/api/listings/card-media/',{'source':'/media/business_logos/test.png','size':'logo64'},HTTP_IF_NONE_MATCH=etag)
        self.assertEqual(response.status_code,304)
        Image.new('RGB',(900,900),'red').save(self.source)
        response=self.get();self.assertNotEqual(response['ETag'],etag);b''.join(response.streaming_content)

    def test_no_remote_fetch_traversal_or_recursive_derivatives(self):
        for source in ['https://example.org/test.png','http://127.0.0.1/private.png','//example.org/image.jpg','/media/../secret.png','/media/%2e%2e/secret.png','/media/card_thumbnails/other.webp','/etc/passwd','/media/missing.png']:
            self.assertEqual(self.get(source=source).status_code,404,source)
        self.assertEqual(self.get(size='unbounded').status_code,404)

    def test_unreadable_image_is_safe_fallback(self):
        self.source.write_bytes(b'not an image')
        self.assertEqual(self.get().status_code,404)
