# 🎄 Xmas Trail

A tiny, festive web app for a home treasure hunt. Players open a link on their phone, name their team and solve
tasks one after another. Each task has text, instructions, an answer field and optional hints. A correct answer
reveals the next task; after the last one, players are sent off to collect their gifts.

- **Small.** A short Flask app plus a static page, with no build step.
- **Players can't cheat by peeking.** Answers stay on the server and never reach the browser.
- **Each team gets its own random order,** so teams don't just follow each other around the house.
- **Players can't skip ahead.** A task's URL (`/t/3f9a1c07be`) is a hash of its text, and the server hands it out
  only after the previous task is solved.
- **Nothing is stored on the server.** Progress lives in each phone's browser, so reloading the page or locking the
  phone loses nothing.
- **Answers are checked leniently.** Capital letters, `ё`/`е`, punctuation and spaces don't matter.

## Write your quest

Each quest is a `tasks-<year>.json` file; the app uses the newest one. To play another quest, set
`TASKS=path/to/file.json`. Start from the previous year's file:

```sh
cp tasks-2026.json tasks-2027.json
```

```json
{
  "texts": { "title": "Рождественский квест", "finishText": "Бегите к хозяевам за подарками 🎁" },
  "tasks": [
    {
      "text": "Кто-то перепутал все буквы: ВИКНЕГОС",
      "instructions": "Какое слово здесь спрятано?",
      "hints": ["Он стоит во дворе с морковкой вместо носа."],
      "answers": ["снеговик"]
    }
  ]
}
```

| Field | |
|---|---|
| `text`, `instructions` | Shown on the task card. Line breaks (`\n`) are kept. |
| `hints` | Revealed one at a time when players ask. |
| `answers` | Every accepted answer. If all of them are numbers, phones show a number keyboard. |

`texts` overrides any wording on the page; the full list is the `T` object at the top of `static/app.js`.

Don't change a task's `text` or `instructions` while teams are playing: its URL is made from them, so a team that
is on that task would see "task not found". Answers and hints are safe to edit at any time.

## Run it on your computer

Use a virtualenv. It's the quickest way to edit and test, and keeps Flask out of your system Python:

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt    # once
.venv/bin/flask --app server run --debug --port 8025                 # http://127.0.0.1:8025
```

To check the exact image that will run on the Pi before deploying (optional):

```sh
podman build -t localhost/xmas-trail .
podman run --rm -p 8025:8025 -v "$PWD/tasks-2026.json":/app/config/tasks.json:ro localhost/xmas-trail
```

The server rereads the tasks file whenever it changes, so you don't need to restart it. If you save a file with a
mistake, the server keeps the previous version and prints the error. At startup it lists answers that still say
`TODO`. Use a private browser window to test, and press "Начать заново" to start over.

## Deploy to the Raspberry Pi

You need Podman on both your computer and the Pi. The image is built on your computer and sent to the Pi. It
contains only the app: the tasks file is copied separately to `~/xmas-trail/tasks.json` on the Pi.

```sh
echo 'PI_HOST=<user>@<pi-address>' > deploy.local.env   # git-ignored
./deploy/deploy.sh                                       # build, copy, (re)start
./deploy/deploy.sh --tasks                               # after editing tasks: copy them only, no restart
```

The script prints the address to share with players, e.g. `http://192.168.1.10:8025`. The app starts again by
itself if it crashes or the Pi reboots. To see logs on the Pi, run `journalctl --user -u xmas-trail -f`. To switch
the app off after the party, run `systemctl --user disable --now xmas-trail`.

Anyone on your home Wi-Fi can open the quest. Don't forward the port on your router: that would put it on the
public internet.

## Development

```sh
.venv/bin/python -m unittest discover -s test
```

## License

[MIT](LICENSE)
