from django.db import migrations, models


class Migration(migrations.Migration):
    """A new empty table. The previous version neither reads nor writes it."""

    dependencies = [
        ("django_cfg_accounts", "0037_fill_user_public_ids"),
    ]

    operations = [
        migrations.CreateModel(
            name="RefreshTokenSwap",
            fields=[
                ("jti", models.CharField(help_text="The token that was swapped.", max_length=255, primary_key=True, serialize=False)),
                ("successor_jti", models.CharField(max_length=255)),
                ("successor_iat", models.BigIntegerField()),
                ("successor_exp", models.BigIntegerField()),
                ("swapped_at", models.DateTimeField()),
                ("expires_at", models.DateTimeField(db_index=True, help_text="When the swapped token itself runs out.")),
            ],
            options={"verbose_name": "Refresh token swap", "verbose_name_plural": "Refresh token swaps"},
        ),
    ]
