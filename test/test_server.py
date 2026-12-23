"""Run: .venv/bin/python -m unittest discover -s test"""
import json
import os
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import quest  # noqa: E402
import server  # noqa: E402

FIXTURE = os.path.join(os.path.dirname(__file__), "tasks.json")


class AnswerChecking(unittest.TestCase):
    def task(self, *answers):
        return {"answers": list(answers)}

    def test_case_yo_punctuation_spaces(self):
        t = self.task("Ёлка")
        for given in ["елка", "ЁЛКА", "  ёлка! ", "Ёлка."]:
            self.assertTrue(quest.is_correct(given, t), given)

    def test_numbers_are_exact(self):
        t = self.task("364")
        self.assertTrue(quest.is_correct(" 364 ", t))
        self.assertFalse(quest.is_correct("365", t))
        self.assertFalse(quest.is_correct("36", t))

    def test_typos_are_wrong(self):
        self.assertFalse(quest.is_correct("снеговек", self.task("снеговик")))

    def test_any_listed_answer(self):
        t = self.task("Santa", "Санта")
        self.assertTrue(quest.is_correct("санта", t))
        self.assertTrue(quest.is_correct("SANTA", t))
        self.assertTrue(quest.is_correct("Дед-Мороз", self.task("дед мороз")))
        self.assertFalse(quest.is_correct("", t))


class ConfigChecks(unittest.TestCase):
    def load(self, tasks):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump({"tasks": tasks}, f)
        try:
            return quest.load_config(f.name)
        finally:
            os.unlink(f.name)

    def test_slugs_come_from_the_wording(self):
        a, b = self.load([{"text": "A", "answers": ["1"]}, {"text": "B", "answers": ["1"]}])["tasks"]
        self.assertRegex(a["slug"], r"^[0-9a-f]{10}$")
        self.assertNotEqual(a["slug"], b["slug"])
        with self.assertRaises(ValueError):
            self.load([{"text": "A", "answers": ["1"]}, {"text": "A", "answers": ["2"]}])

    def test_bad_answers_rejected(self):
        for answers in [[], "3", ["?!"]]:
            with self.assertRaises(ValueError, msg=answers):
                self.load([{"text": "A", "answers": answers}])

    def test_todo_warns(self):
        self.assertEqual(len(self.load([{"text": "A", "answers": ["TODO"]}])["warnings"]), 1)

    def test_fixture_is_clean(self):
        self.assertEqual(quest.load_config(FIXTURE)["warnings"], [])

    def test_newest_tasks_file_is_the_default(self):
        with tempfile.TemporaryDirectory() as d:
            for name in ["tasks-2026.json", "tasks-2027.json", "tasks-2025.json"]:
                open(os.path.join(d, name), "w").close()
            saved = os.environ.pop("TASKS", None)
            try:
                self.assertEqual(quest.default_tasks_path(d), os.path.join(d, "tasks-2027.json"))
                os.environ["TASKS"] = "other.json"
                self.assertEqual(quest.default_tasks_path(d), "other.json")
            finally:
                os.environ.pop("TASKS", None)
                if saved is not None:
                    os.environ["TASKS"] = saved


class Http(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = server.create_app(FIXTURE).test_client()
        cls.tasks = quest.load_config(FIXTURE)["tasks"]

    def post(self, body):
        return self.client.post("/api/answer", json=body).get_json()

    def test_task_never_contains_answers(self):
        for t in self.tasks:
            r = self.client.get("/api/task/" + t["slug"])
            self.assertEqual(r.status_code, 200)
            self.assertNotIn("answers", r.get_json())
            for a in t["answers"]:
                self.assertNotIn(a, r.get_data(as_text=True))

    def play(self, seed):
        """Follow the chain of correct answers; returns the slugs in the order they were given."""
        slug, seen = self.client.get("/api/meta?seed=" + seed).get_json()["first"], []
        answers = {t["slug"]: t["answers"][0] for t in self.tasks}
        while slug:
            seen.append(slug)
            task = self.client.get(f"/api/task/{slug}?seed={seed}").get_json()
            self.assertEqual(task["number"], len(seen))
            self.assertEqual(self.post({"slug": slug, "answer": "nope", "seed": seed}), {"correct": False})
            slug = self.post({"slug": slug, "answer": answers[slug], "seed": seed})["next"]
        return seen

    def test_each_team_plays_every_task_once_in_its_own_order(self):
        orders = {tuple(self.play(seed)) for seed in "abcdefghij"}
        for o in orders:
            self.assertEqual(sorted(o), sorted(t["slug"] for t in self.tasks))
        self.assertGreater(len(orders), 1)
        self.assertEqual(self.play("same"), self.play("same"))

    def test_bad_requests(self):
        self.assertEqual(self.client.post("/api/answer", data="junk").status_code, 404)
        self.assertEqual(self.client.post("/api/answer", json={"slug": "nope"}).status_code, 404)

    def test_unknown_slug_and_path_traversal_404(self):
        for path in ["/api/task/nope", "/static/../server.py", "/static/%2e%2e/server.py", "/tasks.json"]:
            self.assertEqual(self.client.get(path).status_code, 404, path)

    def test_pages_and_static(self):
        for path in ["/", "/done", "/t/anything", "/static/app.js"]:
            with self.client.get(path) as r:
                self.assertEqual(r.status_code, 200, path)

    def test_security_headers(self):
        with self.client.get("/") as r:
            self.assertIn("frame-ancestors 'none'", r.headers["Content-Security-Policy"])
            self.assertEqual(r.headers["X-Content-Type-Options"], "nosniff")


if __name__ == "__main__":
    unittest.main()
