from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0031_add_cuisine_plural_aliases")]
    operations = [
        migrations.AddField(model_name="city", name="localized_names", field=models.JSONField(blank=True, default=dict)),
        migrations.AddField(model_name="city", name="localized_slugs", field=models.JSONField(blank=True, default=dict)),
    ]
