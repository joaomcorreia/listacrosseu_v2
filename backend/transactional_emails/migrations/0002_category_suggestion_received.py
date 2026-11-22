from django.db import migrations


def seed(apps, schema_editor):
    apps.get_model('transactional_emails', 'EmailTemplate').objects.using(schema_editor.connection.alias).get_or_create(
        key='category_suggestion_received', defaults={
            'subject': 'Thank you for your category suggestion',
            'text_body': 'Thank you for suggesting {{category_name}} for ListAcross EU.\n\nWe\u2019ve received your suggestion and will review it.\n\nIf approved, the category may be added to your listing and made available to other businesses on ListAcross EU.\n\nThank you for helping us improve the directory.',
            'enabled': True,
        })


class Migration(migrations.Migration):
    dependencies = [('transactional_emails', '0001_initial')]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
