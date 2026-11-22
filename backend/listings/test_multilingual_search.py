from django.test import TestCase

from listings.models import Business, Category, City, Country


class MultilingualNaturalSearchTests(TestCase):
    def setUp(self):
        self.belgium = Country.objects.create(
            name="Belgium",
            code="BE",
            slug="belgium",
            localized_names={"en": "Belgium", "pt": "Bélgica", "nl": "België", "fr": "Belgique", "de": "Belgien", "es": "Bélgica"},
            localized_slugs={"en": "belgium", "pt": "belgica", "nl": "belgie", "fr": "belgique", "de": "belgien", "es": "belgica"},
        )
        self.antwerp = City.objects.create(
            country=self.belgium,
            name="Antwerp",
            slug="antwerp",
            localized_names={"en": "Antwerp", "pt": "Antuérpia", "nl": "Antwerpen", "fr": "Anvers", "de": "Antwerpen", "es": "Amberes"},
            localized_slugs={"en": "antwerp", "pt": "antuerpia", "nl": "antwerpen", "fr": "anvers", "de": "antwerpen", "es": "amberes"},
        )
        self.restaurant = Category.objects.create(
            name="Restaurant",
            slug="restaurant",
            localized_names={"en": "Restaurant", "pt": "Restaurante", "nl": "Restaurant", "fr": "Restaurant", "de": "Restaurant", "es": "Restaurante"},
            localized_slugs={"en": "restaurants", "pt": "restaurantes", "nl": "restaurants", "fr": "restaurants", "de": "restaurants", "es": "restaurantes"},
        )
        Business.objects.create(
            name="Antwerp Restaurant Demo",
            slug="antwerp-restaurant-demo",
            country=self.belgium,
            city=self.antwerp,
            category=self.restaurant,
            is_published=True,
        )

    def test_restaurant_belgium_resolves_in_all_supported_languages(self):
        queries = {
            "en": "restaurants belgium",
            "pt": "restaurantes belgica",
            "nl": "restaurants belgie",
            "fr": "restaurants belgique",
            "de": "restaurants belgien",
            "es": "restaurantes belgica",
        }
        for language, query in queries.items():
            with self.subTest(language=language):
                response = self.client.get("/api/listings/businesses/search/", {"q": query, "lang": language})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["total"], 1)
                result = response.json()["results"][0]
                self.assertEqual(result["country"]["id"], self.belgium.id)
                self.assertEqual(result["city"]["id"], self.antwerp.id)
                self.assertEqual(result["category"]["id"], self.restaurant.id)

    def test_connector_and_accentless_city_queries_resolve(self):
        for query in ("restaurantes em belgica", "restaurantes na belgica", "restaurantes antuerpia"):
            with self.subTest(query=query):
                response = self.client.get("/api/listings/businesses/search/", {"q": query, "lang": "pt"})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["total"], 1)

    def test_known_category_variants_resolve_to_the_same_canonical_child(self):
        portuguese = Category.objects.get(slug="portuguese-restaurant")
        plumber = Category.objects.get(slug="plumber")
        portuguese_business = Business.objects.create(
            name="Anderlecht Portuguese Restaurant",
            slug="anderlecht-portuguese-restaurant",
            country=self.belgium,
            city=self.antwerp,
            category=portuguese,
            is_published=True,
        )
        plumber_business = Business.objects.create(
            name="Antwerp Plumber",
            slug="antwerp-plumber",
            country=self.belgium,
            city=self.antwerp,
            category=plumber,
            is_published=True,
        )

        category_queries = {
            "pt": ("restaurante portugues antuerpia", "restaurantes portugueses antuerpia"),
            "en": ("portuguese restaurant antwerp", "portuguese restaurants antwerp"),
            "nl": ("portugees restaurant antwerpen", "portugees restaurants antwerpen"),
            "fr": ("restaurant portugais anvers", "restaurants portugais anvers"),
            "de": ("portugiesisches restaurant antwerpen", "portugiesische restaurants antwerpen"),
            "es": ("restaurante portugues amberes", "restaurantes portugueses amberes"),
        }
        for language, queries in category_queries.items():
            for query in queries:
                with self.subTest(language=language, query=query):
                    response = self.client.get("/api/listings/businesses/search/", {"q": query, "lang": language})
                    self.assertEqual(response.status_code, 200)
                    result = next(item for item in response.json()["results"] if item["id"] == portuguese_business.id)
                    self.assertEqual(result["category"]["id"], portuguese.id)
                    self.assertEqual(result["city"]["id"], self.antwerp.id)

        for language, query in (
            ("en", "plumber antwerp"), ("en", "plumbers antwerp"),
            ("pt", "canalizador antuerpia"), ("pt", "canalizadores antuerpia"),
            ("nl", "loodgieter antwerpen"), ("fr", "plombier anvers"),
            ("de", "klempner antwerpen"), ("es", "fontanero amberes"),
        ):
            with self.subTest(language=language, query=query):
                response = self.client.get("/api/listings/businesses/search/", {"q": query, "lang": language})
                self.assertEqual(response.status_code, 200)
                result = next(item for item in response.json()["results"] if item["id"] == plumber_business.id)
                self.assertEqual(result["category"]["id"], plumber.id)

    def test_explicit_localized_location_and_category_filters_resolve(self):
        for location in ("Belgium", "Belgique", "België", "Belgie", "Bélgica", "Belgica", "Belgien"):
            with self.subTest(location=location):
                response = self.client.get(
                    "/api/listings/businesses/search/",
                    {"location": location, "category": self.restaurant.slug, "lang": "pt"},
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["total"], 1)

        for location in ("Antwerp", "Antwerpen", "Antuérpia", "Antuerpia", "Anvers"):
            with self.subTest(location=location):
                response = self.client.get(
                    "/api/listings/businesses/search/",
                    {"location": location, "category": self.restaurant.slug, "lang": "pt"},
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["total"], 1)

    def test_localized_child_category_phrase_resolves_to_canonical_category(self):
        portugal = Country.objects.create(name="Portugal", code="PT", slug="portugal")
        lisbon = City.objects.create(country=portugal, name="Lisbon", slug="lisbon")
        portuguese = Category.objects.create(
            name="Portuguese Restaurant",
            slug="fixture-portuguese-restaurant",
            parent=self.restaurant,
            localized_names={"pt": "Restaurante Português", "fr": "Restaurant portugais"},
            localized_slugs={"pt": "restaurante-portugues", "fr": "restaurant-portugais"},
        )
        # Use the seeded canonical child for the search assertion; localized
        # phrase matching must not select a duplicate fixture category.
        portuguese = Category.objects.get(slug="portuguese-restaurant")
        indian = Category.objects.create(
            name="Indian Restaurant",
            slug="fixture-indian-restaurant",
            parent=self.restaurant,
            localized_names={"pt": "Restaurante Indiano", "fr": "Restaurant indien"},
            localized_slugs={"pt": "restaurante-indiano", "fr": "restaurant-indien"},
        )
        # Search must resolve to the canonical seeded child rather than a
        # duplicate fixture category with the same localized terms.
        indian = Category.objects.get(slug="indian-restaurant")
        Business.objects.create(name="Lisbon Portuguese Demo", slug="lisbon-portuguese-demo", country=portugal, city=lisbon, category=portuguese, is_published=True)
        france = Country.objects.create(name="France", code="FR", slug="france")
        paris = City.objects.create(country=france, name="Paris", slug="paris")
        Business.objects.create(name="Paris Indian Demo", slug="paris-indian-demo", country=france, city=paris, category=indian, is_published=True)

        portuguese_response = self.client.get("/api/listings/businesses/search/", {"q": "restaurantes portugueses belgica", "lang": "pt"})
        self.assertEqual(portuguese_response.status_code, 200)
        self.assertEqual(portuguese_response.json()["total"], 0)
        portuguese_response = self.client.get("/api/listings/businesses/search/", {"q": "restaurantes portugueses portugal", "lang": "pt"})
        self.assertEqual(portuguese_response.json()["results"][0]["category"]["id"], portuguese.id)

        indian_response = self.client.get("/api/listings/businesses/search/", {"q": "restaurantes indianos paris", "lang": "pt"})
        self.assertEqual(indian_response.json()["results"][0]["category"]["id"], indian.id)

    def test_clean_country_category_search_exposes_localized_canonical_path(self):
        for language, query, expected in (
            ("en", "restaurants belgium", "/en/belgium/categories/restaurants"),
            ("pt", "restaurantes belgica", "/pt/belgica/categorias/restaurantes"),
        ):
            with self.subTest(language=language):
                response = self.client.get("/api/listings/businesses/search/", {"q": query, "lang": language})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["canonical_location"]["path"], expected)

    def test_country_category_groups_return_city_preview(self):
        response = self.client.get(
            "/api/listings/businesses/country-category-groups/",
            {"country": "belgica", "category": "restaurantes", "lang": "pt", "preview_limit": 3},
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["total"], 1)
        self.assertEqual(len(payload["cities"]), 1)
        city = payload["cities"][0]
        self.assertEqual(city["city"]["id"], self.antwerp.id)
        self.assertEqual(len(city["ordinary_results"]), 1)
        self.assertEqual(city["canonical_path"], "/pt/belgica/antuerpia/categorias/restaurantes")
