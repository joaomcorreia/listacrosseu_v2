from django.db import migrations, models


RESTAURANT_CHILD_SLUGS = {
    "african-restaurant", "asian-restaurants", "brazilian-restaurant",
    "chinese-restaurant", "french-restaurants", "greek-restaurant",
    "indian-restaurant", "international-restaurant", "italian-restaurants",
    "japanese-restaurant", "korean-restaurant", "lebanese-restaurant",
    "mediterranean-restaurant", "mexican-restaurant", "middle-eastern-restaurant",
    "moroccan-restaurant", "pizza-restaurants", "portuguese-restaurant",
    "spanish-restaurant", "thai-restaurant", "turkish-restaurant",
    "vietnamese-restaurant",
}


def connect_restaurant_children(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    parent = Category.objects.filter(slug="restaurant", is_public=True).first()
    if not parent:
        return
    for category in Category.objects.filter(slug__in=RESTAURANT_CHILD_SLUGS, is_public=True):
        category.parent_id = parent.id
        localized_slugs = dict(category.localized_slugs or {})
        if category.slug == "indian-restaurant":
            localized_slugs.setdefault("en", "indian-restaurants")
        if category.slug == "portuguese-restaurant":
            localized_slugs.setdefault("en", "portuguese-restaurants")
        category.localized_slugs = localized_slugs
        category.save(update_fields=["parent", "localized_slugs"])


class Migration(migrations.Migration):
    dependencies = [("listings", "0037_business_onboarding_source_data")]

    operations = [
        migrations.AddField(
            model_name="category",
            name="parent",
            field=models.ForeignKey(
                blank=True,
                help_text="Optional canonical parent category used for directory hierarchy and SEO pages.",
                null=True,
                on_delete=models.PROTECT,
                related_name="children",
                to="listings.category",
            ),
        ),
        migrations.RunPython(connect_restaurant_children, migrations.RunPython.noop),
    ]
