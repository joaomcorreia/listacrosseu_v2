from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("content", "0003_sectionbusinesspick")]
    operations = [migrations.CreateModel(name="LandingPage", fields=[
        ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
        ("internal_name", models.CharField(max_length=200)), ("public_title", models.CharField(max_length=250)),
        ("slug", models.SlugField(max_length=200)), ("hero_image", models.URLField(blank=True)), ("intro", models.TextField(blank=True)),
        ("seo_title", models.CharField(blank=True, max_length=250)), ("meta_description", models.CharField(blank=True, max_length=320)),
        ("published", models.BooleanField(default=False)), ("published_at", models.DateTimeField(blank=True, null=True)),
        ("updated_at", models.DateTimeField(auto_now=True)),
        ("category", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="landing_pages", to="listings.category")),
        ("city", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="landing_pages", to="listings.city")),
        ("country", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="landing_pages", to="listings.country")),
        ("page", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="landing", to="content.page")),
    ], options={"ordering": ["-updated_at"]}), migrations.AddConstraint(model_name="landingpage", constraint=models.UniqueConstraint(fields=("slug", "country"), name="unique_landing_country_slug"))]
