"""Run independent reserved worker groups using the existing rqworker command."""

from __future__ import annotations

import os
import subprocess
import sys
from uuid import uuid4

from django.conf import settings
from django.core.management import get_commands
from django.core.management.base import BaseCommand, CommandError

from django_cfg.modules.django_rq.worker_group_runner import supervise
from django_cfg.modules.django_rq.worker_groups import parse_groups, registration_matches, worker_slots


class Command(BaseCommand):
    help = "Run reserved RQ worker groups in one dedicated worker container (PID 1)."

    def add_arguments(self, parser):
        parser.add_argument("--group", action="append", required=True, metavar="NAME:COUNT:QUEUES")
        parser.add_argument("--allow-overlap", action="store_true")
        parser.add_argument("--drain-seconds", type=int, default=30)
        parser.add_argument("--startup-seconds", type=int, default=60)

    def handle(self, *args, **options):
        if os.getpid() != 1:
            raise CommandError("rqworker_groups must be PID 1 in a dedicated worker container")
        if get_commands().get("rqworker") != "django_cfg.modules.django_rq":
            raise CommandError("The Django-CFG fork-safe rqworker command must own rqworker")
        drain = options["drain_seconds"]
        startup = options["startup_seconds"]
        if not 2 <= drain <= 3600 or not 5 <= startup <= 600:
            raise CommandError("drain-seconds must be 2–3600 and startup-seconds 5–600")
        from django_rq.queues import get_queues

        try:
            groups = parse_groups(
                options["group"], settings.RQ_QUEUES, allow_overlap=options["allow_overlap"]
            )
            # Native django-rq validates compatible queues and connections.
            queue_names = tuple(dict.fromkeys(queue for group in groups for queue in group.queues))
            connection = get_queues(*queue_names)[0].connection
            slots = worker_slots(groups, f"rq-{uuid4().hex[:16]}")
        except (ValueError, KeyError):
            raise CommandError("Invalid RQ worker group or incompatible queue connection") from None

        def launch(slot):
            return subprocess.Popen(
                [sys.executable, "-m", "django", "rqworker", "--name", slot.name, "--", *slot.queues],
                start_new_session=True,
            )

        def probe(pids):
            with connection.pipeline(transaction=False) as pipe:
                for slot in slots:
                    key = f"rq:worker:{slot.name}"
                    pipe.hgetall(key)
                    pipe.ttl(key)
                records = pipe.execute()
            return all(
                registration_matches(slot, pids[slot], record, ttl)
                for slot, record, ttl in zip(slots, records[::2], records[1::2], strict=True)
            )

        if supervise(slots, launch, probe, drain_seconds=drain, startup_seconds=startup):
            raise CommandError("Reserved RQ worker group failed or did not drain cleanly")
