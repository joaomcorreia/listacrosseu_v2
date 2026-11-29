"""Request-wide staff MFA enforcement primitives.

Enforcement is opt-in. When enabled, staff may use only the explicit MFA
bootstrap paths until a session carries fresh, user-bound MFA assurance.
"""
import logging
import re
from urllib.parse import urlencode

from django.conf import settings
from django.db import DatabaseError
from django.http import HttpResponseRedirect, JsonResponse
from django.urls import Resolver404, resolve
from django.utils import timezone
from django.views.static import serve
from rest_framework.authentication import BasicAuthentication
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import APIException, AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAuthenticatedOrReadOnly
from rest_framework.permissions import BasePermission

from listings.models import StaffMFAState
from listings.services.staff_mfa_storage import (
    MFAEncryptionConfigurationError,
    MFASecretIntegrityError,
    load_totp_secret,
    validate_encryption_configuration,
)

logger = logging.getLogger(__name__)

_ASSURANCE_USER = "staff_mfa_assurance_user_id"
_ASSURANCE_VERSION = "staff_mfa_assurance_security_version"
_ASSURANCE_ROLE = "staff_mfa_assurance_role"
_ASSURANCE_AT = "staff_mfa_assurance_at"
_PUBLIC_SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def _is_public_api_request(request):
    """Resolve the endpoint and exempt only requests its permissions expose publicly.

    Public API operations must remain available when a staff browser sends an
    unassured session cookie. AllowAny is public for its configured methods;
    IsAuthenticatedOrReadOnly is public only for safe methods. Resolve current
    permissions so method-specific endpoints remain protected.
    """
    try:
        callback = resolve(request.path_info).func
        view_class = getattr(callback, "cls", None)
        if view_class is None:
            return False
        initkwargs = getattr(callback, "initkwargs", {})
        permission_override = initkwargs.get("permission_classes")
        view = view_class(**({"permission_classes": permission_override} if permission_override is not None else {}))
        view.request = request
        permission_types = tuple(type(permission) for permission in view.get_permissions())
    except (Resolver404, AttributeError, TypeError, ValueError):
        return False

    public_permissions = (AllowAny, IsAuthenticatedOrReadOnly)
    allowed_permissions = (*public_permissions, StaffMFAEnforcementPermission)
    has_allow_any = any(issubclass(permission, AllowAny) for permission in permission_types)
    has_public_read = (
        request.method in _PUBLIC_SAFE_METHODS
        and any(issubclass(permission, IsAuthenticatedOrReadOnly) for permission in permission_types)
    )
    return (
        (has_allow_any or has_public_read)
        and all(issubclass(permission, allowed_permissions) for permission in permission_types)
    )


def _is_public_api_request_marked(request):
    django_request = getattr(request, "_request", request)
    return bool(getattr(django_request, "_staff_mfa_public_api", False))


def _is_public_media_request(request):
    """Allow safe requests to the media route that Django already serves publicly.

    Local development routes media through Django's static ``serve`` view. A
    staff session cookie is also forwarded by the frontend proxy, so MFA must
    not turn these already-public image reads into 403s. Resolve the URL first
    to avoid exempting similarly named application routes, and leave writes
    and protected views under normal MFA enforcement.
    """
    if request.method not in {"GET", "HEAD"}:
        return False
    media_url = str(getattr(settings, "MEDIA_URL", "/media/") or "/media/")
    media_path = media_url if media_url.startswith("/") else f"/{media_url}"
    if not request.path_info.startswith(media_path):
        return False
    try:
        return resolve(request.path_info).func is serve
    except Resolver404:
        return False


def _mark_public_api_request(request, user):
    django_request = getattr(request, "_request", request)
    django_request._staff_mfa_public_api = True
    django_request._staff_mfa_policy_cache = (getattr(user, "pk", None), True)

# These paths are intentionally narrow. Actual handlers must still validate
# credentials, CSRF, rate limits, and the requested operation.
_PRE_MFA_PATHS = (
    re.compile(r"^/api/security/mfa/enroll/$"),
    re.compile(r"^/api/security/mfa/challenge/$"),
    re.compile(r"^/api/security/mfa/logout/$"),
    re.compile(r"^/api/listings/security/mfa/enroll/$"),
    re.compile(r"^/api/listings/security/mfa/challenge/$"),
    re.compile(r"^/api/listings/security/mfa/logout/$"),
    re.compile(r"^/api/dashboard/logout/$"),
    re.compile(r"^/api/listings/dashboard/logout/$"),
    re.compile(r"^/api/security/mfa/recovery/verify/$"),
    re.compile(r"^/api/listings/security/mfa/recovery/verify/$"),
    re.compile(r"^/admin/logout/$"),
)
_ENROLLMENT_PATHS = {"/api/security/mfa/enroll/", "/api/listings/security/mfa/enroll/"}


def staff_privilege_signature(user):
    """Return current Django staff roles; never trust a role cached in session."""
    return f"{int(bool(user.is_staff))}:{int(bool(user.is_superuser))}"


def is_staff_identity(user):
    return bool(user and getattr(user, "is_authenticated", False) and (
        getattr(user, "is_staff", False) or getattr(user, "is_superuser", False)
    ))


def is_pre_mfa_path(path):
    return any(pattern.fullmatch(path) for pattern in _PRE_MFA_PATHS)


def clear_staff_mfa_assurance(request):
    for key in (_ASSURANCE_USER, _ASSURANCE_VERSION, _ASSURANCE_ROLE, _ASSURANCE_AT):
        request.session.pop(key, None)


def mark_staff_mfa_assured(request, user, state):
    """Record assurance after a caller has successfully verified an MFA proof.

    This helper deliberately does not verify a submitted code. It must be
    called only by a challenge handler after that handler validates a current
    TOTP/recovery proof and its replay/one-time-use conditions.
    """
    if not is_staff_identity(user) or state.user_id != user.pk or not state.enabled:
        raise ValueError("A current enabled staff MFA state is required.")
    device = state.devices.filter(confirmed=True).order_by("pk").first()
    if not device:
        raise ValueError("A confirmed staff MFA device is required.")
    load_totp_secret(device)  # fail closed if keys, ciphertext, or integrity are invalid
    request.session.cycle_key()
    request.session[_ASSURANCE_USER] = user.pk
    request.session[_ASSURANCE_VERSION] = state.security_version
    request.session[_ASSURANCE_ROLE] = staff_privilege_signature(user)
    request.session[_ASSURANCE_AT] = timezone.now().timestamp()
    request.session.modified = True


def staff_has_current_assurance(request, user):
    """Re-evaluate staff role, MFA state, key configuration and session proof."""
    if not is_staff_identity(user):
        clear_staff_mfa_assurance(request)
        return True

    try:
        validate_encryption_configuration()
        state = StaffMFAState.objects.prefetch_related("devices").get(user_id=user.pk)
        device = state.devices.filter(confirmed=True).order_by("pk").first()
        if not device:
            return False
        if not state.enabled:
            return False
        # Validate the configured key version and ciphertext integrity on each
        # request. AES-GCM decryption is local and ensures removed keys or
        # tampered storage cannot leave stale sessions authorized.
        load_totp_secret(device)
    except StaffMFAState.DoesNotExist:
        return False

    assurance_at = request.session.get(_ASSURANCE_AT)
    try:
        assurance_age = timezone.now().timestamp() - float(assurance_at)
    except (TypeError, ValueError):
        return False
    maximum_age = int(getattr(settings, "STAFF_MFA_SESSION_ASSURANCE_MAX_AGE_SECONDS", 12 * 60 * 60))
    return (
        0 <= assurance_age <= maximum_age
        and
        request.session.get(_ASSURANCE_USER) == user.pk
        and request.session.get(_ASSURANCE_VERSION) == state.security_version
        and request.session.get(_ASSURANCE_ROLE) == staff_privilege_signature(user)
    )


class StaffMFAEnforcementPolicy:
    """One policy shared by request middleware and DRF permission checks."""

    @staticmethod
    def enabled():
        return bool(getattr(settings, "STAFF_MFA_ENFORCEMENT_ENABLED", False))

    @classmethod
    def is_allowed(cls, request, user):
        django_request = getattr(request, "_request", request)
        cache = getattr(django_request, "_staff_mfa_policy_cache", None)
        user_id = getattr(user, "pk", None)
        if cache and cache[0] == user_id:
            return cache[1]
        if not cls.enabled():
            return True
        if _is_public_api_request_marked(request):
            django_request._staff_mfa_policy_cache = (user_id, True)
            return True
        if _is_public_media_request(django_request):
            django_request._staff_mfa_policy_cache = (user_id, True)
            return True
        if not is_staff_identity(user):
            if getattr(user, "is_authenticated", False):
                clear_staff_mfa_assurance(request)
            django_request._staff_mfa_policy_cache = (user_id, True)
            return True
        if request.path_info in {
            "/api/security/mfa/logout/", "/api/listings/security/mfa/logout/",
            "/api/dashboard/logout/", "/api/listings/dashboard/logout/", "/admin/logout/",
        }:
            django_request._staff_mfa_policy_cache = (user_id, True)
            return True
        validate_encryption_configuration()
        if request.path_info in _ENROLLMENT_PATHS:
            already_enrolled = StaffMFAState.objects.filter(user_id=user.pk, enabled=True).exists()
            # Password-only sessions may enroll an account with no active MFA.
            # Adding devices to an already-protected account requires a fresh
            # assurance, preventing enrollment from becoming an MFA reset path.
            allowed = not already_enrolled or staff_has_current_assurance(request, user)
        else:
            allowed = is_pre_mfa_path(request.path_info) or staff_has_current_assurance(request, user)
        django_request._staff_mfa_policy_cache = (user_id, allowed)
        return allowed


class StaffMFAEnforcementMiddleware:
    """Protect all Django, admin, and DRF request paths for staff accounts."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if StaffMFAEnforcementPolicy.enabled():
            user = getattr(request, "user", None)
            if user is not None and getattr(user, "is_authenticated", False):
                if is_staff_identity(user) and _is_public_api_request(request):
                    _mark_public_api_request(request, user)
                    return self.get_response(request)
                try:
                    allowed = StaffMFAEnforcementPolicy.is_allowed(request, user)
                except (MFAEncryptionConfigurationError, MFASecretIntegrityError, DatabaseError):
                    logger.exception("Staff MFA enforcement could not validate the current security state")
                    return JsonResponse(
                        {"detail": "Staff MFA security configuration is unavailable."},
                        status=503,
                    )
                if not allowed:
                    if request.path_info.startswith("/admin/") and "text/html" in request.headers.get("Accept", ""):
                        frontend = str(getattr(settings, "FRONTEND_SITE_URL", "")).rstrip("/")
                        if frontend:
                            query = urlencode({"next": request.path_info})
                            response = HttpResponseRedirect(f"{frontend}/en/staff-mfa?{query}")
                            response["Cache-Control"] = "no-store"
                            return response
                    return JsonResponse(
                        {"detail": "Staff MFA verification is required."},
                        status=403,
                    )
        return self.get_response(request)


class StaffMFAEnforcementPermission(BasePermission):
    """DRF default permission guard, including APIViews using AllowAny."""

    def has_permission(self, request, view):
        if not StaffMFAEnforcementPolicy.enabled() or not is_staff_identity(request.user):
            return True
        try:
            return StaffMFAEnforcementPolicy.is_allowed(request, request.user)
        except (MFAEncryptionConfigurationError, MFASecretIntegrityError, DatabaseError):
            logger.exception("Staff MFA enforcement could not validate the current API security state")
            return False


class StaffMFAAwareSessionAuthentication(SessionAuthentication):
    """Apply MFA checks even on DRF views that explicitly use AllowAny."""

    def authenticate(self, request):
        authenticated = super().authenticate(request)
        if authenticated is None:
            return None
        user, auth = authenticated
        if StaffMFAEnforcementPolicy.enabled() and is_staff_identity(user):
            if _is_public_api_request(request):
                _mark_public_api_request(request, user)
                return user, auth
            try:
                if not StaffMFAEnforcementPolicy.is_allowed(request, user):
                    raise AuthenticationFailed("Staff MFA verification is required.")
            except (MFAEncryptionConfigurationError, MFASecretIntegrityError, DatabaseError):
                logger.exception("Staff MFA enforcement could not validate the current session")
                raise StaffMFASecurityUnavailable()
        return user, auth


class StaffMFASecurityUnavailable(APIException):
    status_code = 503
    default_detail = "Staff MFA security configuration is unavailable."
    default_code = "staff_mfa_unavailable"


class StaffMFAAwareBasicAuthentication(BasicAuthentication):
    """Prevent stateless HTTP Basic credentials from asserting staff MFA."""

    def authenticate_credentials(self, userid, password, request=None):
        user, auth = super().authenticate_credentials(userid, password, request)
        if StaffMFAEnforcementPolicy.enabled() and is_staff_identity(user):
            if _is_public_api_request_marked(request) or _is_public_api_request(request):
                _mark_public_api_request(request, user)
            else:
                raise AuthenticationFailed("Staff accounts must use an MFA-assured session.")
        return user, auth

