#!/bin/bash
# Started by launchd as the unprivileged _www user.
set -euo pipefail
release=$(cd "$(dirname "$0")/../.." && pwd -P)
root=${IMAS_LIVE_ROOT:-/usr/local/imas-live}

# Optional settings, such as MYGO_ADMIN_KEY. Lines of NAME=value.
if [[ -r "$root/settings.env" ]]; then
    while IFS='=' read -r name value; do
        [[ "$name" =~ ^MYGO_[A-Z_]+$ ]] && export "$name=$value"
    done < "$root/settings.env"
fi
export MYGO_FIXED_ROOMS_FILE="$root/data/fixed-rooms.json"
export PYTHONPATH="$release/packages" PYTHONDONTWRITEBYTECODE=1 PYTHONNOUSERSITE=1
cd "$release"
# Keeps the Mac awake while the server runs, without changing its settings.
/usr/bin/caffeinate -is -w $$ &
exec "$release/python/bin/python3.12" -m server.app --host 127.0.0.1 --port "${IMAS_LIVE_PORT:-18743}"
