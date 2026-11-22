from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("listings", "0051_backfill_businessclaimrequest_owner"),
    ]

    operations = [
        migrations.AddField(
            model_name="category",
            name="visibility_mode",
            field=models.CharField(
                choices=[
                    ("normal", "Normal"),
                    ("search_only", "Search only"),
                    ("prohibited", "Prohibited"),
                ],
                db_index=True,
                default="normal",
                help_text="Controls whether this category participates in passive discovery or only explicit relevant search.",
                max_length=20,
            ),
        ),
    ]
