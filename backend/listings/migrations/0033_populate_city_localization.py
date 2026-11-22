from django.db import migrations
from django.utils.text import slugify


LANGUAGES = ("en", "pt", "nl", "fr", "de", "es")
CITY_VALUES = {
    "antwerp": ("Antwerp", "Antuérpia", "Antwerpen", "Anvers", "Antwerpen", "Amberes"),
    "brussels": ("Brussels", "Bruxelas", "Brussel", "Bruxelles", "Brüssel", "Bruselas"),
    "ghent": ("Ghent", "Gante", "Gent", "Gand", "Gent", "Gante"),
    "the-hague": ("The Hague", "Haia", "Den Haag", "La Haye", "Den Haag", "La Haya"),
    "porto": ("Porto", "Porto", "Porto", "Porto", "Porto", "Oporto"),
}


def populate(apps, schema_editor):
    City = apps.get_model("listings", "City")
    for slug, values in CITY_VALUES.items():
        city = City.objects.filter(slug=slug).first()
        if city:
            city.localized_names = dict(zip(LANGUAGES, values))
            city.localized_slugs = dict(zip(LANGUAGES, (slugify(value) for value in values)))
            city.save(update_fields=["localized_names", "localized_slugs"])


class Migration(migrations.Migration):
    dependencies = [("listings", "0032_city_localized_metadata")]
    operations = [migrations.RunPython(populate, migrations.RunPython.noop)]
