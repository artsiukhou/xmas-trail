#!/bin/bash
# Build Xmas Trail here and install or update it on a Raspberry Pi. Needs Podman on both. Run on your computer:
#   ./deploy/deploy.sh              # build the image, copy the tasks file, (re)start the service
#   ./deploy/deploy.sh --tasks      # only copy the tasks file (the running app picks it up, no restart)
# The tasks file is the newest tasks-*.json, or TASKS=path/to/file.json.
# Where to deploy comes from PI_HOST (user@host), set in your shell or in the git-ignored deploy.local.env.
set -euo pipefail
cd "$(dirname "$0")/.."

# A PI_HOST already set in the shell wins over the file.
shell_pi_host="${PI_HOST:-}"
if [ -f deploy.local.env ]; then source ./deploy.local.env; fi
target="${shell_pi_host:-${PI_HOST:-}}"
if [ -z "$target" ]; then
  echo "PI_HOST is not set: put PI_HOST=<user>@<host> in deploy.local.env (see README)." >&2
  exit 1
fi

# Pick the tasks file and refuse to ship a broken one, using the same code as the server.
tasks=$(PYTHONDONTWRITEBYTECODE=1 python3 -c '
import sys, quest
path = quest.default_tasks_path()
for w in quest.load_config(path)["warnings"]:
    print("warning:", w, file=sys.stderr)
print(path)')

send_tasks() {
  # Always tasks.json on the Pi. Write to a temp file and rename, so the app never reads a half-copied file.
  # World-readable: inside the container the app runs as an unprivileged user.
  ssh "$target" 'mkdir -p ~/xmas-trail && cd ~/xmas-trail && cat > .tmp && chmod 644 .tmp && mv .tmp tasks.json' < "$tasks"
  echo "$(basename "$tasks") copied to the Pi."
}

if [ "${1:-}" = "--tasks" ]; then
  send_tasks
  exit 0
fi

# Build here, then send the finished image over SSH. The Pi only runs it.
podman build --platform linux/arm64 -t localhost/xmas-trail .
echo "Sending the image to the Pi..."
podman save localhost/xmas-trail | gzip | ssh "$target" podman load
send_tasks
ssh "$target" 'mkdir -p ~/.config/systemd/user && cat > ~/.config/systemd/user/xmas-trail.service' < deploy/xmas-trail.service

ssh "$target" bash <<'REMOTE'
set -euo pipefail
systemctl --user daemon-reload
systemctl --user enable xmas-trail
systemctl --user restart xmas-trail
# Keep user services (and so the quest) running after you log out of SSH.
loginctl enable-linger "$USER" 2>/dev/null || true

# Started isn't the same as working: wait until the page answers.
for _ in {1..20}; do
  if podman exec xmas-trail wget -qO /dev/null http://127.0.0.1:8025/api/meta </dev/null 2>/dev/null; then
    echo "Xmas Trail is running on http://$(hostname -I | cut -d' ' -f1):8025"
    exit 0
  fi
  sleep 1
done
echo "Xmas Trail didn't start. Recent logs:" >&2
journalctl --user -u xmas-trail -n 30 --no-pager >&2
exit 1
REMOTE
