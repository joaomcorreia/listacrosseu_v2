from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0047_listacrosseu_social_settings")]

    operations = [
        migrations.CreateModel(
            name="AccountCancellationAudit",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("cancelled_at", models.DateTimeField(auto_now_add=True)),
                ("linked_business_count", models.PositiveIntegerField(default=0)),
            ],
            options={"ordering": ["-cancelled_at"]},
        ),
    ]
