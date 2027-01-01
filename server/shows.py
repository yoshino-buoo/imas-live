"""List the stage shows exported on this machine by scripts/export-mltd-show.py."""

from hashlib import sha256
import json
import logging
from pathlib import Path
import re

from aiohttp import web


LOGGER = logging.getLogger(__name__)
NAME = re.compile(r"[a-z0-9-]{1,32}")


def _track(folder: Path) -> dict:
    text = (folder / "show.json").read_bytes()
    show = json.loads(text)
    file, title, bpm = show["file"], show["title"], show["bpm"]
    if show["id"] != folder.name or file != f"{folder.name}.mp3" or not isinstance(title, str) or not isinstance(bpm, (int, float)):
        raise ValueError("unexpected contents")
    if not (folder / file).is_file():
        raise ValueError(f"no {file}")
    track = {"file": file, "title": title, "bpm": bpm, "show": folder.name, "version": sha256(text).hexdigest()[:12]}
    if (cover := folder / "cover.webp").is_file():
        track["cover"] = sha256(cover.read_bytes()).hexdigest()[:12]
    # Songs that change their tempo on the way: [from second, beats a minute].
    return {**track, "tempi": [[float(start), float(pace)] for start, pace in show["tempi"]]} if show.get("tempi") else track


def register_shows(app: web.Application, playlist: Path, shows: Path) -> frozenset[str]:
    """Add their songs to the page's list, and to what a room may play."""
    tracks = []
    for folder in sorted(shows.glob("*")):
        if not NAME.fullmatch(folder.name) or not (folder / "show.json").is_file():
            continue
        try:
            tracks.append(_track(folder))
        except (OSError, ValueError, KeyError, TypeError) as error:
            LOGGER.warning("Skipping the show in %s: %s", folder.name, error)
    if not tracks:
        return frozenset()

    def song(path):
        async def download(request):
            return web.FileResponse(path, headers={"Cache-Control": "no-cache"})
        return download

    for track in tracks:
        app.router.add_get("/music/" + track["file"], song(shows / track["show"] / track["file"]))

    async def list_tracks(request):
        source = playlist.read_text(encoding="utf-8")
        return web.Response(text=f"{source}\nwindow.BGM_LIST = {json.dumps(tracks, ensure_ascii=False)}.concat(window.BGM_LIST);\n",
                            content_type="text/javascript", headers={"Cache-Control": "no-store"})

    app.router.add_get("/music/playlist.js", list_tracks)
    return frozenset(track["file"] for track in tracks)
