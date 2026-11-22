"""Account-level limits for businesses managed through the dashboard."""

from django.db.models import Q

from .models import BusinessClaimRequest


MAX_MANAGED_BUSINESSES = 3
BUSINESS_LIMIT_ERROR = (
    "You can manage up to 3 businesses with one ListAcrossEU account. "
    "Remove an existing business before adding another one."
)


def managed_business_ids(user):
    """Return distinct owned and pending-claim Business IDs for a user."""
    if not user or not getattr(user, "is_authenticated", False):
        return set()
    return set(
        BusinessClaimRequest.objects.filter(
            listing_id__isnull=False, status__in=("pending", "verified")
        ).filter(
            Q(owner=user) | Q(owner__isnull=True, email__iexact=user.email)
        ).values_list("listing_id", flat=True)
    )


def business_limit_status(user, additional_business_id=None):
    ids = managed_business_ids(user)
    count = len(ids)
    exempt = bool(user and (getattr(user, "is_staff", False) or getattr(user, "is_superuser", False)))
    already_managed = additional_business_id is not None and additional_business_id in ids
    allowed = exempt or already_managed or count < MAX_MANAGED_BUSINESSES
    return {
        "count": count,
        "limit": MAX_MANAGED_BUSINESSES,
        "exempt": exempt,
        "allowed": allowed,
        "error": "" if allowed else BUSINESS_LIMIT_ERROR,
    }
