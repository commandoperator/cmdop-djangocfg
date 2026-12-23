from django.db import migrations, models


class Migration(migrations.Migration):
    """Two empty columns. They stay nullable, so the previous version can add users while it still runs."""

    dependencies = [
        ("django_cfg_accounts", "0035_drop_stored_oauth_tokens"),
    ]

    operations = [
        migrations.AddField(
            model_name="customuser",
            name="public_id",
            field=models.UUIDField(editable=False, help_text="Random id that may be shown outside. Never proof of who somebody is.", null=True, unique=True),
        ),
        migrations.AddField(
            model_name="customuser",
            name="short_code",
            field=models.CharField(editable=False, help_text="Short code a person can read to support. Never proof of who somebody is.", max_length=8, null=True, unique=True),
        ),
    ]
