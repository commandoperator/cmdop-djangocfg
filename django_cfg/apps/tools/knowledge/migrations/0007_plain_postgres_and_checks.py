"""Who checked an approved text again, and when. And a database made before 2.4.284 takes new chunks without a word about vectors."""

from django.db import migrations, models


def old_profile_gets_a_default(apps, schema_editor):
    connection = schema_editor.connection
    with connection.cursor() as cursor:
        columns = {column.name for column in connection.introspection.get_table_description(cursor, "cfg_knowledge_chunk")}
        if "profile" in columns:
            # NOT NULL and unknown to the model now. The vectors beside it stay: the app `semantic` copies them when it is installed.
            cursor.execute("ALTER TABLE cfg_knowledge_chunk ALTER COLUMN profile SET DEFAULT ''")


class Migration(migrations.Migration):

    dependencies = [
        ("cfg_knowledge", "0006_rollback_safe_defaults"),
    ]

    operations = [
        migrations.RunPython(old_profile_gets_a_default, migrations.RunPython.noop),
        migrations.AddField(
            model_name="revision",
            name="checked_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="revision",
            name="checked_by",
            field=models.CharField(blank=True, db_default="", default="", max_length=128),
        ),
    ]
