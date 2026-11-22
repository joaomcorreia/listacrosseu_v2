"""Create fictional owners in the isolated integration database only."""
from copy import deepcopy
import json
from pathlib import Path
import shutil

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from listings.models import Business, BusinessClaimRequest, City, Country, GeneratedWebsiteDraft
from listings.services.generated_engine_business import persistable_state, shared_business_data


class Command(BaseCommand):
    help = "Seed the explicitly isolated local website integration profile (idempotent)."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG or not getattr(settings, "GENERATED_ENGINE_INTEGRATION", False):
            raise CommandError("Use config.settings.generated_engine_integration only.")
        expected = settings.GENERATED_ENGINE_STORE.parent / "integration.sqlite3"
        if Path(settings.DATABASES["default"]["NAME"]).resolve() != expected.resolve():
            raise CommandError("The local seed refuses any other database.")
        fixture = json.loads(settings.GENERATED_ENGINE_FIXTURE.read_text(encoding="utf-8"))
        country, _ = Country.objects.get_or_create(name="Belgium", defaults={"code": "BE"})
        city, _ = City.objects.get_or_create(country=country, slug="antwerpen", defaults={"name": "Antwerpen"})
        for letter, name in (("a", "Mesa & Mar"), ("b", "Neighbour Kitchen")):
            user, created = get_user_model().objects.get_or_create(username=f"website-owner-{letter}", defaults={"email": f"owner-{letter}@local.example"})
            if created:
                user.set_password("LocalDraft-2026!")
                user.save()
            shared = fixture["shared"]
            business, created = Business.objects.get_or_create(slug=f"local-website-proof-{letter}", defaults={
                "name": name, "country": country, "city": city, "tier": "claimed", "is_published": False,
                "address": shared["address"], "phone": shared["phone"], "business_contact_email": f"hello-{letter}@mesa-mar.example",
                "latitude": shared["location"]["latitude"], "longitude": shared["location"]["longitude"],
                "description": fixture["localized"]["en"]["about"]["body"],
                "premium_sidebar": {"opening_hours": shared["hours"]},
            })
            BusinessClaimRequest.objects.get_or_create(listing=business, owner=user, defaults={"name": name, "email": user.email, "business_name": name, "status": "verified"})
            if created:
                assets = {}
                for key, asset in shared["media"].items():
                    relative = f"generated_website_media/{business.pk}/seed-{key}.png"
                    destination = Path(settings.MEDIA_ROOT) / relative
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    origin = settings.GENERATED_ENGINE_FIXTURE.parents[3] / "public" / asset["src"].lstrip("/")
                    shutil.copyfile(origin, destination)
                    assets[key] = {"src": f"/media/{relative}"}
                business.image_url = assets["table"]["src"]
                business.premium_images = [asset["src"] for asset in assets.values()]
                business.save(update_fields=["image_url", "premium_images"])
                record = GeneratedWebsiteDraft.objects.create(business=business, media=assets)
                document = deepcopy(fixture)
                document["id"] = f"business-{business.pk}"
                document["shared"] = shared_business_data(business, document)
                document["localized"]["de"] = json.loads((Path(__file__).resolve().parents[2] / "fixtures" / "generated_engine_de.json").read_text(encoding="utf-8"))
                record.document = persistable_state(business, document)
                record.save(update_fields=["document", "updated_at"])
            self.stdout.write(f"{user.username} / LocalDraft-2026! -> business {business.pk}: /local-generated-engine/businesses/{business.pk}/editor")
