from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0049_micrositesectiondefault")]

    operations = [
        migrations.AddField(
            model_name="businessclaimrequest",
            name="owner",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=models.CASCADE,
                related_name="business_claims",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
    ]
