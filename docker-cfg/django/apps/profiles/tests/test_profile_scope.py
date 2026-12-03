"""Profile API is owner-scoped: user A never reads or changes user B's profile."""
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from apps.profiles.models import UserProfile


class ProfileScopeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.a = User.objects.create_user(email="a@example.invalid", username="alice", password=None,
                                         first_name="Alice")
        cls.b = User.objects.create_user(email="b@example.invalid", username="bob", password=None,
                                         first_name="Bobby")
        cls.staff = User.objects.create_user(email="staff@example.invalid", username="staff", password=None,
                                             is_staff=True)
        UserProfile.objects.filter(user=cls.b).update(company="B Corp", job_title="B title")

    def setUp(self):
        self.client = APIClient()
        self.pa = UserProfile.objects.get(user=self.a)
        self.pb = UserProfile.objects.get(user=self.b)

    def as_user(self, user):
        self.client.force_authenticate(user)
        return self.client

    def detail(self, profile):
        return reverse("Profiles-detail", args=[profile.pk])

    def rows(self, response):
        body = response.json()
        return body["results"] if isinstance(body, dict) and "results" in body else body

    def assert_b_unchanged(self):
        self.pb.refresh_from_db()
        self.assertEqual((self.pb.company, self.pb.job_title), ("B Corp", "B title"))

    def assert_no_b(self, response):
        self.assertNotIn("b@example.invalid", response.content.decode())
        self.assertNotIn("B Corp", response.content.decode())

    def test_anonymous_gets_401(self):
        for name, args in (("Profiles-list", []), ("Profiles-me", []), ("Profiles-stats", []),
                           ("Profiles-detail", [self.pa.pk])):
            with self.subTest(route=name):
                self.assertEqual(self.client.get(reverse(name, args=args)).status_code, 401)

    def test_list_returns_only_own_profile(self):
        client = self.as_user(self.a)
        for query in ({}, {"user": self.b.pk}, {"search": "Bobby"}, {"search": "B Corp"}):
            with self.subTest(query=query):
                response = client.get(reverse("Profiles-list"), query)
                self.assertEqual(response.status_code, 200)
                self.assertEqual([row["id"] for row in self.rows(response)], [self.pa.pk])
                self.assert_no_b(response)

    def test_other_profile_is_404_for_every_method(self):
        client = self.as_user(self.a)
        url = self.detail(self.pb)
        self.assertEqual(client.get(url).status_code, 404)
        self.assertEqual(client.patch(url, {"company": "pwned"}, format="json").status_code, 404)
        self.assertEqual(client.put(url, {"company": "pwned", "job_title": "pwned"}, format="json").status_code, 404)
        self.assert_b_unchanged()

    def test_unknown_id_and_other_id_look_the_same(self):
        client = self.as_user(self.a)
        missing = reverse("Profiles-detail", args=[10 ** 9])
        self.assertEqual(client.get(missing).status_code, client.get(self.detail(self.pb)).status_code)

    def test_no_create_or_delete(self):
        client = self.as_user(self.a)
        self.assertEqual(client.delete(self.detail(self.pb)).status_code, 405)
        self.assertEqual(client.delete(self.detail(self.pa)).status_code, 405)
        self.assertEqual(client.post(reverse("Profiles-list"), {"user": self.b.pk}, format="json").status_code, 405)
        self.assertTrue(UserProfile.objects.filter(pk=self.pb.pk).exists())
        self.assertTrue(UserProfile.objects.filter(pk=self.pa.pk).exists())
        self.assertEqual(UserProfile.objects.filter(user=self.b).count(), 1)

    def test_own_profile_read_and_patch(self):
        client = self.as_user(self.a)
        response = client.get(self.detail(self.pa))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user_info"]["email"], "a@example.invalid")

        response = client.patch(self.detail(self.pa), {"company": "A Corp"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.pa.refresh_from_db()
        self.assertEqual(self.pa.company, "A Corp")

        response = client.put(self.detail(self.pa), {"company": "A2", "job_title": "Dev"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.pa.refresh_from_db()
        self.assertEqual((self.pa.company, self.pa.job_title), ("A2", "Dev"))
        self.assert_b_unchanged()

    def test_me_read_and_patch(self):
        client = self.as_user(self.a)
        response = client.get(reverse("Profiles-me"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["id"], self.pa.pk)
        self.assertEqual(response.json()["user_info"]["email"], "a@example.invalid")

        response = client.patch(reverse("Profiles-me"), {"job_title": "Lead"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["job_title"], "Lead")
        self.assertEqual(response.json()["user_info"]["email"], "a@example.invalid")
        self.pa.refresh_from_db()
        self.assertEqual(self.pa.job_title, "Lead")
        self.assert_b_unchanged()

    def test_stats_is_staff_only(self):
        self.assertEqual(self.as_user(self.a).get(reverse("Profiles-stats")).status_code, 403)
        response = self.as_user(self.staff).get(reverse("Profiles-stats"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["total_profiles"], UserProfile.objects.count())

    def test_staff_has_no_cross_user_access_through_this_route(self):
        client = self.as_user(self.staff)
        own = UserProfile.objects.get(user=self.staff)
        self.assertEqual([row["id"] for row in self.rows(client.get(reverse("Profiles-list")))], [own.pk])
        self.assertEqual(client.get(self.detail(self.pb)).status_code, 404)
        self.assertEqual(client.patch(self.detail(self.pb), {"company": "x"}, format="json").status_code, 404)
        self.assert_b_unchanged()

    def test_serializer_blanks_email_of_other_users(self):
        from rest_framework.test import APIRequestFactory
        from apps.profiles.api.serializers import UserProfileSerializer

        request = APIRequestFactory().get("/")
        request.user = self.a
        data = UserProfileSerializer(self.pb, context={"request": request}).data
        self.assertEqual(data["user_info"]["email"], "")
        self.assertEqual(UserProfileSerializer(self.pb).data["user_info"]["email"], "")
