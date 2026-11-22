from django.core.management.base import BaseCommand, CommandError

from listings.city_slugs import generated_city_slug
from listings.models import City


class Command(BaseCommand):
    help = "Preview or repair one city's empty URL slug without changing its location."

    def add_arguments(self, parser):
        parser.add_argument("--city-id", type=int, required=True)
        parser.add_argument(
            "--apply",
            action="store_true",
            help="Persist the generated slug. Without this flag the command is read-only.",
        )

    def handle(self, *args, **options):
        city_id = options["city_id"]
        try:
            city = City.objects.select_related("country").get(pk=city_id)
        except City.DoesNotExist as exc:
            raise CommandError(f"City {city_id} does not exist") from exc

        if city.slug.strip():
            self.stdout.write(
                f"No change: city={city.pk} slug={city.slug!r} country_id={city.country_id}"
            )
            return

        proposed = generated_city_slug(city.name, city.pk)
        collision = City.objects.filter(country_id=city.country_id, slug=proposed).exclude(pk=city.pk).exists()
        if collision:
            raise CommandError(
                f"Proposed slug {proposed!r} already exists in country {city.country_id}; no change made"
            )

        safe_name = city.name.encode("ascii", "backslashreplace").decode("ascii")
        safe_country = city.country.name.encode("ascii", "backslashreplace").decode("ascii")
        self.stdout.write(
            f"city_id={city.pk} name={safe_name!r} country_id={city.country_id} "
            f"country={safe_country!r} empty_slug -> {proposed!r}"
        )
        if not options["apply"]:
            self.stdout.write("Dry run only; pass --apply to save this slug.")
            return

        original_country_id = city.country_id
        city.slug = proposed
        city.save(update_fields=["slug"])
        city.refresh_from_db()
        if city.country_id != original_country_id:
            raise CommandError("City-country relation changed unexpectedly")
        self.stdout.write(self.style.SUCCESS(f"Updated city {city.pk}; country_id remains {city.country_id}."))
