"""Single integration boundary for future billing; no payment provider calls."""
from django.db import transaction
from listings.models import Business
PLAN_LIMITS = {"generated_single": 1, "generated_multilingual": 4}


def website_entitlement(website):
    plan = website.entitlement_plan if website else "none"
    state = website.entitlement_state if website else "expired"
    limit = PLAN_LIMITS.get(plan, 0)
    active = state == "active" and limit > 0
    publication = website.current_publication if website and website.current_publication_id else None
    published_count = len(publication.document['languages']['enabled']) if publication else 0
    return {"plan": plan, "state": state, "max_languages": limit, "can_publish": active, "can_serve": active and published_count <= limit}


def require_publication_entitlement(website, language_count):
    entitlement = website_entitlement(website)
    if not entitlement["can_publish"]:
        raise ValueError("An active generated website entitlement is required to publish. Your draft is retained.")
    if language_count > entitlement["max_languages"]:
        raise ValueError(f"Your plan allows {entitlement['max_languages']} enabled language(s). Reduce enabled languages or change entitlement before publishing.")


@transaction.atomic
def set_website_entitlement(website, plan, state):
    """Trusted internal hook. Future verified billing events call this boundary.

    Inactive states immediately suspend serving/new publication in this proof.
    No content, publication pointer, or directory Business fields are changed.
    """
    if plan not in {"none", *PLAN_LIMITS} or state not in {"active", "past_due", "cancelled", "expired"}:
        raise ValueError("Unknown website entitlement.")
    Business.objects.select_for_update().get(pk=website.business_id)
    website.entitlement_plan, website.entitlement_state = plan, state
    website.save(update_fields=["entitlement_plan", "entitlement_state"])
