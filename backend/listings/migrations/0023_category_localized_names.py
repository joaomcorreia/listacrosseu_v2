from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0022_business_additional_categories")]

    operations = [
        migrations.AddField(
            model_name="category",
            name="localized_names",
            field=models.JSONField(blank=True, default=dict, help_text="Optional display labels keyed by supported language code; identity remains id/slug."),
        ),
    ]
