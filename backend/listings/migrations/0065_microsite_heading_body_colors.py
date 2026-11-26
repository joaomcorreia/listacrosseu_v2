from django.db import migrations, models


class Migration(migrations.Migration):
    # Keep this migration independent from the pending staff MFA migration.
    dependencies = [("listings", "0063_business_approval_notifications")]

    operations = [
        migrations.AddField(
            model_name="micrositesectiondefault",
            name="heading_color",
            field=models.CharField(blank=True, max_length=7, null=True),
        ),
        migrations.AddField(
            model_name="micrositesectiondefault",
            name="body_text_color",
            field=models.CharField(blank=True, max_length=7, null=True),
        ),
    ]
