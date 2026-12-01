from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("listings", "0076_customer_dashboard_announcement"),
    ]

    operations = [
        migrations.AddField(
            model_name="micrositesectiondefault",
            name="link_color",
            field=models.CharField(blank=True, max_length=7, null=True),
        ),
        migrations.AddField(
            model_name="micrositesectiondefault",
            name="link_hover_color",
            field=models.CharField(blank=True, max_length=7, null=True),
        ),
    ]
