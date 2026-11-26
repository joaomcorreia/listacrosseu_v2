from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("listings", "0067_microsite_page_order")]

    operations = [
        migrations.AlterField(
            model_name="stafftotpdevice",
            name="state",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="devices",
                to="listings.staffmfastate",
            ),
        ),
        migrations.AddField(
            model_name="stafftotpdevice",
            name="device_name",
            field=models.CharField(blank=True, default="", max_length=80),
        ),
    ]
