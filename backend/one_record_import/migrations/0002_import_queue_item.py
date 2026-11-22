from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("one_record_import", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ImportQueueItem",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("source", models.CharField(default="openstreetmap", max_length=32)),
                ("source_id", models.CharField(max_length=255, unique=True)),
                ("source_url", models.URLField(max_length=500)),
                ("name", models.CharField(max_length=255)),
                ("city_name", models.CharField(blank=True, max_length=120)),
                ("address", models.CharField(blank=True, max_length=255)),
                ("status", models.CharField(choices=[("pending", "Pending review"), ("skipped", "Skipped"), ("completed", "Imported")], db_index=True, default="pending", max_length=16)),
                ("skip_reason", models.CharField(blank=True, max_length=500)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("reviewed_at", models.DateTimeField(blank=True, null=True)),
                ("business", models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, to="listings.business")),
                ("category", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, to="listings.category")),
                ("country", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, to="listings.country")),
                ("created_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="saved_import_candidates", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ("created_at", "id"), "verbose_name": "Import queue item", "verbose_name_plural": "Import queue"},
        ),
    ]
