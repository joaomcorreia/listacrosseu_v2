"""Isolated MFA storage primitives. This module does not enforce authentication."""
import base64
import binascii
import json
import os
import secrets

from django.contrib.auth.hashers import PBKDF2PasswordHasher
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from listings.models import StaffMFARecoveryCode, StaffTOTPDevice


class MFAEncryptionConfigurationError(Exception):
    """Encryption keys are absent or malformed; operations must fail closed."""


class MFAKeyVersionError(MFAEncryptionConfigurationError):
    """A ciphertext references a key version not present in the configured keyring."""


class MFASecretIntegrityError(Exception):
    """Ciphertext authentication failed; never fall back to plaintext."""


def _keyring():
    raw = os.environ.get("STAFF_MFA_ENCRYPTION_KEYS", "")
    current_raw = os.environ.get("STAFF_MFA_ENCRYPTION_KEY_VERSION", "")
    if not raw or not current_raw:
        raise MFAEncryptionConfigurationError("Staff MFA encryption key configuration is missing.")
    try:
        parsed = json.loads(raw)
        current = int(current_raw)
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        raise MFAEncryptionConfigurationError("Staff MFA encryption key configuration is invalid.") from exc
    if not isinstance(parsed, dict) or current < 1:
        raise MFAEncryptionConfigurationError("Staff MFA encryption key configuration is invalid.")

    keys = {}
    try:
        for version_text, encoded in parsed.items():
            version = int(version_text)
            if version < 1 or not isinstance(encoded, str):
                raise ValueError
            key = base64.b64decode(encoded, altchars=b"-_", validate=True)
            if len(key) != 32:
                raise ValueError
            keys[version] = key
    except (ValueError, TypeError, binascii.Error) as exc:
        raise MFAEncryptionConfigurationError("Staff MFA encryption key configuration is invalid.") from exc
    if current not in keys:
        raise MFAEncryptionConfigurationError("Current staff MFA encryption key is unavailable.")
    return keys, current


def validate_encryption_configuration():
    """Fail closed when staff MFA enforcement is enabled without valid keys."""
    return _keyring()


def _aesgcm_type():
    """Load crypto support only when an encrypted secret is actually used."""
    try:
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    except ImportError as exc:
        raise MFAEncryptionConfigurationError(
            "Staff MFA encryption support is unavailable."
        ) from exc
    return AESGCM


def _aad(device, version):
    return f"listacrosseu:staff-totp:v1:{device.state.user_id}:{device.pk}:{version}".encode("ascii")


def store_totp_secret(device, secret):
    """Encrypt and persist a new seed. The caller must never log `secret`."""
    keys, current = _keyring()
    AESGCM = _aesgcm_type()
    nonce = secrets.token_bytes(12)
    ciphertext = AESGCM(keys[current]).encrypt(nonce, bytes(secret), _aad(device, current))
    device.secret_ciphertext = nonce + ciphertext
    device.encryption_key_version = current
    device.save(update_fields=("secret_ciphertext", "encryption_key_version", "updated_at"))


def load_totp_secret(device):
    """Decrypt a seed or fail closed on missing keys, wrong versions, or tampering."""
    keys, _ = _keyring()
    AESGCM = _aesgcm_type()
    from cryptography.exceptions import InvalidTag
    version = device.encryption_key_version
    if version is None or not device.secret_ciphertext:
        raise MFASecretIntegrityError("Encrypted staff MFA secret is absent.")
    key = keys.get(version)
    if key is None:
        raise MFAKeyVersionError("Staff MFA ciphertext key version is unavailable.")
    blob = bytes(device.secret_ciphertext)
    if len(blob) < 12 + 16:
        raise MFASecretIntegrityError("Encrypted staff MFA secret is malformed.")
    try:
        return AESGCM(key).decrypt(blob[:12], blob[12:], _aad(device, version))
    except InvalidTag as exc:
        raise MFASecretIntegrityError("Encrypted staff MFA secret failed integrity validation.") from exc


def rotate_totp_secret(device, target_version=None):
    """Re-encrypt with the current key; old versions remain readable during rotation."""
    keys, current = _keyring()
    AESGCM = _aesgcm_type()
    target = current if target_version is None else int(target_version)
    if target not in keys:
        raise MFAKeyVersionError("Target staff MFA encryption key version is unavailable.")
    secret = load_totp_secret(device)
    nonce = secrets.token_bytes(12)
    device.secret_ciphertext = nonce + AESGCM(keys[target]).encrypt(
        nonce, secret, _aad(device, target)
    )
    device.encryption_key_version = target
    device.save(update_fields=("secret_ciphertext", "encryption_key_version", "updated_at"))


def accept_totp_counter(device_id, counter):
    """Atomically accept a strictly increasing counter after caller validates its OTP."""
    if int(counter) < 0:
        return False
    changed = StaffTOTPDevice.objects.filter(pk=device_id).filter(
        Q(last_accepted_counter__lt=int(counter)) | Q(last_accepted_counter__isnull=True)
    ).update(last_accepted_counter=int(counter), updated_at=timezone.now())
    return changed == 1


def issue_recovery_codes(state, count=10):
    """Replace existing codes and return plaintext exactly once to the caller."""
    if not 1 <= int(count) <= 20:
        raise ValueError("Recovery-code count must be between 1 and 20.")
    issued = [secrets.token_urlsafe(16) for _ in range(int(count))]
    hasher = PBKDF2PasswordHasher()
    with transaction.atomic():
        StaffMFARecoveryCode.objects.filter(state=state).delete()
        StaffMFARecoveryCode.objects.bulk_create([
            StaffMFARecoveryCode(
                state=state,
                code_hash=hasher.encode(code, hasher.salt()),
            )
            for code in issued
        ])
    return issued


def consume_recovery_code(state_id, candidate):
    """Single-use consume via conditional UPDATE, safe against concurrent requests."""
    if not candidate:
        return False
    candidates = list(
        StaffMFARecoveryCode.objects.filter(state_id=state_id, used_at__isnull=True).only("id", "code_hash")
    )
    hasher = PBKDF2PasswordHasher()
    for record in candidates:
        if record.code_hash.startswith(hasher.algorithm + "$") and hasher.verify(candidate, record.code_hash):
            changed = StaffMFARecoveryCode.objects.filter(
                pk=record.pk, used_at__isnull=True
            ).update(used_at=timezone.now())
            return changed == 1
    return False
