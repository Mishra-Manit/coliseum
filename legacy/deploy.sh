#!/bin/bash
set -e

# Derive paths from this scripts location so it works on any host/user
REPO_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
PROJECT_DIR="$REPO_DIR/backend"
FRONTEND_DIR="$REPO_DIR/frontend"
SERVICE="coliseum"

echo "========================================"
echo "Starting Deployment: Coliseum Backend"
echo "Repo: $REPO_DIR"
echo "========================================"

# Any failure after this point must not leave the live trading daemon stopped with
# real positions unmonitored. INT/TERM matter as much as ERR: the graceful-shutdown wait
# and the npm/remotion steps are minutes long, and Ctrl-C there exits with the daemon down.
trap 'sudo systemctl start "$SERVICE" || true' ERR INT TERM

echo "Pulling latest code..."
cd "$REPO_DIR"
git pull origin main

source "$PROJECT_DIR/venv/bin/activate"

# Migrations run BEFORE the shutdown: they are additive and safe against the running
# old code, and a Supabase blip here must abort with the daemon still up.
echo "Applying database migrations..."
cd "$PROJECT_DIR"
alembic upgrade head
cd "$REPO_DIR"

echo "Requesting graceful shutdown..."
sudo systemctl kill --signal=SIGTERM "$SERVICE" 2>/dev/null || true

MAX_WAIT=300
ELAPSED=0
INTERVAL=5
while [ $ELAPSED -lt $MAX_WAIT ]; do
    if ! systemctl is-active --quiet "$SERVICE"; then
        echo "Service stopped gracefully after ${ELAPSED}s."
        break
    fi
    sleep $INTERVAL
    ELAPSED=$((ELAPSED + INTERVAL))
    echo "  Waiting for current cycle to finish... (${ELAPSED}s/${MAX_WAIT}s)"
done

if systemctl is-active --quiet "$SERVICE"; then
    echo "Timed out waiting. Force stopping..."
    sudo systemctl stop "$SERVICE"
fi

# Dependencies are installed while the daemon is DOWN: pip replaces files under
# site-packages, which a running process should not be holding.
# A collector oneshot firing mid-install runs against half-written site-packages.
sudo systemctl stop coliseum-collector.timer 2>/dev/null || true

echo "Checking for new Python dependencies..."
pip install -q -r "$PROJECT_DIR/requirements.txt"

if [ -f "$FRONTEND_DIR/package-lock.json" ]; then
    echo "Checking for frontend/Remotion dependencies..."
    sudo apt-get update -qq
    sudo apt-get install -y -qq \
        libnss3 \
        libdbus-1-3 \
        libatk1.0-0 \
        libasound2t64 \
        libxrandr2 \
        libxkbcommon-dev \
        libxfixes3 \
        libxcomposite1 \
        libxdamage1 \
        libgbm-dev \
        libcups2 \
        libcairo2 \
        libpango-1.0-0 \
        libatk-bridge2.0-0
    cd "$FRONTEND_DIR"
    npm ci --omit=dev
    npx remotion browser ensure
fi

echo "Syncing systemd unit files..."
UNIT_CHANGED=0

for UNIT in \
    coliseum.service \
    coliseum-collector.service \
    coliseum-collector.timer
do
    UNIT_SRC="$REPO_DIR/infra/$UNIT"
    UNIT_DST="/etc/systemd/system/$UNIT"
    if [ -f "$UNIT_SRC" ] && ! sudo diff -q "$UNIT_DST" "$UNIT_SRC" >/dev/null 2>&1; then
        echo "  Updating $UNIT..."
        sudo cp "$UNIT_SRC" "$UNIT_DST"
        UNIT_CHANGED=1
    fi
done
if [ "$UNIT_CHANGED" -eq 1 ]; then
    sudo systemctl daemon-reload
else
    echo "  Unit files unchanged."
fi

echo "Enabling collector timers..."
sudo systemctl enable --now coliseum-collector.timer

echo "Restarting trading daemon..."
sudo systemctl start "$SERVICE"

echo "Waiting 5 seconds for startup..."
sleep 5

echo "Deployment complete. Checking status:"
# `status` exits 3 when the unit is not active, which under `set -e` would abort before
# the timer listing prints -- on exactly the deploy where you need to see it.
sudo systemctl status "$SERVICE" --no-pager || true
echo ""
sudo systemctl list-timers 'coliseum-collector*' --no-pager
