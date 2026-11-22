from django.db import migrations


ENGLISH_CHILD_SLUGS = {
    "african-restaurant": "african-restaurants",
    "asian-restaurants": "asian-restaurants",
    "brazilian-restaurant": "brazilian-restaurants",
    "chinese-restaurant": "chinese-restaurants",
    "french-restaurants": "french-restaurants",
    "greek-restaurant": "greek-restaurants",
    "indian-restaurant": "indian-restaurants",
    "international-restaurant": "international-restaurants",
    "italian-restaurants": "italian-restaurants",
    "japanese-restaurant": "japanese-restaurants",
    "korean-restaurant": "korean-restaurants",
    "lebanese-restaurant": "lebanese-restaurants",
    "mediterranean-restaurant": "mediterranean-restaurants",
    "mexican-restaurant": "mexican-restaurants",
    "middle-eastern-restaurant": "middle-eastern-restaurants",
    "moroccan-restaurant": "moroccan-restaurants",
    "pizza-restaurants": "pizza-restaurants",
    "portuguese-restaurant": "portuguese-restaurants",
    "spanish-restaurant": "spanish-restaurants",
    "thai-restaurant": "thai-restaurants",
    "turkish-restaurant": "turkish-restaurants",
    "vietnamese-restaurant": "vietnamese-restaurants",
}


def update_restaurant_slugs(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    parent = Category.objects.filter(slug="restaurant").first()
    if parent:
        slugs = dict(parent.localized_slugs or {})
        slugs.update({"en": "restaurants", "pt": "restaurantes", "nl": "restaurants", "fr": "restaurants", "de": "restaurants", "es": "restaurantes"})
        parent.localized_slugs = slugs
        parent.save(update_fields=["localized_slugs"])
    for slug, english_slug in ENGLISH_CHILD_SLUGS.items():
        category = Category.objects.filter(slug=slug).first()
        if category:
            slugs = dict(category.localized_slugs or {})
            slugs["en"] = english_slug
            category.localized_slugs = slugs
            category.save(update_fields=["localized_slugs"])


class Migration(migrations.Migration):
    dependencies = [("listings", "0038_category_hierarchy")]
    operations = [migrations.RunPython(update_restaurant_slugs, migrations.RunPython.noop)]
