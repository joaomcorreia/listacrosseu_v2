from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0066_merge_staff_mfa_and_microsite_colors")]

    operations = [
        migrations.CreateModel(
            name="MicrositePageOrderSettings",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("page_order", models.JSONField(blank=True, default=list)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"verbose_name": "MicroSite page order settings"},
        ),
    ]
