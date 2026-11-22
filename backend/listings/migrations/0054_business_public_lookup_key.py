from django.db import migrations, models


def require_sqlite(apps, schema_editor):
    if schema_editor.connection.vendor != "sqlite":
        raise RuntimeError("Public identity maintenance must be implemented for this database before migration.")


def populate_and_guard(apps, schema_editor):
    from listings.public_identity import public_lookup_key_v1

    Business = apps.get_model("listings", "Business")
    manager = Business.objects.using(schema_editor.connection.alias)
    batch = []
    for business in manager.only("id", "name", "slug", "public_lookup_key").order_by("pk").iterator(chunk_size=500):
        business.public_lookup_key = public_lookup_key_v1(business.name, business.slug, business.pk)
        batch.append(business)
        if len(batch) == 500:
            manager.bulk_update(batch, ["public_lookup_key"], batch_size=250)
            batch = []
    if batch:
        manager.bulk_update(batch, ["public_lookup_key"], batch_size=250)
    schema_editor.execute("""
        CREATE TRIGGER business_public_key_insert AFTER INSERT ON listings_business
        BEGIN
          UPDATE listings_business SET public_lookup_key = listacross_public_key_v1(NEW.name, NEW.slug, NEW.id)
          WHERE id = NEW.id;
        END
    """)
    schema_editor.execute("""
        CREATE TRIGGER business_public_key_identity_update AFTER UPDATE OF name, slug ON listings_business
        WHEN OLD.name IS NOT NEW.name OR OLD.slug IS NOT NEW.slug
        BEGIN
          UPDATE listings_business SET public_lookup_key = listacross_public_key_v1(NEW.name, NEW.slug, NEW.id)
          WHERE id = NEW.id;
        END
    """)


def remove_guards(apps, schema_editor):
    schema_editor.execute("DROP TRIGGER IF EXISTS business_public_key_identity_update")
    schema_editor.execute("DROP TRIGGER IF EXISTS business_public_key_insert")


class Migration(migrations.Migration):
    dependencies = [("listings", "0053_business_moderation_visibility")]
    operations = [
        migrations.RunPython(require_sqlite, migrations.RunPython.noop),
        migrations.AddField(
            model_name="business", name="public_lookup_key",
            field=models.CharField(max_length=300, default="", db_default="", editable=False),
        ),
        migrations.RunPython(populate_and_guard, remove_guards),
        migrations.AddIndex(model_name="business", index=models.Index(fields=["country", "city", "public_lookup_key"], name="business_location_public_key")),
        migrations.AddIndex(model_name="business", index=models.Index(fields=["public_lookup_key"], name="business_public_key")),
    ]
