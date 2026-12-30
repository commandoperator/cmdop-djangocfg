from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cfg_chat", "0011_thread_site"),
    ]

    operations = [
        migrations.AddField(
            model_name="thread",
            name="public_id",
            field=models.CharField(blank=True, db_default="", default="", help_text="Random name of the conversation outside this site (a lead's visit names it so); made when it is first told.", max_length=32),
        ),
    ]
