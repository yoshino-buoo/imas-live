"""Songs kept on this machine for 在线资源 on the music page (scripts/import-cgss-songs.py)."""

import asyncio
import contextlib
import json
import logging
from pathlib import Path
import re

from aiohttp import web


LOGGER = logging.getLogger(__name__)
NAME = re.compile(r"[a-z0-9-]{1,32}")
# Players ask for the range of all that is left of a song. They get some seconds of it at once and
# the rest faster than they play it, so that little was sent in vain when somebody goes on to
# another. Scripts ask for the file itself or for smaller parts, and get them at once.
PART = 1 << 20
AT_ONCE = 384 * 1024  # 16 s at 192 kbit/s.
PIECE, PAUSE = 32 * 1024, .5  # Not quite three times as fast as it plays.


def library_files(folder: Path) -> frozenset[str]:
    """What a room may play of them. Pages read the list and the files by themselves."""
    try:
        songs = json.loads((folder / "index.json").read_text(encoding="utf-8"))
        return frozenset(f"{song['id']}.mp3" for song in songs if NAME.fullmatch(song["id"]) and (folder / f"{song['id']}.mp3").is_file())
    except FileNotFoundError:
        return frozenset()
    except (OSError, ValueError, KeyError, TypeError) as error:
        LOGGER.warning("Skipping the songs in %s: %s", folder.name, error)
        return frozenset()


def register_library(app: web.Application, folder: Path) -> frozenset[str]:
    """Send the songs of the library at the pace they are played."""
    files = library_files(folder)

    async def song(request):
        name = request.match_info["name"]
        if name not in files:
            raise web.HTTPNotFound()
        path = folder / name
        size = path.stat().st_size
        try:
            start, stop, _ = request.http_range.indices(size)
        except ValueError:
            start = stop = 0
        if request.method != "GET" or "Range" not in request.headers or stop - start <= PART or any(
                header in request.headers for header in ("If-Range", "If-None-Match", "If-Modified-Since", "If-Match", "If-Unmodified-Since")):
            return web.FileResponse(path)
        response = web.StreamResponse(status=206, headers={"Accept-Ranges": "bytes", "Content-Range": f"bytes {start}-{stop - 1}/{size}"})
        response.content_type = "audio/mpeg"
        response.content_length = stop - start
        response.last_modified = path.stat().st_mtime
        read = asyncio.get_running_loop().run_in_executor
        with path.open("rb") as file, contextlib.suppress(ConnectionResetError):  # They went on to another song.
            await response.prepare(request)
            file.seek(start)
            await response.write(await read(None, file.read, AT_ONCE))
            left = stop - start - AT_ONCE
            while left > 0:
                await asyncio.sleep(PAUSE)
                piece = await read(None, file.read, min(PIECE, left))
                await response.write(piece)
                left -= len(piece)
            await response.write_eof()
        return response

    if files:
        app.router.add_get(f"/assets/{folder.name}/{{name:[a-z0-9-]+\\.mp3}}", song)
    return files
