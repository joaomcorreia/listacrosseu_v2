"""Staff-only authenticator enrollment, challenge, and recovery APIs."""
import logging
import re
import uuid
from datetime import timedelta

from django.conf import settings
from django.db import DatabaseError, transaction
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import BaseThrottle
from rest_framework.views import APIView

from listings.models import StaffMFAState, StaffTOTPDevice
from listings.services.staff_mfa import (
    MFAQRConfigurationError,
    generate_totp_secret,
    match_device_totp_counter,
    provisioning_qr_matrix,
    provisioning_uri,
)
from listings.services.staff_mfa_storage import (
    MFAEncryptionConfigurationError,
    MFASecretIntegrityError,
    accept_totp_counter,
    consume_recovery_code,
    issue_recovery_codes,
    load_totp_secret,
    store_totp_secret,
    validate_encryption_configuration,
)
from listings.services.staff_mfa import base32_secret
from listings.verification_funnel import SharedDatabaseThrottle
from listacrosseu_backend.staff_mfa import mark_staff_mfa_assured, staff_has_current_assurance


PENDING_DEVICE_LIFETIME = timedelta(minutes=15)
MAX_AUTHENTICATOR_DEVICES = 5
INVALID_CODE = "The code is invalid or expired. Check your authenticator and try again."
logger = logging.getLogger(__name__)


class StaffMFAAccountThrottle(SharedDatabaseThrottle):
    """Shared database rate limit keyed by authenticated staff account."""

    def get_identifier(self, request):
        user = getattr(request, "user", None)
        return f"staff-mfa-user:{user.pk}" if user and user.is_authenticated else None


class StaffMFAEnrollmentThrottle(StaffMFAAccountThrottle):
    scope = "staff_mfa_enrollment"
    limit = 8
    window_seconds = 60 * 60


class StaffMFAChallengeThrottle(StaffMFAAccountThrottle):
    scope = "staff_mfa_challenge"
    limit = 10
    window_seconds = 15 * 60


class StaffMFARecoveryThrottle(StaffMFAAccountThrottle):
    scope = "staff_mfa_recovery"
    limit = 10
    window_seconds = 60 * 60


def _private_response(data, response_status=status.HTTP_200_OK):
    response = Response(data, status=response_status)
    response["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    response["Pragma"] = "no-cache"
    response["Referrer-Policy"] = "no-referrer"
    return response


def _security_unavailable(request_id=None):
    response = _private_response(
        {"detail": "Staff security setup is temporarily unavailable. Contact your administrator."},
        status.HTTP_503_SERVICE_UNAVAILABLE,
    )
    if request_id:
        response["X-Request-ID"] = request_id
    return response


def _enrollment_failure_details(exc):
    if isinstance(exc, MFAEncryptionConfigurationError):
        category = "MFAEncryptionConfigurationError"
    elif isinstance(exc, MFAQRConfigurationError):
        category = "MFAQRConfigurationError"
    elif isinstance(exc, DatabaseError):
        category = "DatabaseError"
    else:
        category = "other"
    exception_type = re.sub(r"[^A-Za-z0-9_.]", "_", type(exc).__name__)[:80]
    return category, exception_type or "UnknownException"


def _get_state(user):
    return StaffMFAState.objects.filter(user_id=user.pk).first()


def _active_devices(state):
    return list(state.devices.filter(confirmed=True).order_by("created_at", "pk"))


@method_decorator(never_cache, name="dispatch")
class StaffMFAEnrollmentView(APIView):
    """Inspect device status, create a pending seed, confirm, or cancel it."""

    permission_classes = [IsAuthenticated, IsAdminUser]

    def get_throttles(self):
        return [StaffMFAEnrollmentThrottle()] if self.request.method == "POST" else []

    def get(self, request):
        state = _get_state(request.user)
        confirmed = _active_devices(state) if state else []
        assured = False
        if state and state.enabled:
            try:
                assured = staff_has_current_assurance(request, request.user)
            except (MFAEncryptionConfigurationError, MFASecretIntegrityError, DatabaseError):
                return _security_unavailable()
        pending = state.devices.filter(
            confirmed=False,
            created_at__gt=timezone.now() - PENDING_DEVICE_LIFETIME,
        ).count() if state else 0
        return _private_response({
            "enabled": bool(state and state.enabled),
            "devices": [{"id": device.pk, "name": device.device_name or "Authenticator"} for device in confirmed],
            "pending_count": pending,
            "can_add_device": len(confirmed) + pending < MAX_AUTHENTICATOR_DEVICES,
            "max_devices": MAX_AUTHENTICATOR_DEVICES,
            "management_verification_required": bool(state and state.enabled and not assured),
        })

    def post(self, request):
        action = str(request.data.get("action") or "start").strip().lower()
        operations = {
            "start": self._start,
            "confirm": self._confirm,
            "cancel": self._cancel,
            "remove_device": self._remove_device,
            "regenerate_recovery_codes": self._regenerate_recovery_codes,
        }
        operation = action if action in operations else "invalid_action"
        handler = operations.get(action)
        if handler is None:
            return _private_response({"detail": "The requested security action is invalid."}, status.HTTP_400_BAD_REQUEST)
        request._staff_mfa_operation = operation
        request_id = uuid.uuid4().hex
        try:
            return handler(request)
        except Exception as exc:
            category, exception_type = _enrollment_failure_details(exc)
            operation = getattr(request, "_staff_mfa_operation", operation)
            logger.error(
                "staff_mfa_enrollment_failure request_id=%s operation=%s exception_category=%s exception_type=%s",
                request_id,
                operation,
                category,
                exception_type,
            )
            return _security_unavailable(request_id)

    def _start(self, request):
        request._staff_mfa_operation = "start.validate_encryption_configuration"
        validate_encryption_configuration()
        request._staff_mfa_operation = "start.load_mfa_state"
        current_state = _get_state(request.user)
        if current_state and current_state.enabled and not staff_has_current_assurance(request, request.user):
            return _private_response({"detail": "Verify with an enrolled authenticator before changing MFA settings."}, status.HTTP_403_FORBIDDEN)
        name = str(request.data.get("device_name") or "").strip()[:80]
        request._staff_mfa_operation = "start.persist_pending_device"
        with transaction.atomic():
            state, _ = StaffMFAState.objects.get_or_create(user_id=request.user.pk)
            now = timezone.now()
            state.devices.filter(confirmed=False, created_at__lte=now - PENDING_DEVICE_LIFETIME).delete()
            active_count = state.devices.filter(confirmed=True).count()
            pending_count = state.devices.filter(confirmed=False).count()
            if active_count + pending_count >= MAX_AUTHENTICATOR_DEVICES:
                return _private_response({"detail": "The maximum number of authenticator devices has been reached."}, status.HTTP_409_CONFLICT)
            if not name:
                name = f"Authenticator {active_count + pending_count + 1}"
            device = StaffTOTPDevice.objects.create(state=state, device_name=name)
            secret = generate_totp_secret()
            store_totp_secret(device, secret)
        request._staff_mfa_operation = "start.generate_provisioning_qr"
        try:
            uri = provisioning_uri(
                secret,
                issuer="ListAcrossEU",
                account=request.user.email or request.user.get_username(),
                device_name=device.device_name,
            )
            qr_matrix = provisioning_qr_matrix(uri)
        except MFAQRConfigurationError:
            StaffTOTPDevice.objects.filter(pk=device.pk, confirmed=False).delete()
            raise
        return _private_response({
            "device_id": device.pk,
            "device_name": device.device_name,
            "secret": base32_secret(secret),
            "qr_matrix": qr_matrix,
            "expires_in_seconds": int(PENDING_DEVICE_LIFETIME.total_seconds()),
        }, status.HTTP_201_CREATED)

    def _confirm(self, request):
        current_state = _get_state(request.user)
        if current_state and current_state.enabled and not staff_has_current_assurance(request, request.user):
            return _private_response({"detail": "Verify with an enrolled authenticator before changing MFA settings."}, status.HTTP_403_FORBIDDEN)
        try:
            device_id = int(request.data.get("device_id"))
        except (TypeError, ValueError):
            return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)
        device = StaffTOTPDevice.objects.filter(
            pk=device_id, state__user_id=request.user.pk, confirmed=False,
            created_at__gt=timezone.now() - PENDING_DEVICE_LIFETIME,
        ).select_related("state").first()
        if not device:
            return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)
        counter = match_device_totp_counter(device, request.data.get("code"))
        if counter is None:
            return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            if not accept_totp_counter(device.pk, counter):
                return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)
            state = StaffMFAState.objects.select_for_update().get(pk=device.state_id)
            was_enabled = state.enabled
            device.confirmed = True
            device.save(update_fields=["confirmed", "updated_at"])
            recovery_codes = []
            if not was_enabled:
                state.enabled = True
                state.security_version += 1
                state.save(update_fields=["enabled", "security_version", "updated_at"])
                recovery_codes = issue_recovery_codes(state, count=10)
            else:
                state.security_version += 1
                state.save(update_fields=["security_version", "updated_at"])
            # The just-confirmed TOTP is fresh proof. Refresh the current
            # session against the new security version; all other sessions
            # become stale after any confirmed-device change.
            mark_staff_mfa_assured(request, request.user, state)
        response_data = {
            "enabled": True,
            "device_added": True,
            "recovery_codes_display_once": bool(recovery_codes),
        }
        if recovery_codes:
            response_data["recovery_codes"] = recovery_codes
        return _private_response(response_data)

    def _cancel(self, request):
        try:
            device_id = int(request.data.get("device_id"))
        except (TypeError, ValueError):
            return _private_response({"detail": "The pending authenticator could not be found."}, status.HTTP_404_NOT_FOUND)
        deleted, _ = StaffTOTPDevice.objects.filter(
            pk=device_id, state__user_id=request.user.pk, confirmed=False,
        ).delete()
        if not deleted:
            return _private_response({"detail": "The pending authenticator could not be found."}, status.HTTP_404_NOT_FOUND)
        return _private_response({"cancelled": True})

    def _require_recent_assurance(self, request):
        state = _get_state(request.user)
        return bool(state and state.enabled and staff_has_current_assurance(request, request.user)), state

    def _remove_device(self, request):
        assured, state = self._require_recent_assurance(request)
        if not assured:
            return _private_response({"detail": "Verify with an enrolled authenticator before changing MFA settings."}, status.HTTP_403_FORBIDDEN)
        try:
            device_id = int(request.data.get("device_id"))
        except (TypeError, ValueError):
            return _private_response({"detail": "The authenticator could not be removed."}, status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            state = StaffMFAState.objects.select_for_update().get(pk=state.pk)
            device = state.devices.select_for_update().filter(pk=device_id, confirmed=True).first()
            active_count = state.devices.filter(confirmed=True).count()
            if not device or active_count <= 1:
                return _private_response({"detail": "Keep at least one confirmed authenticator. The selected device could not be removed."}, status.HTTP_400_BAD_REQUEST)
            device.delete()
            state.security_version += 1
            state.save(update_fields=["security_version", "updated_at"])
        return _private_response({"removed": True, "reauthentication_required": True})

    def _regenerate_recovery_codes(self, request):
        assured, state = self._require_recent_assurance(request)
        if not assured:
            return _private_response({"detail": "Verify with an enrolled authenticator before changing MFA settings."}, status.HTTP_403_FORBIDDEN)
        with transaction.atomic():
            state = StaffMFAState.objects.select_for_update().get(pk=state.pk)
            recovery_codes = issue_recovery_codes(state, count=10)
            state.security_version += 1
            state.save(update_fields=["security_version", "updated_at"])
        return _private_response({
            "recovery_codes": recovery_codes,
            "recovery_codes_display_once": True,
            "reauthentication_required": True,
        })


@method_decorator(never_cache, name="dispatch")
class StaffMFAChallengeView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get_throttles(self):
        # Status reads are idempotent and run twice in Next.js development
        # Strict Mode; only submitted OTP attempts should consume the shared
        # challenge budget or contend for its database row lock.
        return [StaffMFAChallengeThrottle()] if self.request.method == "POST" else []

    def get(self, request):
        state = _get_state(request.user)
        enabled = bool(state and state.enabled)
        enforcement_enabled = bool(settings.STAFF_MFA_ENFORCEMENT_ENABLED)
        assured = False
        if enabled:
            try:
                assured = staff_has_current_assurance(request, request.user)
            except (MFAEncryptionConfigurationError, MFASecretIntegrityError, DatabaseError):
                return _security_unavailable()
        return _private_response({
            "enabled": enabled,
            "enforcement_enabled": enforcement_enabled,
            "challenge_required": bool(enforcement_enabled and enabled and not assured),
            "management_verification_required": bool(enabled and not assured),
            "enrollment_required": not enabled,
            "can_manage_devices": bool(assured or not enabled),
            "device_count": state.devices.filter(confirmed=True).count() if state else 0,
        })

    def post(self, request):
        try:
            validate_encryption_configuration()
            state = StaffMFAState.objects.get(user_id=request.user.pk, enabled=True)
            devices = _active_devices(state)
            for device in devices:
                counter = match_device_totp_counter(device, request.data.get("code"))
                if counter is not None and accept_totp_counter(device.pk, counter):
                    mark_staff_mfa_assured(request, request.user, state)
                    return _private_response({"authenticated": True})
        except StaffMFAState.DoesNotExist:
            pass
        except (MFAEncryptionConfigurationError, MFASecretIntegrityError, DatabaseError):
            return _security_unavailable()
        return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)


@method_decorator(never_cache, name="dispatch")
class StaffMFARecoveryVerificationView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]
    throttle_classes = [StaffMFARecoveryThrottle]

    def post(self, request):
        candidate = str(request.data.get("recovery_code") or "").strip()
        if not 16 <= len(candidate) <= 64:
            return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)
        try:
            validate_encryption_configuration()
            with transaction.atomic():
                state = StaffMFAState.objects.get(user_id=request.user.pk, enabled=True)
                device = state.devices.filter(confirmed=True).order_by("pk").first()
                if not device:
                    return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)
                load_totp_secret(device)
                if not consume_recovery_code(state.pk, candidate):
                    return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)
                mark_staff_mfa_assured(request, request.user, state)
        except StaffMFAState.DoesNotExist:
            return _private_response({"detail": INVALID_CODE}, status.HTTP_400_BAD_REQUEST)
        except (MFAEncryptionConfigurationError, MFASecretIntegrityError, DatabaseError):
            return _security_unavailable()
        return _private_response({"authenticated": True, "recovery_code_used": True})
