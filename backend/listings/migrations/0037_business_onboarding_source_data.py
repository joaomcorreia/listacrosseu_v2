from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0036_category_recommended_template_family")]

    operations = [
        migrations.AddField(
            model_name="business",
            name="onboarding_source_data",
            field=models.JSONField(
                blank=True,
                default=dict,
                help_text="Original factual answers collected during free Business MicroSite onboarding.",
            ),
        ),
    ]
