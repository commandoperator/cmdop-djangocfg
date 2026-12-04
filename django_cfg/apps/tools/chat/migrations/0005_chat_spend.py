"""Add the opt-in ready-chat monetary ledger without altering existing chat data."""

import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models
from django.db.models import F, Q


def install_guards(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute("""
        CREATE FUNCTION cfg_chat_spend_allocation_guard() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            IF ROW(OLD.id, OLD.workload, OLD.provider_scope, OLD.currency,
                   OLD.ceiling_micro_usd, OLD.valid_from, OLD.expires_at, OLD.created_at)
               IS DISTINCT FROM
               ROW(NEW.id, NEW.workload, NEW.provider_scope, NEW.currency,
                   NEW.ceiling_micro_usd, NEW.valid_from, NEW.expires_at, NEW.created_at)
            THEN
                RAISE EXCEPTION 'Chat spend allocation identity is immutable'
                    USING ERRCODE = '23514';
            END IF;
            IF NEW.spent_micro_usd < OLD.spent_micro_usd THEN
                RAISE EXCEPTION 'Chat settled spend cannot decrease'
                    USING ERRCODE = '23514';
            END IF;
            RETURN NEW;
        END;
        $$;
        CREATE TRIGGER cfg_chat_spend_allocation_guard
        BEFORE UPDATE ON cfg_chat_spend_allocation
        FOR EACH ROW EXECUTE FUNCTION cfg_chat_spend_allocation_guard();
    """)
    schema_editor.execute("""
        CREATE FUNCTION cfg_chat_spend_reservation_guard() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            IF ROW(OLD.answer_id, OLD.allocation_id, OLD.workload, OLD.provider_scope,
                   OLD.tenant_id, OLD.owner_id, OLD.thread_id, OLD.user_message_id,
                   OLD.client_id, OLD.bound_fingerprint, OLD.reserve_micro_usd, OLD.created_at)
               IS DISTINCT FROM
               ROW(NEW.answer_id, NEW.allocation_id, NEW.workload, NEW.provider_scope,
                   NEW.tenant_id, NEW.owner_id, NEW.thread_id, NEW.user_message_id,
                   NEW.client_id, NEW.bound_fingerprint, NEW.reserve_micro_usd, NEW.created_at)
            THEN
                RAISE EXCEPTION 'Chat spend reservation identity is immutable'
                    USING ERRCODE = '23514';
            END IF;
            IF NOT (
                (OLD.state = 'reserved' AND NEW.state IN ('reserved', 'dispatched', 'unknown', 'released'))
                OR (OLD.state = 'dispatched' AND NEW.state IN ('dispatched', 'unknown', 'settled'))
                OR (OLD.state = 'unknown' AND NEW.state IN ('unknown', 'settled'))
                OR (OLD.state = 'settled' AND NEW.state = 'settled')
                OR (OLD.state = 'released' AND NEW.state = 'released')
            ) THEN
                RAISE EXCEPTION 'Chat spend reservation cannot reopen'
                    USING ERRCODE = '23514';
            END IF;
            IF OLD.dispatched_at IS NOT NULL
               AND NEW.dispatched_at IS DISTINCT FROM OLD.dispatched_at
            THEN
                RAISE EXCEPTION 'Chat spend dispatch identity is immutable'
                    USING ERRCODE = '23514';
            END IF;
            IF OLD.state IN ('settled', 'released')
               AND ROW(OLD.state, OLD.charged_micro_usd, OLD.receipt_id, OLD.resolved_at, OLD.dispatched_at)
                   IS DISTINCT FROM
                   ROW(NEW.state, NEW.charged_micro_usd, NEW.receipt_id, NEW.resolved_at, NEW.dispatched_at)
            THEN
                RAISE EXCEPTION 'Chat spend resolution is immutable'
                    USING ERRCODE = '23514';
            END IF;
            RETURN NEW;
        END;
        $$;
        CREATE TRIGGER cfg_chat_spend_reservation_guard
        BEFORE UPDATE ON cfg_chat_spend_reservation
        FOR EACH ROW EXECUTE FUNCTION cfg_chat_spend_reservation_guard();
    """)


def remove_guards(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute("""
        DROP TRIGGER IF EXISTS cfg_chat_spend_reservation_guard ON cfg_chat_spend_reservation;
        DROP FUNCTION IF EXISTS cfg_chat_spend_reservation_guard();
        DROP TRIGGER IF EXISTS cfg_chat_spend_allocation_guard ON cfg_chat_spend_allocation;
        DROP FUNCTION IF EXISTS cfg_chat_spend_allocation_guard();
    """)


class Migration(migrations.Migration):
    dependencies = [("cfg_chat", "0004_message_trace")]

    operations = [
        migrations.CreateModel(
            name="ChatSpendAllocation",
            fields=[
                ("id", models.UUIDField(editable=False, primary_key=True, serialize=False)),
                ("workload", models.CharField(max_length=200)),
                ("provider_scope", models.CharField(max_length=200)),
                ("currency", models.CharField(default="USD", editable=False, max_length=3)),
                ("ceiling_micro_usd", models.PositiveBigIntegerField()),
                ("reserved_micro_usd", models.PositiveBigIntegerField(default=0, editable=False)),
                ("spent_micro_usd", models.PositiveBigIntegerField(default=0, editable=False)),
                ("enabled", models.BooleanField(default=False)),
                ("valid_from", models.DateTimeField(default=django.utils.timezone.now)),
                ("expires_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now, editable=False)),
                ("updated_at", models.DateTimeField(default=django.utils.timezone.now, editable=False)),
            ],
            options={
                "db_table": "cfg_chat_spend_allocation",
                "constraints": [
                    models.CheckConstraint(condition=~Q(workload="") & ~Q(provider_scope=""), name="cfg_chat_spend_scope_ok"),
                    models.CheckConstraint(condition=Q(currency="USD"), name="cfg_chat_spend_usd_only"),
                    models.CheckConstraint(
                        condition=Q(reserved_micro_usd__lte=F("ceiling_micro_usd") - F("spent_micro_usd")),
                        name="cfg_chat_spend_within_limit",
                    ),
                    models.CheckConstraint(
                        condition=Q(expires_at__isnull=True) | Q(expires_at__gt=F("valid_from")),
                        name="cfg_chat_spend_valid_window",
                    ),
                ],
            },
        ),
        migrations.CreateModel(
            name="ChatSpendReservation",
            fields=[
                ("answer_id", models.UUIDField(editable=False, primary_key=True, serialize=False)),
                ("workload", models.CharField(max_length=200)),
                ("provider_scope", models.CharField(max_length=200)),
                ("tenant_id", models.CharField(blank=True, max_length=200)),
                ("owner_id", models.CharField(max_length=200)),
                ("thread_id", models.UUIDField()),
                ("user_message_id", models.UUIDField()),
                ("client_id", models.UUIDField(blank=True, null=True)),
                ("bound_fingerprint", models.CharField(max_length=64)),
                ("reserve_micro_usd", models.PositiveBigIntegerField()),
                (
                    "state",
                    models.CharField(
                        choices=[
                            ("reserved", "Reserved"), ("dispatched", "Dispatched"),
                            ("unknown", "Unknown"), ("settled", "Settled"), ("released", "Released"),
                        ],
                        default="reserved", max_length=10,
                    ),
                ),
                ("charged_micro_usd", models.PositiveBigIntegerField(blank=True, null=True)),
                ("receipt_id", models.CharField(blank=True, default="", max_length=128)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now, editable=False)),
                ("dispatched_at", models.DateTimeField(blank=True, null=True)),
                ("resolved_at", models.DateTimeField(blank=True, null=True)),
                (
                    "allocation",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT, related_name="reservations",
                        to="cfg_chat.chatspendallocation",
                    ),
                ),
            ],
            options={
                "db_table": "cfg_chat_spend_reservation",
                "indexes": [models.Index(fields=["allocation", "state"], name="cfg_chat_spend_allocation_idx")],
                "constraints": [
                    models.UniqueConstraint(
                        fields=["provider_scope", "receipt_id"], condition=Q(state="settled"),
                        name="cfg_chat_spend_receipt_uniq",
                    ),
                    models.CheckConstraint(
                        condition=~Q(workload="") & ~Q(provider_scope="") & ~Q(owner_id="") & ~Q(bound_fingerprint=""),
                        name="cfg_chat_spend_record_scope",
                    ),
                    models.CheckConstraint(condition=Q(reserve_micro_usd__gt=0), name="cfg_chat_spend_bound_positive"),
                    models.CheckConstraint(
                        condition=Q(charged_micro_usd__isnull=True) | Q(charged_micro_usd__lte=F("reserve_micro_usd")),
                        name="cfg_chat_spend_charge_bounded",
                    ),
                    models.CheckConstraint(
                        condition=(
                            Q(
                                state__in=["reserved", "dispatched", "unknown"],
                                charged_micro_usd__isnull=True, receipt_id="", resolved_at__isnull=True,
                            )
                            | (
                                Q(state="settled", charged_micro_usd__isnull=False, resolved_at__isnull=False)
                                & ~Q(receipt_id="")
                            )
                            | Q(state="released", charged_micro_usd=0, receipt_id="", resolved_at__isnull=False)
                        ),
                        name="cfg_chat_spend_state_valid",
                    ),
                    models.CheckConstraint(
                        condition=~Q(state="dispatched") | Q(dispatched_at__isnull=False),
                        name="cfg_chat_spend_dispatch_mark",
                    ),
                ],
            },
        ),
        migrations.RunPython(install_guards, remove_guards, hints={"model_name": "chatspendallocation"}),
    ]
