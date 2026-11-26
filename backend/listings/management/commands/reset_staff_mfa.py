"""Locally clear one staff member's MFA factors after deliberate confirmation."""
import getpass
import sys

from django.core.exceptions import PermissionDenied
from django.core.management.base import BaseCommand, CommandError

from listings.services.staff_mfa_recovery import (
    ALLOWED_RESET_REASONS,
    reset_staff_mfa_for_recovery,
)


class Command(BaseCommand):
    help = "Reset MFA for exactly one explicitly identified staff account."

    def add_arguments(self, parser):
        parser.add_argument("--username", required=True, help="Exact Django username of the staff account.")
        parser.add_argument(
            "--reason", required=True, choices=sorted(ALLOWED_RESET_REASONS),
            help="Audited reason code. Do not include secrets or free-form notes.",
        )
        parser.add_argument(
            "--confirm-username",
            help="Repeat the exact username for non-interactive use; otherwise it is prompted.",
        )

    def handle(self, *args, **options):
        username = options["username"]
        confirmation = options.get("confirm_username")
        if confirmation is None:
            if not sys.stdin.isatty():
                raise CommandError("Use --confirm-username with the exact username for non-interactive recovery.")
            confirmation = input(f"Type {username!r} to reset MFA for this staff account: ")
        if confirmation != username:
            raise CommandError("The confirmation does not match the selected username; no account was changed.")

        try:
            event = reset_staff_mfa_for_recovery(
                username=username,
                operator_os_user=getpass.getuser(),
                reason_code=options["reason"],
            )
        except PermissionDenied as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(
            f"MFA reset recorded for {event.target_username!r}; security version "
            f"{event.security_version_before} -> {event.security_version_after}. "
            "The account remains password-authenticated and must enroll MFA again."
        ))
