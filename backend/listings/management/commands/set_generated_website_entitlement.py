from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from listings.models import Business, GeneratedWebsiteDraft
from listings.services.generated_engine_entitlements import set_website_entitlement, PLAN_LIMITS


class Command(BaseCommand):
    help = "Set an internal entitlement in the isolated local proof database only."

    def add_arguments(self, parser):
        parser.add_argument("business_id", type=int)
        parser.add_argument("plan", choices=["none", *PLAN_LIMITS])
        parser.add_argument("state", choices=["active", "past_due", "cancelled", "expired"])

    @transaction.atomic
    def handle(self, business_id, plan, state, **options):
        if not (settings.DEBUG and getattr(settings, "GENERATED_ENGINE_INTEGRATION", False) and getattr(settings, "GENERATED_ENGINE_PUBLICATION_LOCAL", False)):
            raise CommandError("This command is restricted to the isolated local integration profile.")
        business = Business.objects.select_for_update().get(pk=business_id)
        website, _ = GeneratedWebsiteDraft.objects.get_or_create(business=business)
        set_website_entitlement(website, plan, state)
        self.stdout.write(f"Local website {business_id}: {plan} / {state}. No billing action performed.")
