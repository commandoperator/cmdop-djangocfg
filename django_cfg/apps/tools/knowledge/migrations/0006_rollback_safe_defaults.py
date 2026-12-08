"""Rollback safety for 0002: NOT NULL columns added there get database defaults, so an older image can INSERT."""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cfg_knowledge", "0005_mcp_permission"),
    ]

    operations = [
        migrations.AlterField(
            model_name="document",
            name="is_public",
            field=models.BooleanField(
                default=True, db_default=True,
                help_text="Available to agents with collection access. Does not grant internet or anonymous access.",
            ),
        ),
        migrations.AlterField(
            model_name="revision",
            name="index_state",
            field=models.CharField(
                choices=[("pending", "Pending"), ("running", "Indexing"), ("ready", "Indexed"), ("failed", "Index failed"),
                         ("hidden", "Excluded"), ("retired", "Retired")],
                default="hidden", db_default="hidden", max_length=12,
            ),
        ),
    ]
