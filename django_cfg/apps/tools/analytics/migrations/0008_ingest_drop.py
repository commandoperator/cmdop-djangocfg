from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('cfg_analytics', '0007_rollback_safe_defaults'),
    ]

    operations = [
        migrations.CreateModel(
            name='AnalyticsIngestDrop',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('day', models.DateField()),
                ('domain', models.CharField(blank=True, default='', max_length=255)),
                ('reason', models.CharField(choices=[('invalid_payload', 'Invalid payload'), ('unknown_site', 'Unknown site'), ('inactive_site', 'Site switched off'), ('bot', 'Bot user agent'), ('error', 'Server error')], max_length=32)),
                ('count', models.PositiveBigIntegerField(default=0)),
                ('last_seen', models.DateTimeField()),
            ],
            options={
                'verbose_name': 'Dropped ingest request',
                'verbose_name_plural': 'Dropped ingest requests',
                'db_table': 'cfg_analytics_ingest_drop',
                'ordering': ['-day', 'domain', 'reason'],
                'constraints': [models.UniqueConstraint(fields=('day', 'domain', 'reason'), name='cfg_analytics_drop_day_domain_reason')],
            },
        ),
    ]
