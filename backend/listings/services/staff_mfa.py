"""Staff authenticator provisioning and RFC 6238 TOTP verification."""
import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote, urlencode

from listings.services.staff_mfa_storage import load_totp_secret


class MFAQRConfigurationError(Exception):
    """The QR encoder is not installed or failed to generate a code."""


def generate_totp_secret():
    """Generate 160 bits of random key material for a unique authenticator."""
    return secrets.token_bytes(20)


def _totp_at(secret, counter):
    digest = hmac.new(secret, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return f"{value % 1_000_000:06d}"


def match_totp_counter(secret, submitted_code, *, timestamp=None, window=1):
    """Return the matching 30-second counter, allowing one step of clock drift."""
    code = str(submitted_code or "").strip()
    if len(code) != 6 or not code.isascii() or not code.isdigit():
        return None
    current = int((time.time() if timestamp is None else timestamp) // 30)
    matched = None
    for counter in range(max(0, current - window), current + window + 1):
        if hmac.compare_digest(_totp_at(secret, counter), code):
            matched = counter
    return matched


def match_device_totp_counter(device, submitted_code, *, timestamp=None):
    return match_totp_counter(load_totp_secret(device), submitted_code, timestamp=timestamp)


def base32_secret(secret):
    return base64.b32encode(bytes(secret)).decode("ascii").rstrip("=")


def provisioning_uri(secret, *, issuer, account, device_name="Authenticator"):
    """Build the interoperable Google/Microsoft Authenticator Key URI."""
    label = f"{quote(issuer, safe='')}:{quote(f'{account} ({device_name})', safe='')}"
    return "otpauth://totp/" + label + "?" + urlencode({
        "secret": base32_secret(secret),
        "issuer": issuer,
        "algorithm": "SHA1",
        "digits": "6",
        "period": "30",
    })


def provisioning_qr_matrix(uri):
    """Return QR modules as JSON-safe booleans for inline SVG rendering."""
    try:
        import qrcode

        qr = qrcode.QRCode(version=None, error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=6, border=4)
        qr.add_data(uri)
        qr.make(fit=True)
        modules = qr.get_matrix()
        return [[bool(cell) for cell in row] for row in modules]
    except Exception as exc:
        raise MFAQRConfigurationError("Staff authenticator QR generation is unavailable.") from exc
