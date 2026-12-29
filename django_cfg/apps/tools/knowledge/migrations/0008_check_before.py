"""The check before the last one, so that a confirmation can be taken back."""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cfg_knowledge", "0007_plain_postgres_and_checks"),
    ]

    operations = [
        migrations.AddField(
            model_name="revision",
            name="checked_before_at",
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name="revision",
            name="checked_before_by",
            field=models.CharField(blank=True, db_default="", default="", editable=False, max_length=128),
        ),
    ]
