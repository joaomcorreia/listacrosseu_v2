from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0060_microsite_operations_defaults")]

    operations = [
        migrations.AddField(
            model_name="businessclaimrequest",
            name="private_draft",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
