#!/bin/bash
# Installs or updates the server on a Mac with Apple silicon.
#   sudo bash install.sh imas-live-<version>-macos-arm64.tar.gz
#   sudo bash install.sh --uninstall      (keeps rooms and chat)
# It listens on this Mac only; see the README for the public address. The new
# release is tried on a spare port first, and a failed update is undone.
set -Eeuo pipefail

root=${IMAS_LIVE_ROOT:-/usr/local/imas-live}
daemons=${IMAS_LIVE_DAEMON_DIR:-/Library/LaunchDaemons}
live_port=18743
stage_port=18744
wait_seconds=${IMAS_LIVE_HEALTH_TIMEOUT:-40}
account=_www
label=com.imas-live.server
plist="$daemons/$label.plist"
current="$root/current"

die() {
    printf 'imas-live: %s\n' "$*" >&2
    exit 1
}

(( $# == 1 )) || die 'Usage: sudo bash install.sh imas-live-<version>-macos-arm64.tar.gz'
[[ "$(id -u)" == 0 ]] || die 'Run with sudo'

stop_service() {
    launchctl bootout "system/$label" 2>/dev/null || return 0
    local tries
    for tries in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
        launchctl print "system/$label" >/dev/null 2>&1 || return 0
        sleep 1
    done
}

if [[ "$1" == --uninstall ]]; then
    stop_service
    rm -f -- "$plist"
    rm -rf -- "$current" "$root/releases"
    printf 'imas-live: removed. Rooms and chat are still in %s/data\n' "$root"
    exit 0
fi

archive=$1
[[ -f "$archive" ]] || die "No such archive: $archive"
name=$(basename "$archive" .tar.gz)
[[ "$name" =~ ^imas-live-[0-9A-Za-z][0-9A-Za-z.-]*-macos-arm64$ ]] || die 'This is not a macOS release archive'
[[ "$(uname -s)/$(uname -m)" == Darwin/arm64 ]] || die 'This archive needs a Mac with Apple silicon'
if [[ -f "$archive.sha256" ]]; then
    [[ "$(shasum -a 256 "$archive" | cut -d' ' -f1)" == "$(cut -d' ' -f1 "$archive.sha256")" ]] ||
        die 'The archive does not match its checksum'
else
    printf 'imas-live: no %s.sha256 beside the archive, skipping the checksum\n' "${archive##*/}" >&2
fi

release="$root/releases/$name"
previous=
if [[ -L "$current" ]]; then
    previous=$(readlink "$current")
elif [[ -e "$current" ]]; then
    die "$current is not a symbolic link"
fi
[[ "$previous" != "$release" ]] || die "$name is already installed"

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

start_release() {
    rm -f -- "$current"
    ln -s "$1" "$current"
    install -m 0644 "$1/deploy/macos/$label.plist" "$plist"
    stop_service
    launchctl bootstrap system "$plist"
}

stop_candidate() {
    [[ -n "$candidate" ]] || return 0
    kill "$candidate" 2>/dev/null || true
    wait "$candidate" 2>/dev/null || true
    candidate=
}

cleanup() {
    local status=$?
    trap - EXIT
    set +e
    stop_candidate
    if (( ! finished )); then
        if (( switched )); then
            if [[ -n "$previous" ]]; then
                printf 'imas-live: restoring %s\n' "${previous##*/}" >&2
                start_release "$previous" && healthy "$live_port" ||
                    printf 'imas-live: the previous release did not come back, see %s/data/server.log\n' "$root" >&2
            else
                stop_service
                rm -f -- "$plist" "$current"
            fi
        fi
        rm -rf -- "$release"
    fi
    exit "$status"
}
trap cleanup EXIT

mkdir -p "$root/releases" "$root/data"
rm -rf -- "$release"
mkdir "$release"
tar -xzf "$archive" --strip-components 1 --no-same-owner -C "$release"
[[ -f "$release/server/app.py" && -x "$release/python/bin/python3.12" ]] || die 'The archive holds no server'
# The service may read its own code but not change it. Only data is its own.
chown -hR root:wheel "$release"
chmod -R u=rwX,go=rX "$release"
chown -R "$account:$account" "$root/data"
chmod 0700 "$root/data"
if [[ -f "$root/settings.env" ]]; then
    chown "root:$account" "$root/settings.env"
    chmod 0640 "$root/settings.env"
fi

(
    cd "$release"
    exec sudo -u "$account" env -i PATH=/usr/bin:/bin PYTHONPATH="$release/packages" PYTHONDONTWRITEBYTECODE=1 \
        "$release/python/bin/python3.12" -m server.app --host 127.0.0.1 --port "$stage_port"
) &
candidate=$!
healthy "$stage_port" "$candidate" || die 'The new release failed its trial start. Nothing was changed'
stop_candidate

switched=1
start_release "$release"
healthy "$live_port" || die 'The new release failed after the switch'
finished=1
printf 'imas-live: %s is running at http://127.0.0.1:%s and starts with this Mac\n' "$name" "$live_port"
if [[ -n "$previous" ]]; then
    printf 'imas-live: the previous release is kept in %s\n' "$previous"
fi
