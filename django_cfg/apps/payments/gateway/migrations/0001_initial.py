# The owner is whatever PaymentsConfig.owner_model names: CFG_PAYMENTS_OWNER_MODEL here, never AUTH_USER_MODEL.

import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.CFG_PAYMENTS_OWNER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='BillingAccount',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('owner_ref', models.CharField(help_text="The owner's primary key, kept after the owner is deleted", max_length=64)),
                ('token', models.UUIDField(default=uuid.uuid4, editable=False, help_text="How payers name this account: never the owner's own id", unique=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('owner', models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='billing_account', to=settings.CFG_PAYMENTS_OWNER_MODEL)),
            ],
            options={
                'verbose_name': 'Billing account',
                'verbose_name_plural': 'Billing accounts',
                'db_table': 'cfg_payments_account',
            },
        ),
        migrations.CreateModel(
            name='ProviderEvent',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('provider', models.CharField(max_length=32)),
                ('environment', models.CharField(choices=[('live', 'Live'), ('sandbox', 'Sandbox')], max_length=8)),
                ('event_id', models.CharField(max_length=255)),
                ('event_type', models.CharField(max_length=128)),
                ('topic', models.CharField(choices=[('charge', 'Charge'), ('subscription', 'Subscription')], max_length=16)),
                ('subject_id', models.CharField(help_text="The payer's id of the charge or subscription", max_length=255)),
                ('received_at', models.DateTimeField(auto_now_add=True)),
                ('processed_at', models.DateTimeField(blank=True, null=True)),
                ('attempts', models.PositiveIntegerField(default=0)),
                ('error', models.TextField(blank=True)),
            ],
            options={
                'verbose_name': 'Event',
                'verbose_name_plural': 'Events',
                'db_table': 'cfg_payments_event',
                'ordering': ['-received_at'],
                'indexes': [models.Index(condition=models.Q(('processed_at', None)), fields=['received_at'], name='cfg_pay_event_undone_idx'), models.Index(fields=['subject_id'], name='cfg_pay_event_subject_idx')],
                'constraints': [models.UniqueConstraint(fields=('provider', 'environment', 'event_id'), name='cfg_pay_event_uniq')],
            },
        ),
        migrations.CreateModel(
            name='ProviderCustomer',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('provider', models.CharField(max_length=32)),
                ('environment', models.CharField(choices=[('live', 'Live'), ('sandbox', 'Sandbox')], max_length=8)),
                ('external_id', models.CharField(max_length=255)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('account', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='customers', to='cfg_payments_gateway.billingaccount')),
            ],
            options={
                'verbose_name': 'Customer at the payer',
                'verbose_name_plural': 'Customers at the payer',
                'db_table': 'cfg_payments_customer',
                'constraints': [models.UniqueConstraint(fields=('provider', 'environment', 'external_id'), name='cfg_pay_customer_uniq')],
            },
        ),
    ]
