from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0048_accountcancellationaudit")]
    operations = [migrations.CreateModel(
        name="MicrositeSectionDefault",
        fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("section_key", models.CharField(max_length=40, unique=True)),
            ("background_image", models.CharField(blank=True, max_length=500)),
            ("background_color", models.CharField(blank=True, max_length=7)),
            ("overlay_color", models.CharField(blank=True, max_length=7)),
            ("overlay_opacity", models.FloatField(default=0.72)),
            ("border_color", models.CharField(blank=True, max_length=7)),
            ("updated_at", models.DateTimeField(auto_now=True)),
        ],
        options={"ordering": ["section_key"]},
    )]
