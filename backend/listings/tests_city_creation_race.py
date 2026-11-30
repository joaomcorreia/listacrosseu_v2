from unittest.mock import patch

from django.db import IntegrityError
from django.test import TestCase

from listings.api.dashboard import _resolve_or_create_city
from listings.models import City, Country


class ResolveOrCreateCityRaceTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Race Test Country", code="RTC", slug="race-test-country")

    def test_returns_city_created_by_concurrent_request_after_unique_conflict(self):
        manager = City.objects
        create = manager.create
        filter_cities = manager.filter
        competing_city = None

        def insert_competing_city(*args, **kwargs):
            nonlocal competing_city
            competing_city = create(country_id=self.country.pk, name="Race City")
            return filter_cities(*args, **kwargs)

        with (
            patch.object(manager, "create", side_effect=IntegrityError("simulated unique-key race")),
            patch.object(manager, "filter", side_effect=insert_competing_city),
        ):
            resolved = _resolve_or_create_city(country=self.country, name="  Race   City ")

        self.assertIsNotNone(competing_city)
        self.assertEqual(resolved.pk, competing_city.pk)
        self.assertEqual(City.objects.filter(country=self.country).count(), 1)

    def test_reraises_integrity_error_when_no_matching_city_won_the_race(self):
        with patch.object(City.objects, "create", side_effect=IntegrityError("unrelated unique-key conflict")):
            with self.assertRaises(IntegrityError):
                _resolve_or_create_city(country=self.country, name="Race City")
