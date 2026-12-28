import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    """A new empty table. The previous version neither reads nor writes it."""

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("django_cfg_mcp", "0003_drop_mcpkey_mcpgrant"),
    ]

    operations = [
        migrations.CreateModel(
            name="MCPConnection",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("profile", models.CharField(max_length=64)),
                ("client_name", models.CharField(blank=True, help_text="What the program calls itself.", max_length=200)),
                ("client_host", models.CharField(blank=True, help_text="Where its sign-in returns to.", max_length=255)),
                ("began_by", models.CharField(choices=[("consent", "Consent page"), ("setup_code", "Setup code"), ("earlier", "Before connections had rows")], max_length=16)),
                ("value", models.CharField(blank=True, help_text="The project's own word on it (grant_terms).", max_length=200)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("started_at", models.DateTimeField(blank=True, help_text="When the program fetched its first token.", null=True)),
                ("last_used_at", models.DateTimeField(blank=True, help_text="Exact to ten minutes.", null=True)),
                ("expires_at", models.DateTimeField(blank=True, null=True)),
                ("ended_at", models.DateTimeField(blank=True, null=True)),
                ("key_generation", models.BigIntegerField(default=0)),
                ("session_generation", models.BigIntegerField(default=0)),
                ("origin", models.CharField(blank=True, editable=False, help_text="Digest of the refresh token that it was made from.", max_length=64, null=True, unique=True)),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="django_cfg_mcp_connections", to=settings.AUTH_USER_MODEL)),
            ],
            options={"verbose_name": "Connected program", "verbose_name_plural": "Connected programs", "ordering": ["-created_at"]},
        ),
    ]
