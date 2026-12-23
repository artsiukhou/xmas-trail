# Xmas Trail

A home treasure-hunt quest: a Flask app (`server.py`, served by waitress) checks answers and serves the
single-page app in `static/`. Players' progress lives only in their browser's localStorage.

## Commands
- Setup: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`.
- `.venv/bin/python -m unittest discover -s test`: tests. Run them after every change.
- `.venv/bin/flask --app server run --debug --port 8025`: local run (uses `$TASKS`, else the newest `tasks-*.json`).

## Hard rules
- **No personal data in committed files**: no guest names, no email, no Pi address (that lives in the
  git-ignored `deploy.local.env`). The quests (`tasks-<year>.json`) are committed on purpose: the user chose to
  publish them. Tests use their own generic `test/tasks.json`, never a real quest.
- **Slugs are computed**, never written in the tasks file: a hash of `text` + `instructions` (`load_config`).
  They appear in the URL, so they must never reveal the answer or the hiding place.
- **Task order is per team:** the browser picks a random `seed` at start; `quest.order(tasks, seed)` shuffles
  deterministically. The server stays stateless and only reveals the next slug after a correct answer.
- **A task is only `text`, `instructions`, `hints`, `answers`.** Don't add fields the user hasn't asked for.
- **Answers never reach the browser.** `/api/task` returns `public_task()` only; there is a test for it.
- **Dependencies are Flask and waitress only** (pinned in `requirements.txt`); `quest.py` stays standard-library
  only, because `deploy.sh` imports it with the system Python to pick and validate the tasks file. No build tools.
- Only the user runs `deploy/deploy.sh`.

## Layout
- `quest.py`: answer normalisation (exact match after normalising; no typo tolerance, by the user's choice),
  picking and loading the tasks file (hot reload by mtime), per-team order. Pure logic.
- `server.py`: Flask routes (`create_app()`), security headers; `python3 server.py` serves with waitress.
- `static/app.js`: router (`/`, `/t/<slug>`, `/done`), screens, UI strings in `T` (overridable via `texts`).
- `Containerfile`, `deploy/`: rootless Podman + a systemd user service on the Pi. The image never contains
  a tasks file; deploy.sh copies it to `~/xmas-trail/tasks.json`, mounted read-only. New runtime files must be
  added to `Containerfile` and `.containerignore`.
- The CSP blocks inline scripts and inline style attributes: keep JS in `static/app.js`, and set styles via CSSOM.

## User preferences
- The game content is in Russian; code, README and comments in English.
- Keep the README short and focused on what the user needs.
