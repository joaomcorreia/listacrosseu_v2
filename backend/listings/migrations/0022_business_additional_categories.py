from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0021_consolidate_cafe_categories")]

    operations = [
        migrations.AddField(
            model_name="business",
            name="additional_categories",
            field=models.ManyToManyField(
                blank=True,
                help_text="Optional additional public categories; application logic limits this to two.",
                related_name="additional_businesses",
                to="listings.category",
            ),
        ),
    ]
