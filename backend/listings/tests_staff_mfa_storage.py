import base64
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import PBKDF2PasswordHasher
from django.db import close_old_connections, connection
from django.test import TestCase, TransactionTestCase

from listings.models import StaffMFARecoveryCode, StaffMFAState, StaffTOTPDevice
from listings.services.staff_mfa_storage import (
    MFAEncryptionConfigurationError,
    MFAKeyVersionError,
    MFASecretIntegrityError,
    accept_totp_counter,
    consume_recovery_code,
    issue_recovery_codes,
    load_totp_secret,
    rotate_totp_secret,
    store_totp_secret,
)


def encoded_key(byte):
    return base64.urlsafe_b64encode(bytes([byte]) * 32).decode("ascii")


def env_keyring(keys, current):
    return patch.dict(os.environ, {
        "STAFF_MFA_ENCRYPTION_KEYS": keys,
        "STAFF_MFA_ENCRYPTION_KEY_VERSION": str(current),
    })


class StaffMFAStorageTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="mfa-storage-test")
        self.state = StaffMFAState.objects.create(user=self.user)
        self.device = StaffTOTPDevice.objects.create(state=self.state)

    def test_encrypted_secret_is_ciphertext_in_database(self):
        seed = b"totp-seed-that-must-not-appear-in-database"
        with env_keyring('{"1":"' + encoded_key(1) + '"}', 1):
            store_totp_secret(self.device, seed)
            self.device.refresh_from_db()
            self.assertEqual(load_totp_secret(self.device), seed)
        raw = bytes(StaffTOTPDevice.objects.values_list("secret_ciphertext", flat=True).get(pk=self.device.pk))
        self.assertNotIn(seed, raw)
        self.assertEqual(self.device.encryption_key_version, 1)

    def test_dual_read_then_rotation_reencrypts_to_current_key(self):
        seed = b"rotation-test-seed"
        keyring = '{"1":"' + encoded_key(1) + '","2":"' + encoded_key(2) + '"}'
        with env_keyring(keyring, 1):
            store_totp_secret(self.device, seed)
        with env_keyring(keyring, 2):
            self.device.refresh_from_db()
            self.assertEqual(load_totp_secret(self.device), seed)
            rotate_totp_secret(self.device)
            self.device.refresh_from_db()
            self.assertEqual(self.device.encryption_key_version, 2)
            self.assertEqual(load_totp_secret(self.device), seed)

    def test_key_missing_invalid_version_and_tampering_fail_closed(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(MFAEncryptionConfigurationError):
                load_totp_secret(self.device)
        with env_keyring('{"1":"' + encoded_key(1) + '"}', 1):
            store_totp_secret(self.device, b"secret")
        with env_keyring('{"2":"' + encoded_key(2) + '"}', 2):
            with self.assertRaises(MFAKeyVersionError):
                load_totp_secret(self.device)
        with env_keyring('{"1":"' + encoded_key(1) + '"}', 1):
            blob = bytearray(self.device.secret_ciphertext)
            blob[-1] ^= 1
            StaffTOTPDevice.objects.filter(pk=self.device.pk).update(secret_ciphertext=bytes(blob))
            self.device.refresh_from_db()
            with self.assertRaises(MFASecretIntegrityError):
                load_totp_secret(self.device)

    def test_invalid_key_fails_closed(self):
        with env_keyring('{"1":"not-a-valid-32-byte-key"}', 1):
            with self.assertRaises(MFAEncryptionConfigurationError):
                store_totp_secret(self.device, b"secret")

    def test_recovery_codes_are_hashed_and_single_use(self):
        codes = issue_recovery_codes(self.state, count=2)
        records = list(StaffMFARecoveryCode.objects.filter(state=self.state, used_at__isnull=True))
        self.assertEqual(len(records), 2)
        self.assertTrue(all(record.code_hash.startswith("pbkdf2_sha256$") for record in records))
        self.assertTrue(all(not any(code == record.code_hash for code in codes) for record in records))
        hasher = PBKDF2PasswordHasher()
        self.assertTrue(any(hasher.verify(codes[0], record.code_hash) for record in records))
        self.assertTrue(consume_recovery_code(self.state.pk, codes[0]))
        self.assertFalse(consume_recovery_code(self.state.pk, codes[0]))
        self.assertFalse(consume_recovery_code(self.state.pk, "wrong-code"))

    def test_counter_acceptance_is_monotonic_and_atomic(self):
        self.assertTrue(accept_totp_counter(self.device.pk, 100))
        self.assertFalse(accept_totp_counter(self.device.pk, 100))
        self.assertFalse(accept_totp_counter(self.device.pk, 99))
        self.assertTrue(accept_totp_counter(self.device.pk, 101))


@skipUnless(connection.vendor == "postgresql", "Requires isolated PostgreSQL row-lock/concurrency test DB")
class StaffMFAStoragePostgresConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user = get_user_model().objects.create_user(username="mfa-postgres-race")
        self.state = StaffMFAState.objects.create(user=user)
        self.device = StaffTOTPDevice.objects.create(state=self.state)
        self.codes = issue_recovery_codes(self.state, count=1)
        self.code = self.codes[0]
        self.barrier = threading.Barrier(2)

    def _race(self, operation):
        close_old_connections()
        try:
            self.barrier.wait(timeout=10)
            return operation()
        finally:
            close_old_connections()

    def test_same_totp_counter_is_only_accepted_once_concurrently(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self._race(lambda: accept_totp_counter(self.device.pk, 900)), range(2)))
        self.assertEqual(sorted(results), [False, True])

    def test_same_recovery_code_is_only_consumed_once_concurrently(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self._race(lambda: consume_recovery_code(self.state.pk, self.code)), range(2)))
        self.assertEqual(sorted(results), [False, True])
