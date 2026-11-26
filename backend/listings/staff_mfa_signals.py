"""Invalidate assured staff sessions when Django staff roles change."""
from django.apps import apps
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import DatabaseError
from django.db.models import F
from django.db.models.signals import pre_save
from django.dispatch import receiver
from django.utils import timezone


@receiver(pre_save, sender=get_user_model(), dispatch_uid="listings.staff_mfa.role_snapshot")
def snapshot_staff_privileges(sender, instance, raw=False, update_fields=None, **kwargs):
    if raw or instance._state.adding:
        return
    fields = None if update_fields is None else set(update_fields)
    check_roles = fields is None or bool({"is_staff", "is_superuser"}.intersection(fields))
    check_password = fields is None or "password" in fields
    if not check_roles and not check_password:
        return
    try:
        previous = sender.objects.filter(pk=instance.pk).values("is_staff", "is_superuser", "password").first()
    except DatabaseError:
        if getattr(settings, "STAFF_MFA_ENFORCEMENT_ENABLED", False):
            raise
        previous = None
    if previous:
        roles_changed = check_roles and (previous["is_staff"], previous["is_superuser"]) != (instance.is_staff, instance.is_superuser)
        password_changed = check_password and previous["password"] != instance.password
        if not roles_changed and not password_changed:
            return
        # Bump before saving the credential/role change. If the user save later fails,
        # existing sessions are merely forced to reauthenticate, which is the
        # safe failure mode. If enforcement is active and version invalidation
        # cannot be guaranteed, refuse the credential or privilege change.
        try:
            StaffMFAState = apps.get_model("listings", "StaffMFAState")
            StaffMFAState.objects.filter(user_id=instance.pk).update(
                security_version=F("security_version") + 1,
                updated_at=timezone.now(),
            )
        except DatabaseError:
            if getattr(settings, "STAFF_MFA_ENFORCEMENT_ENABLED", False):
                raise
