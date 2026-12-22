from django.db import migrations, models


def erase(apps, schema_editor):
    """Nothing reads a provider's token after sign-in. There is no way back, and none is needed: the next sign-in brings its own."""
    connections = apps.get_model("django_cfg_accounts", "OAuthConnection").objects.using(schema_editor.connection.alias)
    connections.exclude(access_token="", refresh_token="").update(access_token="", refresh_token="", token_expires_at=None)
    # Accounts deleted before `soft_delete` did this itself. The provider's id stays: a restored account signs in again.
    connections.filter(user__deleted_at__isnull=False).update(
        provider_email="", provider_username="", provider_avatar_url="", provider_name="", scopes=[], raw_data={},
    )


class Migration(migrations.Migration):
    """Erases stored OAuth tokens, and what a provider said about people whose account is deleted. The columns stay, so the previous version runs on it."""

    dependencies = [
        ("django_cfg_accounts", "0034_otp_code_length"),
    ]

    operations = [
        migrations.AlterField(
            model_name="oauthconnection",
            name="access_token",
            field=models.TextField(blank=True, help_text="Not filled: a provider's token is used once at sign-in and dropped"),
        ),
        migrations.AlterField(
            model_name="oauthconnection",
            name="refresh_token",
            field=models.TextField(blank=True, help_text="Not filled, as access_token"),
        ),
        migrations.RunPython(erase, migrations.RunPython.noop, elidable=True),
    ]
