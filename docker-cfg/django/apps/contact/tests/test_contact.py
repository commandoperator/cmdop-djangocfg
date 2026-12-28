"""A visitor's request reaches the team; a form check takes the same way and stays out of the lists."""

import json
import uuid
from datetime import UTC, datetime
from unittest import mock

from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse

from redis.exceptions import ConnectionError

from django_cfg.modules.django_form_check import marks

from apps.contact import api, form_check, tasks
from apps.contact.models import ContactRequest

BODY = {"name": "Avery", "email": "avery@example.com", "message": "Hello"}


class ContactTests(TestCase):
    def setUp(self):
        cache.clear()  # the limit of five a minute counts across tests

    def send(self, body=BODY, **headers):
        with mock.patch.object(tasks.tell_the_team, "delay") as delay, self.captureOnCommitCallbacks(execute=True):
            answer = self.client.post(reverse("contact-requests"), json.dumps(body), content_type="application/json", headers=headers)
        return answer, delay

    def test_a_request_is_stored_and_handed_to_the_worker(self):
        answer, delay = self.send()
        self.assertEqual((answer.status_code, answer.json()), (201, {"received": True}))
        row = ContactRequest.objects.without_checks().get()
        delay.assert_called_once_with(row.pk)
        self.assertIsNone(row.form_check)

    def test_a_dead_redis_does_not_lose_a_request(self):
        away = ConnectionError("redis is away")
        with mock.patch.object(api.AnonRateThrottle, "allow_request", side_effect=away), mock.patch.object(tasks.tell_the_team, "delay", side_effect=away):
            with self.captureOnCommitCallbacks(execute=True):
                answer = self.client.post(reverse("contact-requests"), json.dumps(BODY), content_type="application/json")
        self.assertEqual((answer.status_code, ContactRequest.objects.without_checks().count()), (201, 1))

    def test_the_limit_runs_for_a_check_too(self):
        with mock.patch.object(marks, "signed", return_value=True), mock.patch.object(api.AnonRateThrottle, "allow_request", return_value=False) as limit:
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
        self.assertFalse(ContactRequest.objects.without_checks().exists())
        form_check.clean([run])
        self.assertFalse(ContactRequest.objects.exists())

    def test_what_the_page_knows_reaches_the_mail(self):
        said = {"timezone": "Asia/Tokyo", "visits": 2, "pageCount": 3, "activeSeconds": 130, "firstSeenAt": "2026-12-01T10:00:00Z", "pages": [{"at": "2026-12-27T03:00:00Z", "path": "/pricing", "title": "Pricing"}]}
        now = datetime(2026, 12, 27, 3, 5, tzinfo=UTC)
        with mock.patch("django.utils.timezone.now", return_value=now), mock.patch("django_cfg.modules.django_leads.visit.datetime", wraps=datetime) as clock:
            clock.now.return_value = now
            self.assertEqual(self.send({**BODY, "visit": said}, **{"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36"})[0].status_code, 201)
        row = ContactRequest.objects.get()
        text = tasks.about_the_visitor(row.visit, row.created_at)
        for line in ("Their time: Sun 12:05 (Asia/Tokyo)", "Engagement: visit 2, 3 pages, 2 min active", "  12:00 Pricing", "Device: desktop"):
            self.assertIn(line, text)
        self.assertNotIn("Where", text)

    def test_a_spoilt_visit_never_refuses_a_request(self):
        for said in (None, 7, "x", [], {"pages": 5}, {"timezone": "\u0000"}):
            cache.clear()
            self.assertEqual(self.send({**BODY, "visit": said})[0].status_code, 201, said)
        self.assertEqual(tasks.about_the_visitor(None, None), "")

    def test_the_form_check_proves_that_the_visit_arrives(self):
        from django.test import RequestFactory
        from django_cfg.modules.django_leads import visit_of

        said = form_check.lead(mock.Mock(pk="r1"))["visit"]
        self.assertEqual([page.path for page in visit_of(RequestFactory().post("/"), said).pages], ["/form-check"])
        mark = marks.Mark(uuid.uuid4(), "contact")
        for body, called in (({**BODY, "visit": said}, "prove"), (BODY, "fail")):
            cache.clear()
            with mock.patch.object(api.form_check, "mark", return_value=mark), mock.patch.object(api.form_check, "prove") as prove, mock.patch.object(api.form_check, "fail") as fail:
                self.assertEqual(self.send(body)[0].status_code, 201)
            ways = [call.args[1] for call in {"prove": prove, "fail": fail}[called].call_args_list]
            self.assertIn("visit", ways)
