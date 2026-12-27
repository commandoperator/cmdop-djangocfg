"""A visitor's request reaches the team; a form check takes the same way and stays out of the lists."""

import json
import uuid
from unittest import mock

from django.test import TestCase
from django.urls import reverse

from redis.exceptions import ConnectionError

from django_cfg.modules.django_form_check import marks

from apps.contact import api, form_check, tasks
from apps.contact.models import ContactRequest

BODY = {"name": "Avery", "email": "avery@example.com", "message": "Hello"}


class ContactTests(TestCase):
    def send(self, body=BODY, **headers):
        with mock.patch.object(tasks.tell_the_team, "delay") as delay, self.captureOnCommitCallbacks(execute=True):
            answer = self.client.post(reverse("contact-requests"), json.dumps(body), content_type="application/json", headers=headers)
        return answer, delay

    def test_a_request_is_stored_and_handed_to_the_worker(self):
        answer, delay = self.send()
        self.assertEqual((answer.status_code, answer.json()), (201, {"received": True}))
        row = ContactRequest.from_visitors.get()
        delay.assert_called_once_with(row.pk)
        self.assertIsNone(row.form_check)

    def test_a_dead_redis_does_not_lose_a_request(self):
        away = ConnectionError("redis is away")
        with mock.patch.object(api.AnonRateThrottle, "allow_request", side_effect=away), mock.patch.object(tasks.tell_the_team, "delay", side_effect=away):
            with self.captureOnCommitCallbacks(execute=True):
                answer = self.client.post(reverse("contact-requests"), json.dumps(BODY), content_type="application/json")
        self.assertEqual((answer.status_code, ContactRequest.from_visitors.count()), (201, 1))

    def test_the_limit_runs_for_a_check_too(self):
        with mock.patch.object(api.form_check, "signed", return_value=True), mock.patch.object(api.AnonRateThrottle, "allow_request", return_value=False) as limit:
            self.assertEqual(self.send()[0].status_code, 201)
        limit.assert_called_once()

    def test_the_worker_mails_the_team(self):
        row = ContactRequest.objects.create(**BODY)
        with mock.patch.object(tasks, "get_admin_emails", return_value=["team@example.com"]), mock.patch.object(tasks.DjangoEmailService, "send_simple") as send:
            tasks.tell_the_team(row.pk)
        self.assertEqual(send.call_args.kwargs["recipient_list"], ["team@example.com"])
        row.refresh_from_db()
        self.assertIsNotNone(row.mailed_at)

    def test_a_wrong_body_or_a_forged_mark_stores_nothing(self):
        self.assertEqual(self.send({"name": "x"})[0].status_code, 400)
        forged = f"v1.lead.{uuid.uuid4()}.1.{'0' * 64}"
        self.assertEqual(self.send(**{marks.HEADER: forged})[0].status_code, 400)
        self.assertFalse(ContactRequest.objects.exists())

    def test_rows_of_a_check_are_in_no_list_and_go_away(self):
        run = uuid.uuid4()
        ContactRequest.objects.create(**BODY, form_check=run)
        self.assertFalse(ContactRequest.from_visitors.exists())
        form_check.clean([run])
        self.assertFalse(ContactRequest.objects.exists())
