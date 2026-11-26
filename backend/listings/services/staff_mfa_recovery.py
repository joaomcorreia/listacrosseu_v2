"""Audited local emergency recovery for one explicitly selected staff user."""
from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.db.models import F

from listings.models import StaffMFARecoveryCode, StaffMFARecoveryEvent, StaffMFAState
from listings.models import StaffTOTPDevice


ALLOWED_RESET_REASONS = {"lost_devices", "lost_recovery_codes", "suspected_compromise"}


@transaction.atomic
def reset_staff_mfa_for_recovery(*, username, operator_os_user, reason_code):
    """Clear one staff account's factors and invalidate every MFA assurance.

    The caller is the local management command, which requires exact account
    confirmation. This function never authenticates a user or creates a session.
    """
    if reason_code not in ALLOWED_RESET_REASONS:
        raise ValueError("A supported recovery reason is required.")
    User = get_user_model()
    target = User.objects.select_for_update().filter(username=username).first()
    if target is None or not (target.is_staff or target.is_superuser):
        raise PermissionDenied("The selected account is not a staff account.")
    state, _ = StaffMFAState.objects.select_for_update().get_or_create(user_id=target.pk)
    previous_version = state.security_version
    next_version = previous_version + 1

    # Delete factor material, retaining a disabled versioned state so all old
    # assurance cookies fail closed and the next login requires enrollment.
    StaffTOTPDevice.objects.filter(state=state).delete()
    StaffMFARecoveryCode.objects.filter(state=state).delete()
    StaffMFAState.objects.filter(pk=state.pk).update(
        enabled=False,
        security_version=F("security_version") + 1,
    )
    event = StaffMFARecoveryEvent.objects.create(
        target_user=target,
        target_username=target.get_username(),
        operator_os_user=(operator_os_user or "unknown-local-operator")[:150],
        action="emergency_reset",
        reason_code=reason_code,
        security_version_before=previous_version,
        security_version_after=next_version,
    )
    return event
