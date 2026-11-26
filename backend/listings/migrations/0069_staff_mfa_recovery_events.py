from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("listings", "0068_staff_mfa_multiple_devices"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="StaffMFARecoveryEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("target_username", models.CharField(max_length=150)),
                ("operator_os_user", models.CharField(max_length=150)),
                ("action", models.CharField(choices=[("emergency_reset", "Emergency MFA reset")], max_length=32)),
                ("reason_code", models.CharField(choices=[("lost_devices", "Lost all authenticator devices"), ("lost_recovery_codes", "Lost all recovery codes"), ("suspected_compromise", "Suspected authenticator compromise")], max_length=32)),
                ("security_version_before", models.PositiveIntegerField()),
                ("security_version_after", models.PositiveIntegerField()),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("target_user", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="staff_mfa_recovery_events", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["-created_at", "-id"]},
        ),
    ]
