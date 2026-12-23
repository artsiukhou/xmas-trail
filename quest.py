"""Quest logic: loading the tasks file and checking answers. Standard library only,
so deploy.sh can use it without Flask installed."""

import glob
import hashlib
import json
import os
import random
import re
import sys
import threading

HERE = os.path.dirname(os.path.abspath(__file__))


def normalize(text):
    """Lowercase, ё→е, keep only letters and digits: " Ёлка! " → "елка"."""
    return re.sub(r"[\W_]+", "", str(text).lower().replace("ё", "е"))


def is_correct(given, task):
    return normalize(given) in map(normalize, task["answers"])


def default_tasks_path(folder=HERE):
    """$TASKS if set, else the newest tasks-*.json in folder (tasks-2027.json beats tasks-2026.json)."""
    if os.environ.get("TASKS"):
        return os.environ["TASKS"]
    files = sorted(glob.glob(os.path.join(folder, "tasks-*.json")))
    if not files:
        raise SystemExit("No tasks file: create tasks-<year>.json or set TASKS=path/to/file.json")
    return files[-1]


def load_config(path):
    with open(path, encoding="utf-8") as f:
        raw = json.load(f)
    tasks = raw.get("tasks")
    if not tasks:
        raise ValueError("no tasks in config")

    warnings, seen = [], {}
    for i, task in enumerate(tasks, 1):
        # The task's URL: a hash of its wording, so it can't be guessed and doesn't give the hiding place away.
        wording = task.get("text", "") + "\n" + task.get("instructions", "")
        slug = task["slug"] = hashlib.sha256(wording.encode()).hexdigest()[:10]
        if slug in seen:
            raise ValueError(f"task #{i}: same text and instructions as task #{seen[slug]}")
        seen[slug] = i
        answers = task.get("answers")
        if not isinstance(answers, list) or not answers or not all(map(normalize, answers)):
            raise ValueError(f"task #{i}: answers must be a non-empty list of words or numbers")
        task["answers"] = [str(a) for a in answers]
        if any("todo" in normalize(a) for a in task["answers"]):
            warnings.append(f"task #{i} still has a TODO answer")

    return {"texts": raw.get("texts", {}), "tasks": tasks, "warnings": warnings}


class Config:
    """Holds the tasks file and rereads it whenever it changes on disk."""

    def __init__(self, path):
        self.path = path
        self.mtime = None
        self.data = None
        self.lock = threading.Lock()

    def get(self):
        with self.lock:
            mtime = os.path.getmtime(self.path)
            if mtime != self.mtime:
                self.mtime = mtime
                try:
                    self.data = load_config(self.path)
                except Exception as e:
                    if self.data is None:
                        raise
                    print(f"!! {self.path}: {e}. Keeping the previous version.", file=sys.stderr)
                    return self.data
                print(f"Loaded {len(self.data['tasks'])} tasks from {self.path}")
                for warning in self.data["warnings"]:
                    print(f"   warning: {warning}")
            return self.data


def order(tasks, seed):
    """This team's task order: a shuffle that is always the same for the same seed."""
    slugs = [t["slug"] for t in tasks]
    random.Random(str(seed)).shuffle(slugs)
    return slugs


def public_task(t, number, total):
    """What the browser may see: everything except the answers."""
    return {
        "slug": t["slug"],
        "number": number,
        "total": total,
        "text": t.get("text", ""),
        "instructions": t.get("instructions", ""),
        "hints": t.get("hints", []),
        "numeric": all(normalize(a).isdigit() for a in t["answers"]),
    }
