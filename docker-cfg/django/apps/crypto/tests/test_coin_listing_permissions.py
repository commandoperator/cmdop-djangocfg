"""Public coin reads are intentional; market-data writes are operator-only."""
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from apps.crypto.models import CoinListing


class CoinListingPermissionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.member = User.objects.create_user(
            email="member@example.invalid", username="coin-member", password=None
        )
        cls.staff = User.objects.create_user(
            email="staff@example.invalid", username="coin-staff", password=None,
            is_staff=True,
        )
        cls.coin = CoinListing.objects.create(symbol="DEMO", name="Demo coin")

    def setUp(self):
        self.list_url = reverse("Coins-list")
        self.detail_url = reverse("Coins-detail", args=[self.coin.pk])

    def caller(self, user=None):
        client = APIClient()
        if user:
            client.force_authenticate(user)
        return client

    def assert_public_reads(self, client):
        response = client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
        body = response.json()
        rows = body["results"] if isinstance(body, dict) else body
        self.assertIn(self.coin.pk, [row["id"] for row in rows])
        detail = client.get(self.detail_url)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["symbol"], "DEMO")
        self.assertEqual(client.head(self.detail_url).status_code, 200)
        self.assertEqual(client.options(self.list_url).status_code, 200)

    def test_public_reads_remain_public(self):
        for user in (None, self.member, self.staff):
            with self.subTest(role="anonymous" if user is None else user.is_staff):
                self.assert_public_reads(self.caller(user))

    def assert_writes_refused(self, client, expected_status):
        initial = list(CoinListing.objects.order_by("pk").values())
        payload = {"symbol": "OTHER", "name": "Other coin"}
        for method, url in (
            ("post", self.list_url), ("put", self.detail_url),
            ("patch", self.detail_url), ("delete", self.detail_url),
        ):
            with self.subTest(method=method):
                response = getattr(client, method)(url, payload, format="json")
                self.assertIn(response.status_code, expected_status)
                self.assertEqual(list(CoinListing.objects.order_by("pk").values()), initial)

    def test_anonymous_writes_refused(self):
        self.assert_writes_refused(self.caller(), (401, 403))

    def test_authenticated_nonstaff_writes_refused(self):
        self.assert_writes_refused(self.caller(self.member), (403,))

    def test_staff_can_create_replace_update_and_delete(self):
        client = self.caller(self.staff)
        created = client.post(self.list_url, {"symbol": "NEW", "name": "New coin"}, format="json")
        self.assertEqual(created.status_code, 201)
        row = CoinListing.objects.get(symbol="NEW")
        url = reverse("Coins-detail", args=[row.pk])
        self.assertEqual(client.put(url, {"symbol": "NEW", "name": "Replaced"}, format="json").status_code, 200)
        row.refresh_from_db()
        self.assertEqual(row.name, "Replaced")
        self.assertEqual(client.patch(url, {"name": "Updated"}, format="json").status_code, 200)
        row.refresh_from_db()
        self.assertEqual(row.name, "Updated")
        self.assertEqual(client.delete(url).status_code, 204)
        self.assertFalse(CoinListing.objects.filter(pk=row.pk).exists())
        self.assertTrue(CoinListing.objects.filter(pk=self.coin.pk).exists())
