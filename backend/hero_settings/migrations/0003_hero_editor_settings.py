from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("hero_settings", "0002_uitextgroup_uitexttranslation")]
    operations = [
        migrations.AddField(
            model_name="heroeffectsettings",
            name="flag_positions",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="heroeffectsettings",
            name="scene_settings",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
