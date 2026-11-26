from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0061_businessclaimrequest_private_draft")]

    operations = [
        migrations.AddField(
            model_name="registrationguard",
            name="rate_window_started_at",
            field=models.DateTimeField(blank=True, db_index=True, null=True),
        ),
        migrations.AddField(
            model_name="registrationguard",
            name="rate_count",
            field=models.PositiveIntegerField(default=0),
        ),
    ]
