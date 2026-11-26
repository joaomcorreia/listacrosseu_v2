from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("listings", "0059_microsite_translation_system")]
    operations = [
        migrations.AddField("micrositesectiondefault", "background_mode", models.CharField(max_length=12, blank=True, null=True)),
        migrations.AddField("micrositesectiondefault", "gradient_color_1", models.CharField(max_length=7, blank=True, null=True)),
        migrations.AddField("micrositesectiondefault", "gradient_color_2", models.CharField(max_length=7, blank=True, null=True)),
        migrations.AddField("micrositesectiondefault", "gradient_direction", models.CharField(max_length=20, blank=True, null=True)),
        migrations.AddField("micrositesectiondefault", "border_width", models.PositiveSmallIntegerField(blank=True, null=True)),
        migrations.AddField("micrositesectiondefault", "text_color", models.CharField(max_length=7, blank=True, null=True)),
        migrations.AddField("micrositesectiondefault", "available_to_businesses", models.BooleanField(default=True)),
    ]
