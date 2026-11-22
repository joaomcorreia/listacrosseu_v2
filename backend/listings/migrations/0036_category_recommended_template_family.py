from django.db import migrations, models


RECOMMENDATIONS = {
    "classic-business": {
        "accounting-firms", "bookkeeper", "business-consultants", "creative-services",
        "digital-marketing", "financial-adviser", "graphic-designer", "insurance-agencies",
        "insurance-broker", "it-services", "legal-services", "photographer", "property-management",
        "real-estate-agencies", "tax-adviser", "technology", "web-development", "website-design",
    },
    "service-pro": {
        "auto-repair", "builder", "car-dealers", "carpenter", "cleaning-service", "driving-school",
        "electrician", "handyman", "hvac-heating-services", "locksmith", "moving-company",
        "musical-instruments-repair", "painter", "plumber", "roofer", "tyre-shop",
    },
    "barber": {"barber", "beauty-salon", "hair-salon"},
}


def populate_recommendations(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    for family, slugs in RECOMMENDATIONS.items():
        Category.objects.filter(slug__in=slugs).update(recommended_template_family=family)


def clear_recommendations(apps, schema_editor):
    apps.get_model("listings", "Category").objects.update(recommended_template_family="")


class Migration(migrations.Migration):
    dependencies = [("listings", "0035_add_business_traffic_daily")]

    operations = [
        migrations.AddField(
            model_name="category",
            name="recommended_template_family",
            field=models.CharField(
                blank=True,
                help_text="Optional starting Generated Website family recommendation; availability is checked separately.",
                max_length=50,
            ),
        ),
        migrations.RunPython(populate_recommendations, clear_recommendations),
    ]
