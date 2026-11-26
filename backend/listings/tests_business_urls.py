from django.test import TestCase

from listings.models import Business, Category, City, Country
from listings.url_localization import localized_business_path, public_business_slug


class LocationFirstBusinessUrlTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(
            name="France",
            code="FR",
            slug="fr",
            localized_slugs={"en": "france", "pt": "franca"},
        )
        self.city = City.objects.create(
            country=self.country,
            name="Marseille",
            slug="marseille",
            localized_slugs={"en": "marseille", "pt": "marselha"},
        )
        self.category = Category.objects.create(name="Insurance Agencies", slug="insurance-agencies", is_public=True)
        self.business = Business.objects.create(
            name="AIBS Assurances",
            slug="aibs-assurances-marseille-fr",
            country=self.country,
            city=self.city,
            category=self.category,
            is_published=True,
        )

    def test_clean_public_slug_preserves_stored_slug_and_location(self):
        self.assertEqual(public_business_slug(self.business), "aibs-assurances")
        self.assertEqual(
            localized_business_path(self.business, "en"),
            "/en/france/marseille/aibs-assurances",
        )

    def test_business_detail_resolves_clean_slug_with_location_context(self):
        response = self.client.get(
            "/api/listings/businesses/aibs-assurances/",
            {"country": "fr", "city": "marseille", "lang": "en"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["id"], self.business.id)
        self.assertEqual(response.json()["public_slug"], "aibs-assurances")

    def test_duplicate_public_slug_resolves_by_country_and_city_ids(self):
        other_country = Country.objects.create(name="Sweden", code="SE", slug="se")
        other_city = City.objects.create(country=other_country, name="Gothenburg", slug="gothenburg")
        other_business = Business.objects.create(
            name=self.business.name,
            slug="aibs-assurances-gothenburg-se",
            country=other_country,
            city=other_city,
            category=self.category,
            is_published=True,
        )

        ambiguous = self.client.get("/api/listings/businesses/aibs-assurances/")
        self.assertEqual(ambiguous.status_code, 404)
        response = self.client.get(
            "/api/listings/businesses/aibs-assurances/",
            {"country_id": other_country.id, "city_id": other_city.id, "lang": "en"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["id"], other_business.id)

    def test_location_ids_cannot_be_combined_across_countries(self):
        other_country = Country.objects.create(name="Sweden", code="SE", slug="se")
        other_city = City.objects.create(country=other_country, name="Gothenburg", slug="gothenburg")
        response = self.client.get(
            f"/api/listings/businesses/{public_business_slug(self.business)}/",
            {"country_id": self.country.id, "city_id": other_city.id},
        )
        self.assertEqual(response.status_code, 404)

    def test_same_city_collision_uses_stored_slug(self):
        duplicate = Business.objects.create(
            name="AIBS Assurances",
            slug="aibs-assurances-second",
            country=self.country,
            city=self.city,
            category=self.category,
            is_published=True,
        )
        self.assertEqual(public_business_slug(self.business), self.business.slug)
        self.assertEqual(public_business_slug(duplicate), duplicate.slug)

    def test_location_first_search_accepts_localized_country_and_city(self):
        response = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "franca", "city": "marselha", "lang": "pt"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["id"] for item in response.json()["results"]], [self.business.id])

    def test_business_serializer_uses_requested_language_for_canonical_path(self):
        self.country.localized_names = {"pt": "França"}
        self.country.localized_slugs = {"en": "france", "pt": "franca"}
        self.country.save(update_fields=["localized_names", "localized_slugs"])
        self.city.localized_slugs = {"en": "marseille", "pt": "marselha"}
        self.city.save(update_fields=["localized_slugs"])

        response = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "franca", "city": "marselha", "lang": "pt"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["results"][0]["canonical_path"], "/pt/franca/marselha/aibs-assurances")

    def test_search_accepts_bounded_category_candidates(self):
        alternate = Category.objects.create(name="Business Services", slug="business-services", is_public=True)
        Business.objects.create(
            name="Alternate Marseille Business",
            slug="alternate-marseille-business",
            country=self.country,
            city=self.city,
            category=alternate,
            is_published=True,
        )
        response = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "france", "city": "marseille", "category_any": "insurance-agencies,business-services"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual({item["id"] for item in response.json()["results"]}, {self.business.id, alternate.business_set.get().id})

    def test_location_first_search_does_not_cross_country_context(self):
        other_country = Country.objects.create(name="Belgium", code="BE", slug="be")
        other_city = City.objects.create(country=other_country, name="Marseille", slug="marseille-be")
        other_business = Business.objects.create(
            name="Other Marseille Business",
            slug="other-marseille-business",
            country=other_country,
            city=other_city,
            category=self.category,
            is_published=True,
        )
        response = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "france", "city": "marseille", "lang": "en"},
        )
        self.assertEqual(response.status_code, 200)
        ids = [item["id"] for item in response.json()["results"]]
        self.assertIn(self.business.id, ids)
        self.assertNotIn(other_business.id, ids)

    def test_business_detail_public_slug_fallback_stays_location_bounded(self):
        for index in range(25):
            Business.objects.create(
                name=f"Marseille Directory Business {index}",
                slug=f"marseille-directory-business-{index}",
                country=self.country,
                city=self.city,
                category=self.category,
                is_published=True,
            )
        response = self.client.get(
            "/api/listings/businesses/aibs-assurances/",
            {"country": "france", "city": "marseille", "lang": "en"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["id"], self.business.id)
