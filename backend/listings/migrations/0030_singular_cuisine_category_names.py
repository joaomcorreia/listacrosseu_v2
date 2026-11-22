import re
import unicodedata

from django.db import migrations


def normalize(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    return re.sub(r"[^\w]+", " ", value.casefold()).strip()


def cleanup(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    CategoryAlias = apps.get_model("listings", "CategoryAlias")
    updates = {
        "french-restaurants": ("French Restaurant", ("French Restaurants", "restaurants français", "restaurants francais")),
        "italian-restaurants": ("Italian Restaurant", ("Italian Restaurants", "ristoranti italiani", "restaurants italiens")),
    }
    for slug, (name, aliases) in updates.items():
        category = Category.objects.filter(slug=slug).first()
        if not category:
            continue
        category.name = name
        category.save(update_fields=["name"])
        for term in aliases:
            normalized = normalize(term)
            if normalized and not CategoryAlias.objects.filter(normalized_term=normalized).exists():
                CategoryAlias.objects.create(category=category, term=term, normalized_term=normalized)


class Migration(migrations.Migration):
    dependencies = [("listings", "0029_add_indian_cuisine_alias")]
    operations = [migrations.RunPython(cleanup, migrations.RunPython.noop)]
