from django.core.management.base import BaseCommand

from listings.claim_flow import claimed_listing_container, refresh_published_claim_snapshot
from listings.models import Business


class Command(BaseCommand):
    help = "Audit or refresh published claimed-listing snapshots from their current drafts."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Refresh snapshots; defaults to dry run.")
        parser.add_argument("--business-id", type=int, help="Restrict the audit to one published claimed Business.")

    def handle(self, *args, **options):
        qs = Business.objects.filter(tier="claimed", is_published=True).order_by("id")
        if options.get("business_id"):
            qs = qs.filter(pk=options["business_id"])
        apply = options["apply"]
        checked = changed = refreshed = skipped = 0
        self.stdout.write("Mode: APPLY" if apply else "Mode: DRY RUN")
        for business in qs:
            checked += 1
            claimed = claimed_listing_container(business)
            draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else None
            published = claimed.get("published") if isinstance(claimed.get("published"), dict) else None
            if not draft:
                skipped += 1
                self.stdout.write(f"SKIP Business {business.id} ({business.name}): no claimed draft")
                continue
            if published == draft and str(published.get("logo_url") or "").strip():
                continue
            changed += 1
            self.stdout.write(f"REFRESH Business {business.id} ({business.name}): published snapshot differs from current draft")
            if apply:
                refresh_published_claim_snapshot(business)
                refreshed += 1
        self.stdout.write(f"published claimed businesses checked: {checked}")
        self.stdout.write(f"snapshots needing refresh: {changed}")
        self.stdout.write(f"snapshots refreshed: {refreshed}")
        self.stdout.write(f"skipped: {skipped}")
        if not apply:
            self.stdout.write("Dry run complete (no changes saved).")
