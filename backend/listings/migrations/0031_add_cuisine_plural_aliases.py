from django.db import migrations


PLURAL_TERMS = {
    "portuguese-restaurant": "Portuguese Restaurants",
    "indian-restaurant": "Indian Restaurants",
    "chinese-restaurant": "Chinese Restaurants",
    "italian-restaurants": "Italian Restaurants",
    "spanish-restaurant": "Spanish Restaurants",
    "french-restaurants": "French Restaurants",
    "greek-restaurant": "Greek Restaurants",
    "turkish-restaurant": "Turkish Restaurants",
    "japanese-restaurant": "Japanese Restaurants",
    "thai-restaurant": "Thai Restaurants",
    "vietnamese-restaurant": "Vietnamese Restaurants",
    "korean-restaurant": "Korean Restaurants",
    "mexican-restaurant": "Mexican Restaurants",
    "brazilian-restaurant": "Brazilian Restaurants",
    "moroccan-restaurant": "Moroccan Restaurants",
    "lebanese-restaurant": "Lebanese Restaurants",
    "middle-eastern-restaurant": "Middle Eastern Restaurants",
    "mediterranean-restaurant": "Mediterranean Restaurants",
    "african-restaurant": "African Restaurants",
    "international-restaurant": "International Restaurants",
}


def add_aliases(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    CategoryAlias = apps.get_model("listings", "CategoryAlias")
    for slug, term in PLURAL_TERMS.items():
        category = Category.objects.filter(slug=slug).first()
        if not category:
            continue
        normalized = term.casefold().replace("restaurants", "restaurants")
        CategoryAlias.objects.get_or_create(
            normalized_term=normalized,
            defaults={"category": category, "term": term},
        )


class Migration(migrations.Migration):
    dependencies = [("listings", "0030_singular_cuisine_category_names")]
    operations = [migrations.RunPython(add_aliases, migrations.RunPython.noop)]
