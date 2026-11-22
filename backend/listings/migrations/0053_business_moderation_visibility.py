from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0052_category_visibility_mode")]

    operations = [
        migrations.AddField(
            model_name="business",
            name="moderation_visibility",
            field=models.CharField(
                choices=[
                    ("inherit", "Inherit category/default"),
                    ("normal", "Normal"),
                    ("search_only", "Search only"),
                    ("prohibited", "Prohibited"),
                ],
                db_index=True,
                default="inherit",
                help_text="Business-level moderation override. It can only make visibility more restrictive than the category.",
                max_length=20,
            ),
        ),
    ]
