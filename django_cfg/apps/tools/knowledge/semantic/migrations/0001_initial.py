"""The vectors in a table of their own. Until 2.4.283 they were columns of the chunk; what a project has paid for is copied over."""

import django.db.models.deletion
import pgvector.django.vector
from django.db import migrations, models


def carry_over(apps, schema_editor):
    connection = schema_editor.connection
    with connection.cursor() as cursor:
        columns = {column.name for column in connection.introspection.get_table_description(cursor, "cfg_knowledge_chunk")}
        if "embedding" in columns:
            # The old columns stay as they are: an image from before this version still reads them after a rollback.
            cursor.execute(
                "INSERT INTO cfg_knowledge_chunk_vector (chunk_id, embedding, profile) "
                "SELECT id, embedding, profile FROM cfg_knowledge_chunk WHERE embedding IS NOT NULL"
            )


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ("cfg_knowledge", "0007_plain_postgres_and_checks"),
    ]

    operations = [
        # The extension is shared infrastructure, not owned by this app: reversing must not take it from others.
        migrations.RunSQL("CREATE EXTENSION IF NOT EXISTS vector", reverse_sql=migrations.RunSQL.noop),
        migrations.CreateModel(
            name="ChunkVector",
            fields=[
                ("chunk", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, primary_key=True, related_name="vector", serialize=False, to="cfg_knowledge.chunk")),
                ("embedding", pgvector.django.vector.VectorField(dimensions=1536)),
                ("profile", models.CharField(max_length=64)),
            ],
            options={
                "db_table": "cfg_knowledge_chunk_vector",
                "constraints": [models.CheckConstraint(condition=models.Q(("profile", ""), _negated=True), name="cfg_kb_vector_has_profile")],
            },
        ),
        migrations.RunPython(carry_over, migrations.RunPython.noop),
    ]
