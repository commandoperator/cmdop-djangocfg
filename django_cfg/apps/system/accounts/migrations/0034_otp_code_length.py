from django.db import migrations, models


class Migration(migrations.Migration):
    """Room for six digits (``OTP_CODE_LENGTH``). Only widens: the previous version runs on it."""

    dependencies = [
        ("django_cfg_accounts", "0033_otp_pending_registration"),
    ]

    operations = [
        migrations.AlterField(
            model_name="otpsecret",
            name="secret",
            field=models.CharField(max_length=6),
        ),
    ]
