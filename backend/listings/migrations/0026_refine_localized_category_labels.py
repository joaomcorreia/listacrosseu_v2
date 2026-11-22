from importlib import import_module

from django.db import migrations
from django.utils.text import slugify


LANGUAGES = ("en", "pt", "nl", "fr", "de", "es")


def refine(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    translations = import_module("listings.migrations.0025_populate_localized_taxonomy").CATEGORY_TRANSLATIONS
    used = {language: set() for language in LANGUAGES}
    for category in Category.objects.filter(is_public=True).order_by("id"):
        values = translations.get(category.slug, tuple(category.name for _ in LANGUAGES))
        names = dict(zip(LANGUAGES, values))
        slugs = {}
        for language, value in names.items():
            base = slugify(value) or category.slug
            candidate = base
            suffix = 2
            while candidate in used[language]:
                candidate = f"{base}-{suffix}"
                suffix += 1
            used[language].add(candidate)
            slugs[language] = candidate
        category.localized_names = names
        category.localized_slugs = slugs
        category.save(update_fields=["localized_names", "localized_slugs"])


class Migration(migrations.Migration):
    dependencies = [("listings", "0025_populate_localized_taxonomy")]
    operations = [migrations.RunPython(refine, migrations.RunPython.noop)]
