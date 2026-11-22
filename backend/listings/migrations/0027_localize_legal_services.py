from django.db import migrations
from django.utils.text import slugify


def populate(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    category = Category.objects.filter(slug="legal-services", is_public=True).first()
    if not category:
        return
    values = ("Legal Services", "Serviços Jurídicos", "Juridische diensten", "Services juridiques", "Rechtsdienstleistungen", "Servicios jurídicos")
    languages = ("en", "pt", "nl", "fr", "de", "es")
    category.localized_names = dict(zip(languages, values))
    category.localized_slugs = dict(zip(languages, (slugify(value) for value in values)))
    category.save(update_fields=["localized_names", "localized_slugs"])


class Migration(migrations.Migration):
    dependencies = [("listings", "0026_refine_localized_category_labels")]
    operations = [migrations.RunPython(populate, migrations.RunPython.noop)]
