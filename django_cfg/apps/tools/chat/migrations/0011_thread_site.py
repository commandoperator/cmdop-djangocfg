from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cfg_chat", "0010_handoff_per_card_and_email"),
    ]

    operations = [
        migrations.AddField(
            model_name="thread",
            name="site",
            field=models.CharField(blank=True, db_default="", default="", help_text="Key of the site it was begun on (ChatConfig.scope_threads_by_site); empty: none, shown on every site.", max_length=64),
        ),
    ]
