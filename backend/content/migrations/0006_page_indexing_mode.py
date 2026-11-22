from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("content", "0005_persist_homepage_components")]

    operations = [
        migrations.AddField(
            model_name="page",
            name="indexing_mode",
            field=models.CharField(
                choices=[("auto", "Automatic"), ("index", "Index"), ("noindex", "No index")],
                default="auto",
                help_text="SEO indexing policy for managed directory pages.",
                max_length=10,
            ),
        ),
    ]
