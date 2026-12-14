from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="RefreshedData",
            fields=[
                ("key", models.CharField(max_length=100, primary_key=True, serialize=False)),
                ("payload", models.JSONField()),
                ("fetched_at", models.DateTimeField(help_text="When the payload was fetched (or imported)")),
                ("source", models.CharField(default="fetched", help_text="fetched, imported (an old cache file) or bundled", max_length=20)),
                ("content_hash", models.CharField(blank=True, default="", max_length=64)),
                ("error", models.TextField(blank=True, default="", help_text="The last failed fetch; the payload stays in use")),
                ("error_at", models.DateTimeField(blank=True, null=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "verbose_name": "refreshed data",
                "verbose_name_plural": "refreshed data",
                "db_table": "django_cfg_refreshed_data",
            },
        ),
    ]
