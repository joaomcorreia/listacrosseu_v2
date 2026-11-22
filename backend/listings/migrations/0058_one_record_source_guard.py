from django.db import migrations, models
from django.db.models import Q


class Migration(migrations.Migration):
    dependencies = [("listings", "0057_verification_funnel")]

    operations = [
        # Django's SQLite AddField/AddConstraint rebuild Business and discard
        # production migration 0054's custom public-identity triggers.
        # Both changes must be done in place against production SQLite 3.45.
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.RunSQL(
                    sql='ALTER TABLE "listings_business" ADD COLUMN "source_url" varchar(500) NOT NULL DEFAULT \'\'',
                    reverse_sql='ALTER TABLE "listings_business" DROP COLUMN "source_url"',
                ),
                migrations.RunSQL(
                    sql=(
                        'CREATE UNIQUE INDEX "unique_osm_business_source_id" '
                        'ON "listings_business" ("source", "external_id") '
                        'WHERE "source" = \'openstreetmap\' AND "external_id" <> \'\''
                    ),
                    reverse_sql='DROP INDEX "unique_osm_business_source_id"',
                ),
            ],
            state_operations=[
                migrations.AddField(
                    model_name="business", name="source_url",
                    field=models.URLField(blank=True, max_length=500, db_default=""),
                ),
                migrations.AddConstraint(
                    model_name="business",
                    constraint=models.UniqueConstraint(
                        fields=("source", "external_id"),
                        condition=Q(source="openstreetmap") & ~Q(external_id=""),
                        name="unique_osm_business_source_id",
                    ),
                ),
            ],
        ),
    ]
