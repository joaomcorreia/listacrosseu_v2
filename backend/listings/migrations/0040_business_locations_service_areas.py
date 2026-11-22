from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("listings", "0039_localize_restaurant_hierarchy_slugs")]

    operations = [
        migrations.CreateModel(
            name="BusinessPhysicalLocation",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("label", models.CharField(blank=True, max_length=120)),
                ("address", models.CharField(blank=True, max_length=255)),
                ("postal_code", models.CharField(blank=True, max_length=20)),
                ("phone", models.CharField(blank=True, max_length=80)),
                ("latitude", models.FloatField(blank=True, null=True)),
                ("longitude", models.FloatField(blank=True, null=True)),
                ("is_primary", models.BooleanField(default=False)),
                ("business", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="physical_locations", to="listings.business")),
                ("city", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="business_physical_locations", to="listings.city")),
                ("country", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="business_physical_locations", to="listings.country")),
            ],
            options={"ordering": ["is_primary", "city__name", "id"]},
        ),
        migrations.CreateModel(
            name="BusinessServiceArea",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("label", models.CharField(blank=True, max_length=120)),
                ("business", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="service_areas", to="listings.business")),
                ("city", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="business_service_areas", to="listings.city")),
                ("country", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="business_service_areas", to="listings.country")),
            ],
            options={"ordering": ["country__name", "city__name", "id"]},
        ),
        migrations.AddConstraint(model_name="businessphysicallocation", constraint=models.UniqueConstraint(fields=("business", "city", "address"), name="unique_business_physical_location")),
        migrations.AddConstraint(model_name="businessservicearea", constraint=models.CheckConstraint(condition=models.Q(country__isnull=False) | models.Q(city__isnull=False), name="service_area_has_country_or_city")),
    ]
