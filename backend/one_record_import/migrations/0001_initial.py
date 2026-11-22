from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [
        ("listings", "0058_one_record_source_guard"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.CreateModel(
            name="ImportedSource",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("source_id", models.CharField(max_length=255, unique=True)),
                ("source_url", models.URLField(max_length=500)),
                ("imported_at", models.DateTimeField(auto_now_add=True)),
                ("raw_tags", models.JSONField(blank=True, default=dict)),
                ("business", models.OneToOneField(on_delete=django.db.models.deletion.PROTECT, related_name="one_record_source", to="listings.business")),
                ("imported_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
            ],
        ),
    ]
