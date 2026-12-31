from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cfg_chat", "0012_thread_public_id"),
    ]

    operations = [
        migrations.AddField(
            model_name="handoff",
            name="lead_note",
            field=models.CharField(blank=True, choices=[("", "not requested"), ("pending", "waiting"), ("sent", "sent"), ("failed", "NOT SENT")], db_default="", default="", help_text="The CRM (`handoff.to_receiver`): sent when the lead delivery has it, which then repeats until the CRM answers.", max_length=8),
        ),
    ]
