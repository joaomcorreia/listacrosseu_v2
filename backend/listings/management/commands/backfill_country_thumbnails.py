from django.core.management.base import BaseCommand

from listings.country_media import build_country_thumbnail
from listings.models import Country


class Command(BaseCommand):
    help = "Create optimized WebP thumbnails for existing Country.image uploads."

    def add_arguments(self, parser):
        parser.add_argument("--country-id", type=int)

    def handle(self, *args, **options):
        countries = Country.objects.exclude(image="").order_by("id")
        if options.get("country_id"):
            countries = countries.filter(pk=options["country_id"])
        created = 0
        for country in countries:
            if build_country_thumbnail(country):
                created += 1
                self.stdout.write(f"Created {country.name}")
        self.stdout.write(self.style.SUCCESS(f"Created {created} country thumbnails."))
