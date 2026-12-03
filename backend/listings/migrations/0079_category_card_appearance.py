from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0078_homepage_recovery_controls")]

    operations = [
        migrations.AddField(
            model_name="category",
            name="card_appearance",
            field=models.JSONField(blank=True, default=dict, help_text="Optional directory card appearance overrides."),
        ),
        migrations.CreateModel(
            name="CategoryCardDefaults",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("key", models.CharField(default="default", max_length=32, unique=True)),
                ("appearance", models.JSONField(blank=True, default=dict)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
        ),
    ]
