from django.db import connection
from django.db.models import F
from django.http import Http404
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.request import Request
from rest_framework.test import APIClient, APIRequestFactory

from listings.api.views import BusinessDetail
from listings.models import Business, City, Country
from listings.public_identity import public_lookup_key_v1, register_public_identity
from listings.url_localization import public_business_slug


class PublicIdentityTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="France", code="FR", slug="fr", localized_slugs={"en": "france"})
        self.city = City.objects.create(name="Paris", slug="paris", country=self.country)
        self.other_country = Country.objects.create(name="Germany", code="DE", slug="de")
        self.other_city = City.objects.create(name="Paris", slug="paris", country=self.other_country)
        self.client = APIClient()

    def business(self, name="Maître Gaillard Fabien", slug="ma-tre-gaillard-fabien-paris-fr", **kwargs):
        return Business.objects.create(name=name, slug=slug, country=self.country, city=self.city, **kwargs)

    def resolve(self, slug, **params):
        view = BusinessDetail()
        view.request = Request(APIRequestFactory().get('/test/', params))
        view.kwargs = {"slug": slug}; view.args = (); view.format_kwarg = None
        return view.get_object()

    def test_audited_normalization_patterns(self):
        for name, stored in [("Maître Gaillard Fabien", "ma-tre-gaillard-fabien-paris-fr"),
                             ("A&D Consulting", "a-d-consulting-hamburg-de"),
                             ("A.M.A. Seguros", "a-m-a-seguros-valencia-es"),
                             ("Pärnu Academy", "p-rnu-academy-ee"),
                             ("Business + Café", "old-cafe-import")]:
            with self.subTest(name=name):
                b = self.business(name, stored)
                key = public_business_slug(b)
                r = self.client.get(f'/api/listings/businesses/{key}/', {'country': 'france', 'city': 'paris'})
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.data['id'], b.pk)
                self.assertNotIn('public_lookup_key', r.data)

    def test_existing_working_and_stored_slug_still_resolve(self):
        b = self.business("Working Business", "working-business-paris")
        self.assertEqual(self.resolve("working-business").pk, b.pk)
        self.assertEqual(self.resolve(b.slug).pk, b.pk)

    def test_published_legacy_uncategorized_direct_urls_remain_accessible(self):
        from listings.models import Category
        category = Category.objects.create(name='Uncategorized', slug='uncategorized')
        business = self.business(category=category)
        for slug in [business.slug, public_business_slug(business)]:
            self.assertEqual(self.resolve(slug, country='fr', city='paris').pk, business.pk)

    def test_invalid_location_never_drops_scope(self):
        b = self.business()
        for slug in [public_business_slug(b), b.slug]:
            for params in [{'country':'missing'}, {'city':'missing'}, {'country':''}, {'city':''},
                           {'country':'de'}, {'country':'de','city':'paris'},
                           {'country':'fr','city':'missing'}]:
                with self.subTest(slug=slug, params=params), self.assertRaises(Http404):
                    self.resolve(slug, **params)
        self.assertEqual(self.resolve(public_business_slug(b), country='fr', city='paris').pk,b.pk)

    def test_wrong_city_in_valid_country(self):
        b=self.business();City.objects.create(name='Lyon',slug='lyon',country=self.country)
        with self.assertRaises(Http404): self.resolve(public_business_slug(b),country='fr',city='lyon')

    def test_invalid_slugs(self):
        self.business()
        for slug in ['random-business', 'maitre-gaillard-fabien-extra', 'maitre-gaillard', '../x',
                     'a b', 'x'*301, '', 'maitre_gaillard_fabien']:
            with self.subTest(slug=slug), self.assertRaises(Http404):self.resolve(slug,country='fr',city='paris')

    def test_unpublished_and_prohibited_stay_unavailable(self):
        for i, values in enumerate([{'is_published':False},{'moderation_visibility':'prohibited'}]):
            b=self.business('Hidden '+str(i),'hidden-'+str(i)+'-stored',**values)
            for slug in [b.slug,public_business_slug(b)]:
                with self.assertRaises(Http404):self.resolve(slug)

    def test_search_only_direct_policy_and_no_views(self):
        b=self.business(moderation_visibility='search_only')
        for _ in range(3):
            r=self.client.get(f'/api/listings/businesses/{public_business_slug(b)}/')
            self.assertEqual(r.status_code,200)
        b.refresh_from_db();self.assertEqual(b.total_views,0);self.assertIsNone(b.last_viewed_at)

    def test_duplicate_names_preserve_existing_collision_urls(self):
        a=self.business('Shared Name','shared-name-first')
        b=self.business('Shared Name','shared-name-second')
        self.assertEqual(public_business_slug(a),a.slug)
        self.assertEqual(public_business_slug(b),b.slug)
        self.assertEqual(self.resolve(a.slug).pk,a.pk)
        self.assertEqual(self.resolve(b.slug).pk,b.pk)
        with self.assertRaises(Http404):self.resolve('shared-name')

    def test_malformed_import_collision_is_not_chosen_arbitrarily(self):
        self.business('Café','first-import');self.business('Cafe','second-import')
        with self.assertRaises(Http404):self.resolve('cafe',country='fr',city='paris')

    def test_similar_names_do_not_match(self):
        a=self.business('Alpha Studio','old-alpha')
        self.business('Alpha Studios','old-alpha-plural')
        self.assertEqual(self.resolve('alpha-studio').pk,a.pk)

    def test_creation_rename_and_admin_style_save(self):
        b=self.business();b.refresh_from_db()
        self.assertEqual(b.public_lookup_key,'maitre-gaillard-fabien')
        b.name='Renamed Café';b.save();b.refresh_from_db()
        self.assertEqual(b.public_lookup_key,'renamed-cafe')
        self.assertEqual(self.resolve('renamed-cafe').pk,b.pk)
        with self.assertRaises(Http404):self.resolve('maitre-gaillard-fabien')

    def test_bulk_and_expression_updates_stay_synchronized(self):
        Business.objects.bulk_create([Business(name='Café Bulk',slug='bulk-import',country=self.country,city=self.city)])
        b=Business.objects.get(slug='bulk-import');self.assertEqual(b.public_lookup_key,'cafe-bulk')
        b.name='Bulk Changed';Business.objects.bulk_update([b],['name'])
        b.refresh_from_db();self.assertEqual(b.public_lookup_key,'bulk-changed')
        Business.objects.filter(pk=b.pk).update(name=F('slug'))
        b.refresh_from_db();self.assertEqual(b.public_lookup_key,'bulk-import')

    def test_location_and_unrelated_edits_do_not_regenerate_key(self):
        b=self.business();calls=[]
        def tracked(*args):calls.append(args);return public_lookup_key_v1(*args)
        connection.connection.create_function('listacross_public_key_v1',3,tracked,deterministic=True)
        try:
            b.description='Edited claim text';b.save(update_fields=['description'])
            b.country=self.other_country;b.city=self.other_city;b.save(update_fields=['country','city'])
            b.phone='123';b.save()  # Full admin/claim save with unchanged name/slug.
            Business.objects.filter(pk=b.pk).update(total_views=F('total_views')+1)
            self.assertEqual(calls,[])
            self.assertEqual(self.resolve('maitre-gaillard-fabien',country='de',city='paris').pk,b.pk)
            with self.assertRaises(Http404):self.resolve('maitre-gaillard-fabien',country='fr',city='paris')
        finally:register_public_identity(connection)

    def test_hidden_display_location_stays_hidden_with_canonical_identity(self):
        b=self.business(tier='claimed',premium_sidebar={'_dashboard':{'visibility':{'city':False,'country':False}}})
        r=self.client.get(f'/api/listings/businesses/{public_business_slug(b)}/',{'country':'fr','city':'paris','lang':'en'})
        self.assertEqual(r.status_code,200)
        self.assertIsNone(r.data['city']);self.assertIsNone(r.data['country'])
        self.assertEqual(r.data['canonical_path'],'/en/france/paris/maitre-gaillard-fabien')

    def test_indexed_lookup_does_not_normalize_a_city(self):
        Business.objects.bulk_create([Business(name=f'Unrelated {i}',slug=f'unrelated-{i}',country=self.country,city=self.city) for i in range(10000)],batch_size=250)
        b=self.business();calls=[]
        def tracked(*args):calls.append(args);return public_lookup_key_v1(*args)
        connection.connection.create_function('listacross_public_key_v1',3,tracked,deterministic=True)
        try:
            with CaptureQueriesContext(connection) as queries:
                self.assertEqual(self.resolve('maitre-gaillard-fabien',country='fr',city='paris').pk,b.pk)
                with self.assertRaises(Http404):self.resolve('not-present',country='fr',city='paris')
            self.assertEqual(calls,[])
            sql=next(q['sql'] for q in queries if 'has_public_slug_collision' in q['sql'] or ('EXISTS' in q['sql'] and 'public_lookup_key' in q['sql']))
            with connection.cursor() as cursor:
                plan=cursor.execute('EXPLAIN QUERY PLAN '+sql).fetchall()
            details=' '.join(str(row) for row in plan)
            self.assertIn('business_location_public_key',details)
            self.assertNotIn('SCAN listings_business',details)
            self.assertLessEqual(len(queries),11)
        finally:register_public_identity(connection)
