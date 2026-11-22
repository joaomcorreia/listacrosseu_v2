from django.core.management.base import BaseCommand
from django.db import transaction

from listings.claim_flow import approve_claim_for_publication, claimed_listing_container
from listings.models import BusinessClaimRequest


def publication_issues(claim):
    """Return lifecycle gaps for one verified claim without changing data."""
    issues = []
    business = claim.listing
    if business is None:
        return ["missing linked Business"]

    claimed = claimed_listing_container(business)
    draft = claimed.get("draft")
    published = claimed.get("published")
    if business.tier != "claimed":
        issues.append('Business tier is not "claimed"')
    if not business.is_published:
        issues.append("Business is not published")
    if not isinstance(draft, dict):
        issues.append("claimed-listing draft is missing")
    if not isinstance(published, dict):
        issues.append("claimed published snapshot is missing")
    if claimed.get("status") != "published":
        issues.append('claimed-listing status is not "published"')
    return issues


class Command(BaseCommand):
    help = "Audit verified claims and optionally repair incomplete public claimed-listing publication lifecycles."

    def add_arguments(self, parser):
        parser.add_argument(
            "--apply",
            action="store_true",
            help="Apply repairs using the canonical claim publication service. Defaults to dry run.",
        )

    def handle(self, *args, **options):
        apply_repairs = options["apply"]
        claims = BusinessClaimRequest.objects.filter(status="verified").select_related("listing").order_by("pk")
        checked = healthy = needs_repair = repaired = errors = 0

        self.stdout.write("Mode: APPLY" if apply_repairs else "Mode: DRY RUN")
        for claim in claims:
            checked += 1
            issues = publication_issues(claim)
            if not issues:
                healthy += 1
                continue

            needs_repair += 1
            listing_label = f"Business {claim.listing_id}" if claim.listing_id else "no Business"
            self.stdout.write(
                f"Claim {claim.pk} ({listing_label}, {claim.email}): " + "; ".join(issues)
            )
            if not apply_repairs:
                continue

            try:
                with transaction.atomic():
                    locked = (
                        BusinessClaimRequest.objects.select_for_update()
                        .select_related("listing")
                        .get(pk=claim.pk)
                    )
                    if locked.status != "verified":
                        raise ValueError("claim is no longer verified")
                    approve_claim_for_publication(locked)
                repaired += 1
            except (BusinessClaimRequest.DoesNotExist, ValueError) as exc:
                errors += 1
                self.stderr.write(self.style.ERROR(f"Claim {claim.pk}: repair failed: {exc}"))

        self.stdout.write(f"verified claims checked: {checked}")
        self.stdout.write(f"already healthy: {healthy}")
        self.stdout.write(f"needs repair: {needs_repair}")
        self.stdout.write(f"repaired: {repaired}")
        self.stdout.write(f"errors: {errors}")
