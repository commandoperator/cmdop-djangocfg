from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.CreateModel(
            name="PreviewAdminRequest",
            fields=[
                ("id", models.CharField(primary_key=True, max_length=32, editable=False, serialize=False)),
                ("browser_digest", models.CharField(max_length=64, editable=False)),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("consumed_at", models.DateTimeField(null=True)),
                ("approved_user", models.ForeignKey(
                    null=True, on_delete=django.db.models.deletion.CASCADE,
                    to=settings.AUTH_USER_MODEL)),
            ],
            options={"db_table": "core_preview_admin_request"},
        ),
    ]
