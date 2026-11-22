from unittest.mock import patch
import re

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from listings.models import Business, Category, City, Country
from .models import ImportedSource, ImportQueueItem
from .service import ReviewError, create_one, possible_matches, source_token


class OneRecordImportTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.staff = get_user_model().objects.create_user(username="import_staff", password="test", is_staff=True)
        cls.country = Country.objects.create(name="Belgium", code="BE", slug="belgium")
        cls.city = City.objects.create(name="Brussels", country=cls.country, slug="brussels")
        cls.category = Category.objects.create(name="Taxi", slug="taxi", is_public=True)

    def setUp(self):
        self.source = {
            "source_id": "osm:node/987654321", "source_url": "https://www.openstreetmap.org/node/987654321",
            "name": "Fixture Taxi", "address": "Sample Street 1", "postal_code": "1000",
            "city_name": "Brussels", "country_code": "BE", "website": "https://fixture.invalid",
            "phone": "", "latitude": 50.8, "longitude": 4.3,
            "tags": {"name": "Fixture Taxi", "amenity": "taxi"}, "attribution": "OpenStreetMap contributors (ODbL 1.0)",
        }

    def create_fixture(self, **overrides):
        args = dict(source=self.source, reviewed_match_ids=set(), staff=self.staff, name="Fixture Taxi",
                    address="Sample Street 1", postal_code="1000", country=self.country,
                    city=self.city, category=self.category, website="https://fixture.invalid")
        args.update(overrides)
        return create_one(**args)

    def test_unpublished_creation_tracks_source_and_blocks_retry(self):
        business = self.create_fixture()
        self.assertFalse(business.is_published)
        self.assertEqual(business.source_url, self.source["source_url"])
        self.assertEqual(business.external_id, self.source["source_id"])
        self.assertEqual(ImportedSource.objects.get(source_id=self.source["source_id"]).business_id, business.pk)
        with self.assertRaisesMessage(ReviewError, "already imported"):
            self.create_fixture()
        self.assertEqual(Business.objects.count(), 1)

    def test_existing_same_source_blocks_creation_without_registry(self):
        Business.objects.create(name="Existing", slug="existing", country=self.country, city=self.city,
                                category=self.category, source="openstreetmap", external_id=self.source["source_id"],
                                is_published=False)
        self.assertEqual(possible_matches(self.source)[0]["reason"], "same source ID")
        with self.assertRaisesMessage(ReviewError, "already imported"):
            self.create_fixture()

    def test_existing_name_requires_acknowledgement_and_new_review(self):
        existing = Business.objects.create(name="Fixture Taxi", slug="existing", country=self.country,
                                           city=self.city, category=self.category, is_published=False)
        with self.assertRaisesMessage(ReviewError, "Possible matches changed"):
            self.create_fixture()
        with self.assertRaisesMessage(ReviewError, "acknowledge"):
            self.create_fixture(reviewed_match_ids={existing.pk})
        business = self.create_fixture(reviewed_match_ids={existing.pk}, acknowledge_matches=True)
        self.assertNotEqual(business.pk, existing.pk)

    def test_review_screen_is_read_only_and_staff_only(self):
        url = reverse("admin:one_record_import_one")
        self.client.force_login(self.staff)
        with patch("one_record_import.admin.fetch_source", return_value=self.source):
            response = self.client.get(url, {"source": self.source["source_id"]})
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Possible existing matches")
        self.assertContains(response, "unpublished by default")
        self.assertEqual(Business.objects.count(), 0)
        self.assertEqual(ImportedSource.objects.count(), 0)
        self.client.logout()
        self.assertEqual(self.client.get(url).status_code, 302)

    def test_explicit_confirm_required_and_error_can_be_retried(self):
        url = reverse("admin:one_record_import_one")
        self.client.force_login(self.staff)
        data = {
            "token": source_token(self.source, []), "name": "Fixture Taxi", "address": "Sample Street 1",
            "postal_code": "1000", "country": self.country.pk, "city": self.city.pk,
            "category": self.category.pk, "website": "https://fixture.invalid",
        }
        response = self.client.post(url, data)
        self.assertContains(response, "Correct the highlighted fields")
        self.assertEqual(Business.objects.count(), 0)
        data["confirm_creation"] = "on"
        response = self.client.post(url, data)
        self.assertContains(response, "Listing created")
        self.assertEqual(Business.objects.count(), 1)
        self.assertFalse(Business.objects.get().is_published)
        response = self.client.post(url, data)
        self.assertContains(response, "already imported")
        self.assertEqual(Business.objects.count(), 1)

    def save_queue_fixture(self, source_id=None, name="Fixture Taxi", city_name="Brussels"):
        source_id = source_id or self.source["source_id"]
        return ImportQueueItem.objects.create(
            source_id=source_id, source_url=f"https://www.openstreetmap.org/{source_id[4:]}",
            name=name, city_name=city_name, address="Sample Street 1",
            country=self.country, category=self.category, created_by=self.staff,
        )

    def test_queue_save_search_filters_and_no_listing_write(self):
        self.client.force_login(self.staff)
        save_url = reverse("admin:one_record_import_queue_save")
        response = self.client.post(save_url, {
            "source_id": self.source["source_id"], "name": "Fixture Taxi", "city_name": "Brussels",
            "address": "Sample Street 1", "country": self.country.pk, "category": self.category.pk,
        })
        self.assertEqual(response.status_code, 302)
        item = ImportQueueItem.objects.get()
        self.assertEqual(item.status, "pending")
        self.assertEqual(item.source_url, self.source["source_url"])
        self.assertEqual(Business.objects.count(), 0)
        self.assertEqual(ImportedSource.objects.count(), 0)
        queue_url = reverse("admin:one_record_import_importqueueitem_changelist")
        response = self.client.get(queue_url, {"q": "Fixture", "country__id__exact": self.country.pk,
                                               "category__id__exact": self.category.pk})
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Fixture Taxi")
        self.assertContains(response, "Review source")
        self.assertContains(response, "Brussels")
        self.assertContains(response, f"country_id={self.country.pk}")
        self.assertContains(response, "city_query=Brussels")
        self.assertEqual(self.client.get(queue_url, {"q": "Absent"}).context["cl"].result_count, 0)

    def test_queue_cannot_save_an_already_imported_source(self):
        Business.objects.create(name="Existing", slug="existing", country=self.country, city=self.city,
                                category=self.category, source="openstreetmap", external_id=self.source["source_id"],
                                is_published=False)
        self.client.force_login(self.staff)
        response = self.client.post(reverse("admin:one_record_import_queue_save"), {
            "source_id": self.source["source_id"], "name": "Fixture Taxi", "country": self.country.pk,
        })
        self.assertContains(response, "already belongs to an imported listing")
        self.assertEqual(ImportQueueItem.objects.count(), 0)

    def test_queue_skip_and_return_require_post(self):
        item = self.save_queue_fixture()
        self.client.force_login(self.staff)
        skip_url = reverse("admin:one_record_import_queue_status", args=[item.pk, "skip"])
        self.assertEqual(self.client.get(skip_url).status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.status, "pending")
        self.assertEqual(self.client.post(skip_url, {"reason": "Needs location review"}).status_code, 302)
        item.refresh_from_db()
        self.assertEqual(item.status, "skipped")
        self.assertEqual(item.skip_reason, "Needs location review")
        return_url = reverse("admin:one_record_import_queue_status", args=[item.pk, "return"])
        self.assertEqual(self.client.post(return_url).status_code, 302)
        item.refresh_from_db()
        self.assertEqual(item.status, "pending")
        self.assertEqual(item.skip_reason, "")
        self.assertEqual(Business.objects.count(), 0)

    def test_confirmed_import_completes_queue_and_points_to_next_pending(self):
        first = self.save_queue_fixture()
        second = self.save_queue_fixture(source_id="osm:node/987654322", name="Second Taxi")
        self.client.force_login(self.staff)
        response = self.client.post(reverse("admin:one_record_import_one"), {
            "token": source_token(self.source, []), "name": "Fixture Taxi", "address": "Sample Street 1",
            "postal_code": "1000", "country": self.country.pk, "city": self.city.pk,
            "category": self.category.pk, "website": "https://fixture.invalid", "confirm_creation": "on",
        })
        self.assertContains(response, "Next pending record")
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.status, "completed")
        self.assertFalse(first.business.is_published)
        self.assertEqual(second.status, "pending")
        self.assertContains(response, "source=osm%3Anode%2F987654322")

    def test_queue_requires_staff(self):
        self.assertEqual(self.client.get(reverse("admin:one_record_import_importqueueitem_changelist")).status_code, 302)
        self.assertEqual(self.client.get(reverse("admin:one_record_import_queue_save")).status_code, 302)

    def test_missing_city_admin_path_exact_match_and_publish_choice_without_import(self):
        nl = Country.objects.create(name="Netherlands", code="NL", slug="netherlands")
        staff = get_user_model().objects.create_superuser(username="city-review-admin", password="test")
        self.client.force_login(staff)
        source = {**self.source, "source_id": "osm:node/1003841645",
                  "source_url": "https://www.openstreetmap.org/node/1003841645",
                  "name": "Showboat", "city_name": "Alkmaar", "country_code": ""}
        url = reverse("admin:one_record_import_one")
        with patch("one_record_import.admin.fetch_source", return_value=source):
            missing = self.client.get(url, {"source": source["source_id"], "country_id": nl.pk,
                                            "city_query": "Alkmaar"})
        self.assertEqual(missing.status_code, 200)
        self.assertContains(missing, "No matching city is registered")
        self.assertEqual(missing.context["city_options"], [])
        self.assertFalse(missing.context["selected_city_id"])
        add_url = missing.context["city_add_url"]
        self.assertIn(reverse("admin:listings_city_add"), add_url)
        self.assertIn("name=Alkmaar", add_url)
        self.assertNotIn("checked", re.search(r'<input[^>]*name="is_published"[^>]*>', missing.content.decode()).group(0))
        self.assertIn('autocomplete="off"', missing.content.decode())
        add = self.client.get(add_url)
        self.assertEqual(add.status_code, 200)
        self.assertContains(add, "Alkmaar")
        created = self.client.post(reverse("admin:listings_city_add"), {
            "country": nl.pk, "name": "Alkmaar", "slug": "alkmaar",
        })
        self.assertEqual(created.status_code, 302)
        city = City.objects.get(country=nl, slug="alkmaar")
        City.objects.create(country=nl, name="Alkmaardam", slug="alkmaardam")
        with patch("one_record_import.admin.fetch_source", return_value=source):
            reviewed = self.client.get(url, {"source": source["source_id"], "country_id": nl.pk,
                                             "city_query": "Alkmaar"})
        self.assertEqual(reviewed.context["selected_city_id"], city.pk)
        self.assertContains(reviewed, f'value="{city.pk}" selected')
        self.assertNotContains(reviewed, '<option value="">Select a matching city</option>')
        self.assertFalse(Business.objects.exists())
        blank_post = {"token": reviewed.context["form"]["token"].value(), "name": "Showboat",
                      "country": nl.pk, "city": "", "city_query": "Alkmaar", "category": self.category.pk}
        restored = self.client.post(url, blank_post)
        self.assertContains(restored, "Correct the highlighted fields")
        self.assertNotIn("city", restored.context["form"].errors)
        self.assertEqual(restored.context["form"].data["city"], str(city.pk))
        self.assertEqual(restored.context["selected_city_id"], city.pk)
        self.assertFalse(Business.objects.exists())
        data = {"token": reviewed.context["form"]["token"].value(), "name": "Showboat",
                "address": "Sample Street 1", "country": nl.pk, "city": city.pk,
                "category": self.category.pk, "website": "", "is_published": "on"}
        invalid_checked = self.client.post(url, data)
        self.assertContains(invalid_checked, "Correct the highlighted fields")
        self.assertIn("checked", re.search(r'<input[^>]*name="is_published"[^>]*>', invalid_checked.content.decode()).group(0))
        self.assertEqual(invalid_checked.context["selected_city_id"], city.pk)
        data.pop("is_published")
        invalid_unchecked = self.client.post(url, data)
        self.assertNotIn("checked", re.search(r'<input[^>]*name="is_published"[^>]*>', invalid_unchecked.content.decode()).group(0))
        self.assertFalse(Business.objects.exists())
