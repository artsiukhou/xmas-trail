#!/usr/bin/env python3
"""Xmas Trail: a tiny quest server for a home treasure hunt.

The server keeps the answers secret and checks them; the players' progress
lives only in their own browser (localStorage). Nothing is stored here.

    python3 server.py [--host 0.0.0.0] [--port 8025] [--config tasks-2026.json]   # waitress
    flask --app server run --debug --port 8025                                    # development

Without --config it uses $TASKS, else the newest tasks-*.json.
"""

import argparse

from flask import Flask, abort, jsonify, request
from waitress import serve

from quest import Config, default_tasks_path, is_correct, order, public_task


def create_app(tasks_path=None):
    config = Config(tasks_path or default_tasks_path())
    config.get()  # fail fast on a broken file

    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 10_000

    def find(slug, seed):
        """The task, and this team's order with the task's position in it."""
        tasks = {t["slug"]: t for t in config.get()["tasks"]}
        if slug not in tasks:
            abort(404)
        slugs = order(tasks.values(), seed)
        return tasks[slug], slugs, slugs.index(slug)

    @app.after_request
    def security_headers(resp):
        # The page loads only its own files, can't be framed, and content types aren't guessed.
        resp.headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'"
        resp.headers["X-Content-Type-Options"] = "nosniff"
        return resp

    @app.errorhandler(404)
    def not_found(_):
        return jsonify(error="not found"), 404

    # Each team's browser picks a random seed when it starts; it decides the team's task order.
    @app.get("/api/meta")
    def meta():
        cfg = config.get()
        return jsonify(texts=cfg["texts"], first=order(cfg["tasks"], request.args.get("seed", ""))[0])

    @app.get("/api/task/<slug>")
    def task(slug):
        t, slugs, i = find(slug, request.args.get("seed", ""))
        return jsonify(public_task(t, i + 1, len(slugs)))

    @app.post("/api/answer")
    def answer():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            body = {}
        t, slugs, i = find(str(body.get("slug")), body.get("seed", ""))
        if not is_correct(body.get("answer", ""), t):
            return jsonify(correct=False)
        return jsonify(correct=True, next=slugs[i + 1] if i + 1 < len(slugs) else None)

    # Every page is the same single-page app; it reads the URL itself.
    @app.get("/")
    @app.get("/done")
    @app.get("/t/<slug>")
    def page(slug=None):
        return app.send_static_file("index.html")

    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Xmas Trail quest server")
    parser.add_argument("--host", default="127.0.0.1", help="0.0.0.0 opens it to everyone on the network")
    parser.add_argument("--port", type=int, default=8025)
    parser.add_argument("--config", help="tasks file (default: $TASKS, else the newest tasks-*.json)")
    args = parser.parse_args()
    print(f"Xmas Trail running on http://{args.host}:{args.port}  (Ctrl+C to stop)")
    serve(create_app(args.config), host=args.host, port=args.port)
