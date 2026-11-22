"""Test base for email flows that must execute real commit callbacks."""
from django.core.cache import cache
from django.test import TestCase, TransactionTestCase


class CommittedEmailTestCase(TransactionTestCase):
    captureOnCommitCallbacks = TestCase.__dict__["captureOnCommitCallbacks"]

    def _post_teardown(self):
        cache.clear()
        super()._post_teardown()
