import uuid

from django.db import migrations

from django_cfg.apps.system.accounts.public_id import short_code

BATCH = 1000


def fill(apps, schema_editor):
    users = apps.get_model("django_cfg_accounts", "CustomUser")._base_manager.using(schema_editor.connection.alias)
    while batch := list(users.filter(short_code__isnull=True).only("pk").order_by("pk")[:BATCH]):
        codes: set[str] = set()
        while len(codes) < len(batch):
            codes |= {short_code() for _ in range(len(batch) - len(codes))}
            codes -= set(users.filter(short_code__in=codes).values_list("short_code", flat=True))
        for user, code in zip(batch, codes, strict=True):
            user.public_id, user.short_code = uuid.uuid4(), code
        users.bulk_update(batch, ["public_id", "short_code"])


class Migration(migrations.Migration):
    """Each batch is its own transaction, so no lock covers the whole table; stopped halfway, it goes on where it was."""

    atomic = False

    dependencies = [
        ("django_cfg_accounts", "0036_user_public_ids"),
    ]

    operations = [migrations.RunPython(fill, migrations.RunPython.noop, elidable=True)]
