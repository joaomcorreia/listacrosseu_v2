import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("listings", "0063_business_approval_notifications"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="StaffMFAState",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("enabled", models.BooleanField(default=False)),
                ("security_version", models.PositiveIntegerField(default=1)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("user", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="staff_mfa_state", to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name="StaffTOTPDevice",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("secret_ciphertext", models.BinaryField(blank=True, null=True)),
                ("encryption_key_version", models.PositiveSmallIntegerField(blank=True, null=True)),
                ("confirmed", models.BooleanField(default=False)),
                ("last_accepted_counter", models.BigIntegerField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("state", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="totp_device", to="listings.staffmfastate")),
            ],
        ),
        migrations.CreateModel(
            name="StaffMFARecoveryCode",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("code_hash", models.CharField(max_length=128)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("used_at", models.DateTimeField(blank=True, null=True)),
                ("state", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="recovery_codes", to="listings.staffmfastate")),
            ],
        ),
        migrations.AddIndex(
            model_name="staffmfarecoverycode",
            index=models.Index(fields=["state", "used_at"], name="staff_mfa_recovery_used_idx"),
        ),
        migrations.AddConstraint(
            model_name="stafftotpdevice",
            constraint=models.CheckConstraint(
                condition=(
                    models.Q(secret_ciphertext__isnull=True, encryption_key_version__isnull=True)
                    | models.Q(secret_ciphertext__isnull=False, encryption_key_version__isnull=False)
                ),
                name="staff_mfa_ciphertext_version_pair",
            ),
        ),
    ]
