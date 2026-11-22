from django.test import TestCase

from listings.models import Business, Category, City, Country


class CountryDiscoveryTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(
            name="Belgium",
            code="BE",
            slug="be",
            localized_names={"pt": "Bélgica"},
            localized_slugs={"pt": "belgica"},
        )
        self.city = City.objects.create(
            country=self.country,
            name="Antwerp",
            slug="antwerp",
            localized_names={"pt": "Antuérpia"},
            localized_slugs={"pt": "antuerpia"},
        )
        self.restaurant = Category.objects.create(name="Test Restaurant", slug="country-discovery-restaurant", is_public=True)
        self.indian = Category.objects.create(
            name="Test Indian Restaurant",
            slug="country-discovery-indian-restaurant",
            parent=self.restaurant,
            is_public=True,
        )
        self.claimed = Business.objects.create(
            name="Claimed Antwerp Restaurant",
            slug="claimed-antwerp-restaurant",
            country=self.country,
            city=self.city,
            category=self.restaurant,
            tier="claimed",
            is_published=True,
            premium_sidebar={"_claimed_listing": {"published": {"description": "Published"}}},
        )
        self.ordinary = Business.objects.create(
            name="Ordinary Antwerp Restaurant",
            slug="ordinary-antwerp-restaurant",
            country=self.country,
            city=self.city,
            category=self.indian,
            tier="free",
            is_published=True,
        )
        other_country = Country.objects.create(name="France", code="FR", slug="fr")
        other_city = City.objects.create(country=other_country, name="Paris", slug="paris")
        Business.objects.create(
            name="Foreign Restaurant",
            slug="foreign-restaurant",
            country=other_country,
            city=other_city,
            category=self.restaurant,
            is_published=True,
        )

    def test_country_discovery_is_scoped_and_claimed_first(self):
        response = self.client.get(
            "/api/listings/businesses/country-discovery/",
            {"country": "belgica", "lang": "pt"},
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["country"]["localized_slug"], "belgica")
        self.assertEqual([item["id"] for item in payload["claimed_businesses"]], [self.claimed.id])
        self.assertEqual([item["id"] for item in payload["ordinary_businesses"]], [self.ordinary.id])
        self.assertNotIn("Foreign Restaurant", {item["name"] for item in payload["ordinary_businesses"]})
        self.assertEqual(payload["cities"][0]["id"], self.city.id)

        category_counts = {item["slug"]: item["business_count"] for item in payload["categories"]}
        self.assertEqual(category_counts["country-discovery-restaurant"], 2)
        self.assertEqual(category_counts["country-discovery-indian-restaurant"], 1)

    def test_public_search_and_country_category_groups_include_free_businesses(self):
        search = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "be", "category": self.restaurant.slug, "include_children": "1", "limit": 1},
        )
        self.assertEqual(search.status_code, 200)
        self.assertEqual(search.json()["total"], 2)
        self.assertIn(self.claimed.id, {item["id"] for item in search.json()["results"]})

        groups = self.client.get(
            "/api/listings/businesses/country-category-groups/",
            {"country": "be", "category": self.restaurant.slug},
        )
        self.assertEqual(groups.status_code, 200)
        self.assertEqual(groups.json()["total"], 2)
        returned = [
            item["id"]
            for city in groups.json()["cities"]
            for item in city["claimed_results"] + city["ordinary_results"]
        ]
        self.assertIn(self.ordinary.id, returned)

    def test_populated_claimed_only_category_country_pair_is_not_hidden(self):
        real_estate = Category.objects.create(name="Real Estate Agencies", slug="real-estate-agencies", is_public=True)
        claimed_only = Business.objects.create(
            name="BO Mallorca", slug="bo-mallorca", country=self.country, city=self.city,
            category=real_estate, tier="claimed", is_published=True,
        )
        search = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "be", "category": real_estate.slug, "include_children": "1", "limit": 1},
        )
        self.assertEqual(search.status_code, 200)
        self.assertEqual(search.json()["total"], 1)
        self.assertEqual(search.json()["results"][0]["id"], claimed_only.id)
        groups = self.client.get(
            "/api/listings/businesses/country-category-groups/",
            {"country": "be", "category": real_estate.slug},
        )
        self.assertEqual(groups.status_code, 200)
        self.assertEqual(groups.json()["total"], 1)
        self.assertEqual(groups.json()["cities"][0]["claimed_results"][0]["id"], claimed_only.id)

    def test_country_discovery_omits_empty_claimed_section_data(self):
        self.claimed.premium_sidebar = {}
        self.claimed.tier = "free"
        self.claimed.save(update_fields=["premium_sidebar", "tier"])

        payload = self.client.get(
            "/api/listings/businesses/country-discovery/",
            {"country": "be", "lang": "en"},
        ).json()

        self.assertEqual(payload["claimed_businesses"], [])
        self.assertEqual({item["id"] for item in payload["ordinary_businesses"]}, {self.claimed.id, self.ordinary.id})

    def test_homepage_claimed_feed_includes_claimed_without_specialized_presentation(self):
        france = Country.objects.get(name="France")
        paris = City.objects.get(country=france, slug="paris")
        for index in range(2):
            Business.objects.create(
                name=f"French Claimed {index}", slug=f"french-claimed-{index}",
                country=france, city=paris, category=self.restaurant,
                tier="claimed", is_published=True,
                premium_sidebar={"_claimed_listing": {"published": {"description": "Published"}}},
            )
        Business.objects.create(
            name="French Draft", slug="french-draft", country=france, city=paris,
            category=self.restaurant, tier="claimed", is_published=True,
            premium_sidebar={"_claimed_listing": {"published": None}},
        )

        response = self.client.get("/api/listings/businesses/homepage-claimed/", {"lang": "en"})

        self.assertEqual(response.status_code, 200)
        groups = response.json()["groups"]
        self.assertEqual([(group["country"]["slug"], group["count"]) for group in groups], [("fr", 3), ("be", 1)])
        businesses = [item for group in groups for item in group["businesses"]]
        self.assertEqual(len(businesses), 4)
        fallback = next(item for item in businesses if item["name"] == "French Draft")
        self.assertTrue(fallback["claimed_listing_published"])
        self.assertNotIn("description", fallback)  # card feed omits full profile content

        unpublished = Business.objects.create(
            name="French Unpublished", slug="french-unpublished", country=france, city=paris,
            category=self.restaurant, tier="claimed", is_published=False,
        )
        response = self.client.get("/api/listings/businesses/homepage-claimed/", {"lang": "en"})
        businesses = [item for group in response.json()["groups"] for item in group["businesses"]]
        self.assertNotIn(unpublished.id, {item["id"] for item in businesses})

    def test_homepage_bounds_cards_without_losing_authoritative_count(self):
        for index in range(42):
            Business.objects.create(
                name=f"Staging-equivalent claimed {index}", slug=f"staging-equivalent-claimed-{index}",
                country=self.country, city=self.city, category=self.restaurant,
                tier="claimed", is_published=True,
            )

        response = self.client.get("/api/listings/businesses/homepage-claimed/", {"lang": "en"})
        businesses = [item for group in response.json()["groups"] for item in group["businesses"]]
        self.assertEqual(len(businesses), 12)
        self.assertEqual(response.json()['groups'][0]['count'], 43)
        self.assertEqual(response.json()['total'], 43)
