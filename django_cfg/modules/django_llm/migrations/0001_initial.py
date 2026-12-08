from django.db import migrations, models


class Migration(migrations.Migration):
    """The LLM purpose spend ledger (django-cfg 2.4.192). A new table: additive, older releases ignore it."""

    initial = True
    dependencies = []

    operations = [
        migrations.CreateModel(
            name="LLMPurposeSpend",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("purpose", models.CharField(max_length=120)),
                ("day", models.DateField()),
                ("micro_usd", models.BigIntegerField(db_default=0, default=0, help_text="All counted spend, provider cost and estimates.")),
                ("estimated_micro_usd", models.BigIntegerField(db_default=0, default=0, help_text="The part counted from catalogue estimates, not from the provider's usage.cost.")),
                ("calls", models.BigIntegerField(db_default=0, default=0)),
                ("unpriced_calls", models.BigIntegerField(db_default=0, default=0, help_text="Calls whose cost was not known (counted, but add 0 USD).")),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "verbose_name": "LLM purpose spend",
                "verbose_name_plural": "LLM purpose spend",
                "db_table": "django_llm_purpose_spend",
                "indexes": [models.Index(fields=["day"], name="django_llm_spend_day_idx")],
                "constraints": [models.UniqueConstraint(fields=("purpose", "day"), name="django_llm_purpose_spend_unique_day")],
            },
        ),
    ]
