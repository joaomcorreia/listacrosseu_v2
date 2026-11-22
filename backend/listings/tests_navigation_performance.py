from django.test import TestCase
from listings.models import Business, Category, City, Country
from listings.api.serializers import CategorySerializer, CountryWithStatsSerializer


class NavigationQueryTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name='Belgium', slug='belgium', code='BE')
        self.city = City.objects.create(name='Antwerp', slug='antwerp', country=self.country, population=100)
        self.category = Category.objects.create(name='Cafe', slug='cafe')

    def business(self, **kwargs):
        return Business.objects.create(name='Example', slug=f'example-{Business.objects.count()}', country=self.country, city=self.city, category=self.category, **kwargs)

    def test_annotated_zero_counts_do_not_execute_fallback_queries(self):
        self.country.business_count = 0
        self.country.city_count = 0
        self.country._objective_cities = []
        self.category.business_count = 0
        with self.assertNumQueries(0):
            self.assertEqual(CountryWithStatsSerializer().get_business_count(self.country), 0)
            self.assertEqual(CountryWithStatsSerializer().get_city_count(self.country), 0)
            self.assertEqual(CategorySerializer().get_business_count(self.category), 0)

    def test_country_counts_do_not_multiply_businesses_by_cities(self):
        self.business(is_published=True)
        self.business(is_published=False)
        self.business(is_published=True, moderation_visibility='prohibited')
        City.objects.create(name='Brussels', slug='brussels', country=self.country)
        with self.assertNumQueries(4):
            response = self.client.get('/api/listings/countries/')
        data = response.json()[0]
        self.assertEqual(data['business_count'], 1)
        self.assertEqual(data['city_count'], 2)
        self.assertEqual(data['major_cities'][0]['slug'], 'antwerp')

    def test_nested_category_counts_deduplicate_primary_and_additional(self):
        other = Category.objects.create(name='Other', slug='other')
        business = self.business(is_published=True)
        business.additional_categories.add(self.category, other)
        serializer = CategorySerializer(context={})
        with self.assertNumQueries(2):
            self.assertEqual(serializer.get_business_count(self.category), 1)
            self.assertEqual(serializer.get_business_count(other), 1)

    def test_category_index_query_count_does_not_grow_per_category(self):
        for i in range(8):
            category = Category.objects.create(name=f'Category {i}', slug=f'category-{i}')
            business = self.business(is_published=True)
            business.additional_categories.add(category)
        with self.assertNumQueries(5):
            response = self.client.get('/api/listings/categories/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()), 9)

    def test_search_serialization_query_count_is_bounded_and_slugs_preserved(self):
        for i in range(20):
            self.business(is_published=True)
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        with CaptureQueriesContext(connection) as small:
            first = self.client.get('/api/listings/businesses/search/', {'limit': 2})
        with CaptureQueriesContext(connection) as large:
            full = self.client.get('/api/listings/businesses/search/', {'limit': 20})
        self.assertEqual(first.status_code, 200)
        self.assertEqual(full.status_code, 200)
        self.assertLessEqual(len(large), len(small) + 2)
        self.assertEqual(len(full.json()['results']), 20)
        self.assertEqual(len({item['canonical_path'] for item in full.json()['results']}), 20)
