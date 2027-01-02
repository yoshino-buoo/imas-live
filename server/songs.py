"""Songs kept on this machine for 在线资源 on the music page (scripts/import-cgss-songs.py)."""

import json
import logging
from pathlib import Path
import re


LOGGER = logging.getLogger(__name__)
NAME = re.compile(r"[a-z0-9-]{1,32}")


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
