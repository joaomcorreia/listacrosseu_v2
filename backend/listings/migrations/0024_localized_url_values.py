from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0023_category_localized_names")]

    operations = [
        migrations.AddField(model_name="country", name="localized_names", field=models.JSONField(blank=True, default=dict)),
        migrations.AddField(model_name="country", name="localized_slugs", field=models.JSONField(blank=True, default=dict)),
        migrations.AddField(model_name="category", name="localized_slugs", field=models.JSONField(blank=True, default=dict, help_text="Optional stable URL slugs keyed by language code; canonical slug remains the fallback.")),
    ]
