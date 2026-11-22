from django.db import migrations


def backfill_claim_owners(apps, schema_editor):
    Claim = apps.get_model("listings", "BusinessClaimRequest")
    User = apps.get_model("auth", "User")
    for claim in Claim.objects.filter(status="verified", owner__isnull=True).iterator():
        owner = User.objects.filter(email__iexact=claim.email, is_active=True).order_by("id").first()
        if owner:
            Claim.objects.filter(pk=claim.pk, owner__isnull=True).update(owner_id=owner.pk)


class Migration(migrations.Migration):
    dependencies = [("listings", "0050_businessclaimrequest_owner")]

    operations = [migrations.RunPython(backfill_claim_owners, migrations.RunPython.noop)]
