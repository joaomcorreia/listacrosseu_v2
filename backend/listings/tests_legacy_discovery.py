from django.test import TestCase
from listings.models import Business, Category, City, Country, Town
from listings.public_querysets import public_business_count, public_businesses


class PublishedLegacyDiscoveryTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name='Belgium', code='BE', slug='belgium')
        self.city = City.objects.create(name='Antwerp', slug='antwerp', country=self.country)
        self.town = Town.objects.create(name='Centre', slug='centre', city=self.city)
        self.holding = Category.objects.create(name='Uncategorized', slug='uncategorized', is_public=False)
        self.real = Category.objects.create(name='Repairs', slug='repairs')
        self.legacy = Business.objects.create(name='Legacy Shop', slug='legacy-shop-stored', description='Distinctive needlework', country=self.country, city=self.city, town=self.town, category=self.holding, is_published=True)
        self.categorized = Business.objects.create(name='Actual Repairer', slug='actual-repairer', country=self.country, city=self.city, town=self.town, category=self.real, is_published=True)
        for slug,kwargs in [('pending', {'is_published':False}), ('prohibited', {'moderation_visibility':'prohibited'})]:
            Business.objects.create(name=slug, slug=slug, country=self.country, city=self.city, category=self.holding, **kwargs)

    def search(self, **params):
        response = self.client.get('/api/listings/businesses/search/', params)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_general_country_city_town_and_location_search_keep_legacy(self):
        for params in [{}, {'country':'belgium'}, {'country':'belgium','city':'antwerp'}, {'town':'centre'}, {'location':'antwerp'}, {'q':'needlework'}]:
            with self.subTest(params=params):
                data=self.search(**params)
                self.assertIn(self.legacy.pk, {item['id'] for item in data['results']})

    def test_general_list_and_country_discovery_keep_legacy(self):
        response=self.client.get('/api/listings/businesses/')
        self.assertIn(self.legacy.pk,{item['id'] for item in response.json()['results']})
        response=self.client.get('/api/listings/businesses/country-discovery/', {'country':'belgium'})
        self.assertEqual(response.status_code,200)
        self.assertIn(self.legacy.pk,{item['id'] for item in response.json()['ordinary_businesses']})

    def test_general_published_location_counts_include_legacy_only_once(self):
        self.assertEqual(public_business_count(),2)
        for route in ['countries','countries/stats','cities','towns']:
            response=self.client.get(f'/api/listings/{route}/')
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.json()[0]['business_count'],2)

    def test_category_specific_pages_and_holding_category_never_include_legacy(self):
        for params in [{'category':'repairs'},{'category_any':'repairs'},{'category':'uncategorized'},{'category_any':'uncategorized'}]:
            self.assertNotIn(self.legacy.pk,{item['id'] for item in self.search(**params)['results']})
        response=self.client.get('/api/listings/categories/')
        self.assertEqual({item['slug']:item['business_count'] for item in response.json()},{'repairs':1})
        # Even if an old row has is_public=True, it is not a public category.
        self.holding.is_public=True;self.holding.save(update_fields=['is_public'])
        response=self.client.get('/api/listings/businesses/country-category-groups/',{'country':'belgium','category':'uncategorized'})
        self.assertEqual(response.status_code,404)

    def test_direct_urls_and_assignments_are_unchanged(self):
        for slug in ['legacy-shop','legacy-shop-stored']:
            response=self.client.get(f'/api/listings/businesses/{slug}/',{'country':'belgium','city':'antwerp'})
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.json()['id'],self.legacy.pk)
        self.legacy.refresh_from_db()
        self.assertEqual(self.legacy.category_id,self.holding.pk)
        self.assertEqual(self.legacy.slug,'legacy-shop-stored')
        self.assertFalse(self.legacy.additional_categories.exists())
        self.assertFalse(self.holding.is_public)

    def test_country_statistics_are_bounded_and_match_discovery(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        for i in range(8):
            country = Country.objects.create(name=f'Country {i}', slug=f'country-{i}')
            city = City.objects.create(name='Capital', slug='capital', country=country, population=100000)
            Business.objects.create(name='Legacy', slug=f'legacy-{i}', country=country, city=city, category=self.holding, is_published=True)
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/listings/countries/stats/')
        self.assertEqual(response.status_code, 200)
        self.assertLessEqual(len(queries), 4)
        self.assertEqual(response.json(), self.client.get('/api/listings/countries/').json())
        # Never join the two multi-valued relations into a Cartesian product.
        for query in queries:
            self.assertFalse('JOIN "listings_business"' in query['sql'] and 'JOIN "listings_city"' in query['sql'])
