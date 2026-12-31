"""Automated tests for BriefReady backend analyzer and /generate-brief endpoint."""

from __future__ import annotations

import unittest
from app import app


class BriefReadyTestCase(unittest.TestCase):
    def setUp(self) -> None:
        app.testing = True
        self.client = app.test_client()

    def test_homepage_loads(self) -> None:
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)
        html = resp.get_data(as_text=True)
        self.assertIn("Turn Unclear Requests into Clear Project Briefs.", html)
        self.assertIn("Enter Your Project Request", html)
        self.assertIn("BriefReady", html)

    def test_health_endpoint(self) -> None:
        resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["status"], "ok")

    def test_empty_request_rejected(self) -> None:
        resp = self.client.post("/generate-brief", json={"request": "   "})
        self.assertEqual(resp.status_code, 400)
        data = resp.get_json()
        self.assertFalse(data["success"])
        self.assertIn("error", data)

    def test_invalid_json_rejected(self) -> None:
        resp = self.client.post("/generate-brief", data="not json", content_type="application/json")
        self.assertEqual(resp.status_code, 400)
        self.assertFalse(resp.get_json()["success"])

    def test_irrelevant_and_short_input_handled_gracefully(self) -> None:
        short_resp = self.client.post("/generate-brief", json={"request": "hi there"})
        self.assertEqual(short_resp.status_code, 200)
        self.assertFalse(short_resp.get_json()["is_relevant"])

        gibberish_resp = self.client.post("/generate-brief", json={"request": "asdfghjkl qwrtyp zxcvbnm"})
        self.assertEqual(gibberish_resp.status_code, 200)
        self.assertFalse(gibberish_resp.get_json()["is_relevant"])

        unrelated_resp = self.client.post("/generate-brief", json={"request": "My cat slept on the sunny sofa all afternoon."})
        self.assertEqual(unrelated_resp.status_code, 200)
        self.assertFalse(unrelated_resp.get_json()["is_relevant"])

    def test_dynamic_analysis_distinct_inputs(self) -> None:
        bakery_msg = (
            "We need a modern bakery website with 5 pages: home page, menu page, about page, "
            "gallery, and a contact form. Maybe add online pre-orders later. Need it ASAP."
        )
        saas_msg = (
            "Build a SaaS web app using React and Python Flask for small teams. "
            "Include login, admin dashboard, Stripe billing, and launch by March 15 with a $8,000 budget."
        )

        r1 = self.client.post("/generate-brief", json={"request": bakery_msg}).get_json()
        r2 = self.client.post("/generate-brief", json={"request": saas_msg}).get_json()

        self.assertTrue(r1["success"] and r1["is_relevant"])
        self.assertTrue(r2["success"] and r2["is_relevant"])

        # Original request preserved verbatim
        self.assertEqual(r1["original_request"], bakery_msg)
        self.assertEqual(r2["original_request"], saas_msg)

        # Outputs are genuinely tailored and different
        self.assertNotEqual(r1["project_type"], r2["project_type"])
        self.assertNotEqual(r1["confirmed_requirements"], r2["confirmed_requirements"])
        self.assertNotEqual(r1["deliverables"], r2["deliverables"])

        # Check specific detection accuracy
        r1_confirmed_text = " ".join(i["text"] for i in r1["confirmed_requirements"]).lower()
        self.assertIn("contact", r1_confirmed_text)
        self.assertIn("5 pages", r1_confirmed_text)
        self.assertNotIn("stripe", r1_confirmed_text)

        r1_unclear_text = " ".join(i["text"] for i in r1["unclear_requirements"]).lower()
        self.assertIn("modern", r1_unclear_text)
        self.assertIn("asap", r1_unclear_text)

        r2_confirmed_text = " ".join(i["text"] for i in r2["confirmed_requirements"]).lower()
        self.assertIn("stripe", r2_confirmed_text)
        self.assertIn("react", r2_confirmed_text)
        self.assertIn("8,000", r2_confirmed_text)

        r2_missing_cats = " ".join(i["category"] for i in r2["missing_information"]).lower()
        self.assertNotIn("budget range", r2_missing_cats)
        self.assertNotIn("timeline & deadline", r2_missing_cats)

        # Deliverables start unchecked and client questions are non-empty
        self.assertTrue(all(d["checked"] is False for d in r1["deliverables"]))
        self.assertGreater(len(r1["client_questions"]), 0)
        self.assertGreater(len(r2["client_questions"]), 0)

    def test_no_invented_confirmed_requirements_on_purely_vague_input(self) -> None:
        vague = "I need a modern, clean, nice, affordable website soon maybe."
        data = self.client.post("/generate-brief", json={"request": vague}).get_json()
        self.assertTrue(data["is_relevant"])
        self.assertEqual(len(data["confirmed_requirements"]), 0)
        self.assertGreaterEqual(len(data["unclear_requirements"]), 3)


if __name__ == "__main__":
    unittest.main()
