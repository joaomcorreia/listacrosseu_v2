from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("one_record_import", "0002_import_queue_item"),
    ]

    operations = [
        migrations.AddField(
            model_name="importqueueitem",
            name="origin_dataset",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="importqueueitem",
            name="source_snapshot",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AlterField(
            model_name="importqueueitem",
            name="status",
            field=models.CharField(
                choices=[
                    ("pending", "Pending review"),
                    ("held", "Source review required"),
                    ("skipped", "Skipped"),
                    ("completed", "Imported"),
                ],
                db_index=True,
                default="pending",
                max_length=16,
            ),
        ),
    ]
