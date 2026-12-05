import uuid

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("django_cfg_accounts", "0029_user_activity_geo")]

    operations = [
        migrations.AddField(
            model_name="customuser", name="staff_mfa_generation",
            field=models.UUIDField(default=uuid.uuid4, editable=False,
                help_text="Revocation generation for strict staff Admin session proofs."),
        ),
    ]
