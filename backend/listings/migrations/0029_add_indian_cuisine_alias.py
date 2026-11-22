from django.db import migrations


def add_alias(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    CategoryAlias = apps.get_model("listings", "CategoryAlias")
    category = Category.objects.filter(slug="indian-restaurant").first()
    if not category:
        return
    normalized = "indische kueche"
    CategoryAlias.objects.get_or_create(
        normalized_term=normalized,
        defaults={"category": category, "term": "indische kueche"},
    )


class Migration(migrations.Migration):
    dependencies = [("listings", "0028_cuisine_restaurant_categories")]
    operations = [migrations.RunPython(add_alias, migrations.RunPython.noop)]
