"""Publication gates shared by verification, owner and staff workflows."""
from listings.models import BusinessSubmissionReview, CategorySuggestion
from django.db.models import Q


def submission_publication_block_reason(claim, *, require_approval_state=True):
    business = getattr(claim, "listing", None)
    if business is None or business.source != "owner_created":
        return "Only a new owner-created submission can use this approval flow."
    if claim.status != "verified" or not claim.owner_id:
        return "The claimant must verify account ownership before publication."
    if not claim.owner.is_active or claim.owner.email.casefold() != claim.email.casefold():
        return "The verified owner relationship is not valid."

    review = BusinessSubmissionReview.objects.filter(claim_id=claim.pk).first()
    if review:
        if review.status == "rejected":
            return "This submission was rejected and cannot be published."
        if require_approval_state and review.requires_approval and review.status != "approved":
            return "This submission is waiting for authorized staff approval."

    if business.moderation_visibility == "prohibited":
        return "This business is blocked by moderation."
    category = business.category
    if (
        category is None
        or not category.is_public
        or category.slug == "uncategorized"
        or category.visibility_mode == "prohibited"
    ):
        return "The business needs an approved public category before publication."
    if business.additional_categories.filter(
        Q(is_public=False) | Q(visibility_mode="prohibited")
    ).exists():
        return "A restricted additional category must be removed before publication."
    if CategorySuggestion.objects.filter(listing=business, status="pending").exists():
        return "A category suggestion is awaiting moderation."
    return ""


def submission_review_state(claim):
    return BusinessSubmissionReview.objects.filter(claim_id=claim.pk).first()
