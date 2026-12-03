from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("listings", "0077_microsite_link_colors")]

    operations = [
        migrations.AddField(
            model_name="category",
            name="card_image",
            field=models.ImageField(blank=True, null=True, upload_to="category_cards/%Y/%m/"),
        ),
        migrations.AddField(
            model_name="category",
            name="icon_image",
            field=models.ImageField(blank=True, help_text="Optional optimized transparent icon for the homepage Popular Categories carousel.", null=True, upload_to="category_icons/%Y/%m/"),
        ),
        migrations.AddField(
            model_name="category",
            name="homepage_popular_order",
            field=models.PositiveSmallIntegerField(blank=True, db_index=True, help_text="Explicit homepage Popular Categories position; blank means not selected.", null=True),
        ),
        migrations.AddField(
            model_name="city",
            name="image",
            field=models.ImageField(blank=True, help_text="Optional canonical image for public city cards", null=True, upload_to="city_media/%Y/%m/"),
        ),
        migrations.AddField(
            model_name="city",
            name="homepage_popular_order",
            field=models.PositiveSmallIntegerField(blank=True, db_index=True, help_text="Explicit homepage Popular Cities position; blank means not selected.", null=True),
        ),
        migrations.CreateModel(
            name="HomepageCategoryGroup",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("position", models.PositiveSmallIntegerField(db_index=True, default=0)),
                ("active", models.BooleanField(default=True)),
                ("parent_category", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="homepage_category_groups", to="listings.category")),
            ],
            options={
                "ordering": ["position", "pk"],
                "constraints": [models.UniqueConstraint(fields=("parent_category",), name="unique_homepage_category_group_parent")],
            },
        ),
        migrations.CreateModel(
            name="HomepageCategoryGroupItem",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("position", models.PositiveSmallIntegerField(default=0)),
                ("category", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="homepage_category_group_items", to="listings.category")),
                ("group", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="items", to="listings.homepagecategorygroup")),
            ],
            options={
                "ordering": ["position", "pk"],
                "constraints": [models.UniqueConstraint(fields=("group", "category"), name="unique_homepage_category_group_item")],
            },
        ),
    ]
