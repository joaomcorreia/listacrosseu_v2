from django.test import TestCase

from .admin_import_export import BusinessImportExportMixin, CategoryImportExportMixin
from .models import Business, Category, City, Country


class AdminImportExportTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Belgium", slug="belgium")
        self.city = City.objects.create(country=self.country, name="Antwerp", slug="antwerp")
        self.category = Category.objects.create(name="Restaurants", slug="restaurants")

    def test_category_preview_does_not_write_and_rejects_normalized_duplicate(self):
        importer = CategoryImportExportMixin()
        before_count = Category.objects.count()
        preview = importer.preview_rows([{
            "id": "", "name": " restaurants ", "slug": "restaurants-duplicate", "parent_id": "",
            "parent_slug": "", "is_public": "true", "localized_names": "{}", "localized_slugs": "{}",
            "recommended_template_family": "",
        }])
        self.assertEqual(preview["creates"], 1)
        self.assertTrue(preview["errors"])
        self.assertEqual(Category.objects.count(), before_count)

    def test_business_import_resolves_existing_lookups_without_users_or_claims(self):
        importer = BusinessImportExportMixin()
        row = {
            "id": "", "name": "Antwerp Repairs", "slug": "antwerp-repairs", "category_slug": "restaurants",
            "additional_category_slugs": "", "country_slug": "belgium", "city_slug": "antwerp",
            "address": "1 Main Street", "address_line1": "", "postal_code": "2000", "phone": "",
            "business_contact_email": "public@example.test", "whatsapp_number": "", "spoken_languages": "[]",
            "website": "", "description": "", "keywords": "[]", "tier": "free", "is_published": "true",
            "visibility_scope": "eu", "visibility_country": "", "is_micro": "false", "employee_count": "",
            "source": "admin-import", "external_id": "", "created_at": "",
        }
        preview = importer.preview_rows([row])
        self.assertFalse(preview["errors"])
        created, updated = importer.apply_rows([row])
        self.assertEqual((created, updated), (1, 0))
        business = Business.objects.get(slug="antwerp-repairs")
        self.assertEqual(business.country, self.country)
        self.assertEqual(business.category, self.category)
        self.assertFalse(hasattr(business, "password"))
