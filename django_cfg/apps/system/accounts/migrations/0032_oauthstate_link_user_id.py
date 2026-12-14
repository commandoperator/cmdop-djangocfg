from django.db import migrations, models


class Migration(migrations.Migration):
    """A nullable column: an image from before it neither writes nor reads it (rollback safe)."""

    dependencies = [
        ("django_cfg_accounts", "0031_rollback_safe_defaults"),
    ]

    operations = [
        migrations.AddField(
            model_name="oauthstate",
            name="link_user_id",
            field=models.BigIntegerField(
                blank=True,
                help_text="Set for an explicit link by a signed-in user: only that user may complete it, never a sign-in",
                null=True,
            ),
        ),
    ]
