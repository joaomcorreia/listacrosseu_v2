from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from content.models import Page, Section, LandingPage
from listings.models import Country, City, Category, Business
from listings.sitemaps import LandingPageSitemap

# Create your tests here.

class LandingPageTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Germany", slug="germany")
        self.city = City.objects.create(country=self.country, name="Berlin", slug="berlin")
        self.category = Category.objects.create(name="Shoemakers", slug="shoemakers")
        Business.objects.create(name="Claimed Shoe Co", country=self.country, city=self.city, category=self.category, tier="claimed", is_published=True)
        Business.objects.create(name="Free Shoe Co", country=self.country, city=self.city, category=self.category, tier="free", is_published=True)
        page = Page.objects.create(key="landing-germany-shoemakers")
        self.landing = LandingPage.objects.create(page=page, internal_name="Germany Shoemakers", public_title="Shoemakers in Germany", slug="shoemakers", country=self.country, category=self.category)
        Section.objects.create(page=page, key="priority", type="priority_business_slider", order=0, title="Featured", settings={"max_items": 5})
        Section.objects.create(page=page, key="free", type="free_listings", order=1, title="More local businesses", settings={"count": 5})

        self.staff = get_user_model().objects.create_user(username="landing-staff", password="pass", is_staff=True)
        self.client.force_login(self.staff)

    def test_staff_can_create_and_edit_landing_page_with_validation_errors(self):
        response = self.client.post("/api/admin/landing-pages/", {"internal_name": "New page", "public_title": "New page", "slug": "new-page", "country_id": self.country.id, "category_id": self.category.id, "blocks": [{"type": "text", "title": "Intro", "body": "Hello", "enabled": True}]}, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        page_id = response.json()["id"]
        saved = self.client.patch(f"/api/admin/landing-pages/{page_id}/", {"public_title": "Updated", "slug": "new-page", "country_id": self.country.id, "category_id": self.category.id, "published": True, "blocks": [{"type": "text", "title": "Updated block", "body": "Content", "enabled": True}]}, content_type="application/json")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["title"], "Updated")
        duplicate = self.client.post("/api/admin/landing-pages/", {"internal_name": "Duplicate", "public_title": "Duplicate", "slug": "new-page", "country_id": self.country.id, "category_id": self.category.id}, content_type="application/json")
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn("slug", duplicate.json()["errors"])

    def test_staff_category_creation_reuses_normalized_existing_category(self):
        created = self.client.post("/api/admin/categories/create/", {"name": "Shoe Repair"}, content_type="application/json")
        self.assertEqual(created.status_code, 201)
        reused = self.client.post("/api/admin/categories/create/", {"name": "  shoe-repair  "}, content_type="application/json")
        self.assertEqual(reused.status_code, 200)
        self.assertEqual(reused.json()["category"]["id"], created.json()["category"]["id"])

    def test_delete_removes_only_landing_page_cms_container(self):
        page_id = self.landing.id
        business_count = Business.objects.count()
        category_id = self.category.id
        response = self.client.delete(f"/api/admin/landing-pages/{page_id}/")
        self.assertEqual(response.status_code, 204)
        self.assertFalse(LandingPage.objects.filter(pk=page_id).exists())
        self.assertEqual(Business.objects.count(), business_count)
        self.assertTrue(Category.objects.filter(pk=category_id).exists())

    def test_draft_is_private_and_publish_exposes_dynamic_blocks(self):
        self.assertEqual(self.client.get("/api/content/landing/germany/shoemakers/").status_code, 404)
        self.landing.published = True; self.landing.save()
        response = self.client.get("/api/content/landing/germany/shoemakers/?lang=en")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["matching_business_count"], 2)
        self.assertEqual([item["type"] for item in payload["blocks"]], ["priority_business_slider", "free_listings"])
        self.assertEqual(payload["blocks"][0]["items"][0]["tier"], "claimed")
        self.assertEqual(payload["blocks"][1]["items"][0]["tier"], "free")

    def test_only_published_landing_pages_are_in_sitemap(self):
        self.assertEqual(len(LandingPageSitemap().items()), 0)
        self.landing.published = True; self.landing.save()
        self.assertEqual(len(LandingPageSitemap().items()), 6)
        self.assertIn("/en/germany/categories/shoemakers", [LandingPageSitemap().location(item) for item in LandingPageSitemap().items()])

    def test_category_hub_groups_published_businesses_by_country_without_copying_rows(self):
        response = self.client.get("/api/content/category-hub/shoemakers/?lang=en")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["business_count"], 2)
        countries = response.json()["blocks"][0]["countries"]
        self.assertEqual(countries[0]["url"], "/en/germany/categories/shoemakers")
        self.assertEqual(countries[0]["count"], 2)
        self.assertEqual([item["name"] for item in countries[0]["businesses"]], ["Claimed Shoe Co", "Free Shoe Co"])

    def test_staff_can_customize_core_category_page_and_reorder_sections(self):
        response = self.client.patch("/api/admin/category-pages/shoemakers/", {"title": "European Shoemakers", "sections": [{"type": "text", "title": "Intro", "body": "Hello", "active": True, "settings": {}}, {"type": "countries_for_category", "title": "By country", "active": True, "settings": {"minimum_listings": 1}}]}, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(Page.objects.filter(key="directory-category-shoemakers").exists())
        self.assertEqual(response.json()["content"]["title"], "European Shoemakers")

    def test_category_page_indexing_mode_is_persisted_and_exposed(self):
        response = self.client.patch(
            "/api/admin/category-pages/shoemakers/",
            {"indexing_mode": "index", "sections": []},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["indexing_mode"], "index")
        public = self.client.get("/api/content/category-hub/shoemakers/?lang=en")
        self.assertEqual(public.json()["indexing_mode"], "index")

    def test_country_category_indexing_mode_defaults_to_auto_and_can_be_overridden(self):
        default = self.client.get("/api/content/country-category/germany/shoemakers/")
        self.assertEqual(default.json()["indexing_mode"], "auto")
        response = self.client.patch(
            "/api/admin/country-category-pages/germany/shoemakers/",
            {"indexing_mode": "noindex", "sections": []},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["indexing_mode"], "noindex")
        public = self.client.get("/api/content/country-category/germany/shoemakers/")
        self.assertEqual(public.json()["indexing_mode"], "noindex")

    def test_country_category_customization_is_lazy_and_uses_country_category_page_key(self):
        self.assertEqual(self.client.get("/api/content/country-category/germany/shoemakers/").status_code, 200)
        response = self.client.patch("/api/admin/country-category-pages/germany/shoemakers/", {"title": "Shoemakers in Germany", "sections": [{"type": "text", "title": "Intro", "body": "Local listings", "active": True, "settings": {}}]}, content_type="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(Page.objects.filter(key="directory-country-category-germany-shoemakers").exists())

    def test_landing_workspace_lists_populated_directory_urls_without_creating_pages(self):
        response = self.client.get("/api/admin/landing-pages/workspace/?lang=en")
        self.assertEqual(response.status_code, 200)
        pages = response.json()["directory_pages"]
        self.assertTrue(any(item["type"] == "category" and item["url"] == "/en/categories/shoemakers" for item in pages))
        country_page = next(item for item in pages if item["type"] == "country-category" and item["url"] == "/en/germany/categories/shoemakers")
        self.assertEqual(country_page["matching_business_count"], 2)
        self.assertFalse(country_page["customized"])
        self.assertFalse(Page.objects.filter(key="directory-country-category-germany-shoemakers").exists())
