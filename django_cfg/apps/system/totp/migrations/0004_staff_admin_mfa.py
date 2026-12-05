import uuid

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("django_cfg_totp", "0003_remove_twofactorsession_remember_me")]

    operations = [
        migrations.AddField(
            model_name="twofactorsession", name="purpose",
            field=models.CharField(max_length=16, default="account", db_index=True),
        ),
        migrations.AddField(
            model_name="twofactorsession", name="admin_binding",
            field=models.CharField(max_length=64, blank=True, default=""),
        ),
        migrations.AddField(
            model_name="twofactorsession", name="admin_device_fingerprint",
            field=models.CharField(max_length=64, blank=True, default=""),
        ),
        migrations.AddIndex(
            model_name="twofactorsession",
            index=models.Index(fields=["user", "purpose", "admin_binding"], name="totp_admin_binding_idx"),
        ),
        migrations.AddField(
            model_name="totpdevice", name="admin_generation",
            field=models.UUIDField(default=uuid.uuid4, editable=False,
                help_text="Revocation generation for strict staff Admin session proofs."),
        ),
        migrations.AddField(
            model_name="totpdevice", name="last_verified_step",
            field=models.BigIntegerField(null=True, blank=True,
                help_text="Highest consumed TOTP time step; prevents replay across challenges."),
        ),
    ]
