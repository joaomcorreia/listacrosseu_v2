from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0046_country_image")]

    operations = [
        migrations.CreateModel(
            name="ListAcrossEUSocialSettings",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("networks", models.JSONField(blank=True, default=list)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
        ),
    ]
