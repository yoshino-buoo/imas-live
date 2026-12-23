#!/usr/bin/env bash
# Installs or updates the server from an archive made by scripts/build-release.py.
#   sudo bash install-release.sh imas-live-<version>.tar.gz
# The new release is started on a spare port first. If it fails there nothing
# changes; if it fails after the switch, the previous release is restored.
set -Eeuo pipefail

root=${IMAS_LIVE_ROOT:-/opt/imas-live}
units=${IMAS_LIVE_UNIT_DIR:-/etc/systemd/system}
python=${IMAS_LIVE_PYTHON:-/usr/bin/python3}
live_port=${IMAS_LIVE_PORT:-18743}
stage_port=${IMAS_LIVE_STAGE_PORT:-18744}
wait_seconds=${IMAS_LIVE_HEALTH_TIMEOUT:-45}
account=imas-live
service=imas-live.service

die() {
    printf 'imas-live: %s\n' "$*" >&2
    exit 1
}

(( $# == 1 )) || die 'Usage: install-release.sh imas-live-<version>.tar.gz'
archive=$1
[[ -f "$archive" ]] || die "No such archive: $archive"
name=$(basename -- "$archive" .tar.gz)
[[ "$name" =~ ^imas-live-[0-9A-Za-z][0-9A-Za-z.-]*$ ]] || die 'The archive must be named imas-live-<version>.tar.gz'
[[ "$root" == /?* ]] || die 'IMAS_LIVE_ROOT must be an absolute directory other than /'
[[ "$(id -u)" == 0 ]] || die 'Run with sudo'
"$python" -c 'import sys, venv; sys.exit(sys.version_info < (3, 12))' || die 'Python 3.12 or newer with venv is required'

if [[ -f "$archive.sha256" ]]; then
    "$python" -I - "$archive" <<'PY' || die 'The archive does not match its checksum'
import hashlib
import sys

path = sys.argv[1]
with open(path, "rb") as archive, open(path + ".sha256", encoding="ascii") as listed:
    sys.exit(hashlib.file_digest(archive, "sha256").hexdigest() != listed.read().split()[0])
PY
else
    printf 'imas-live: no %s.sha256 beside the archive, skipping the checksum\n' "${archive##*/}" >&2
fi

id "$account" >/dev/null 2>&1 ||
    useradd --system --user-group --home-dir "$root" --shell /usr/sbin/nologin "$account"
group=$(id -gn "$account")
release="$root/releases/$name"
current="$root/current"
previous=
if [[ -L "$current" ]]; then
    previous=$(readlink "$current")
elif [[ -e "$current" ]]; then
    die "$current is not a symbolic link"
fi
[[ "$previous" != "$release" ]] || die "$name is already running"
as_app=(runuser --user "$account" -- env -i PATH=/usr/bin:/bin HOME="$root" PYTHONDONTWRITEBYTECODE=1)

candidate=
switched=0
finished=0

healthy() {
    local port=$1 pid=${2:-} deadline=$((SECONDS + wait_seconds))
    while (( SECONDS < deadline )); do
        [[ -z "$pid" ]] || kill -0 "$pid" 2>/dev/null || return 1
        [[ "$(curl --disable --noproxy '*' --fail --silent --max-time 2 "http://127.0.0.1:$port/healthz")" != ok ]] || return 0
        sleep 1
    done
    return 1
}

point_current_at() {
    "$python" -I - "$1" "$current" <<'PY'
import os
import sys

target, link = sys.argv[1:]
os.symlink(target, link + ".new")
os.replace(link + ".new", link)
PY
}

cleanup() {
    local status=$?
    trap - EXIT
    set +e
    if [[ -n "$candidate" ]]; then
        kill "$candidate" 2>/dev/null
        wait "$candidate" 2>/dev/null
    fi
    if (( ! finished )); then
        if (( switched )); then
            if [[ -n "$previous" ]]; then
                printf 'imas-live: restoring %s\n' "${previous##*/}" >&2
                point_current_at "$previous" && systemctl restart "$service" && healthy "$live_port" ||
                    printf 'imas-live: the previous release did not come back, check: journalctl -u %s\n' "$service" >&2
            else
                systemctl stop "$service"
                rm -f -- "$current"
            fi
        fi
        rm -rf -- "$release"
    fi
    exit "$status"
}
trap cleanup EXIT

install -d -m 0755 "$root" "$root/releases"
rm -rf -- "$release"
install -d -m 0755 -o "$account" "$release"
tar -xzf "$archive" --strip-components=1 --no-same-owner --no-same-permissions -C "$release"
[[ -f "$release/server/app.py" && -f "$release/index.html" ]] || die 'The archive holds no server'
chown -hR "$account:$group" "$release"
"${as_app[@]}" "$python" -m venv "$release/.venv"
"${as_app[@]}" "$release/.venv/bin/python" -m pip install --disable-pip-version-check --no-cache-dir -q -r "$release/requirements.txt"

(
    cd "$release"
    exec "${as_app[@]}" .venv/bin/python -m server.app --host 127.0.0.1 --port "$stage_port"
) &
candidate=$!
healthy "$stage_port" "$candidate" || die 'The new release failed its trial start. Nothing was changed'
kill "$candidate" 2>/dev/null || true
wait "$candidate" 2>/dev/null || true
candidate=

# The service may read its own code but not change it.
chown -hR "root:$group" "$release"
chmod -R u=rwX,g=rX,o= "$release"
install -m 0644 "$release/deploy/systemd/$service" "$units/$service"
systemctl daemon-reload
switched=1
point_current_at "$release"
systemctl enable "$service"
systemctl restart "$service"
healthy "$live_port" || die 'The new release failed after the switch'
finished=1
printf 'imas-live: %s is running on 127.0.0.1:%s\n' "$name" "$live_port"
if [[ -n "$previous" ]]; then
    printf 'imas-live: the previous release is kept in %s\n' "$previous"
fi
