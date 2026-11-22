from django.db import migrations, models

SEED = [{'key': 'account_verification', 'subject': 'Confirm your ListAcross EU account', 'text_body': 'Confirm your account by opening this link:\n\n{{verification_url}}\n\nThis link expires in 24 hours.', 'enabled': True}, {'key': 'password_reset', 'subject': 'Reset your ListAcross EU password', 'text_body': 'Reset your password by opening this link:\n\n{{reset_url}}\n\nThis link expires in 1 hour.', 'enabled': True}, {'key': 'listing_submission', 'subject': 'We received your ListAcross EU listing', 'text_body': 'We received your listing for {{business_name}}. We will notify you when it is approved.', 'enabled': True}, {'key': 'listing_approval', 'subject': 'Your ListAcross EU claim was approved', 'text_body': 'Your claim for {{business_name}} has been approved and is now publicly claimed on ListAcross EU.{{listing_link}}', 'enabled': True}, {'key': 'category_approval', 'subject': 'Your ListAcross EU category suggestion was approved', 'text_body': 'Your category suggestion "{{category_name}}" has been approved on ListAcross EU.{{category_applied_text}}{{listing_link}}', 'enabled': True}]


def seed_defaults(apps, schema_editor):
    model = apps.get_model('transactional_emails', 'EmailTemplate')
    for row in SEED:
        model.objects.using(schema_editor.connection.alias).get_or_create(key=row['key'], defaults={k: v for k, v in row.items() if k != 'key'})


class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [
        migrations.CreateModel(name='EmailTemplate', fields=[
            ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
            ('key', models.CharField(max_length=64, unique=True)),
            ('subject', models.CharField(max_length=255)),
            ('text_body', models.TextField()),
            ('enabled', models.BooleanField(default=True)),
            ('updated_at', models.DateTimeField(auto_now=True)),
        ], options={'ordering': ['key']}),
        migrations.RunPython(seed_defaults, migrations.RunPython.noop),
    ]
