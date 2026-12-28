"""Resolve public Qie Sports (企鹅体育) and Huya (虎牙) live room metadata."""

import asyncio
import json
import re
from html import unescape

from aiohttp import ClientError, web
from yarl import URL

from .bilibili import BILIBILI_SESSION, REDIRECT_STATUSES
from .douyu import ALIAS_SLOTS, LOOKUP_TIMEOUT, TITLE_PREFIX_LIMIT, TITLE_TAG
from .media import HUYA_ROOM_ID, LIVE_ROOM_ID


QIE_ORIGIN = URL("https://www.qie.tv")
HUYA_ORIGIN = URL("https://www.huya.com")
QIE_ALIAS = re.compile(r"[A-Za-z][A-Za-z0-9_-]{0,39}")
API_BODY_LIMIT = 128 * 1024
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36"


async def _read_json_limited(response: web.StreamResponse) -> dict | None:
    buf = bytearray()
    async for chunk in response.content.iter_chunked(8192):
        buf.extend(chunk[:API_BODY_LIMIT - len(buf)])
        if len(buf) >= API_BODY_LIMIT:
            break
    try:
        data = json.loads(buf.decode("utf-8", errors="replace"))
    except (ValueError, RecursionError):
        return None
    return data if isinstance(data, dict) else None


def _extract_qie_redirect_room_id(location: str) -> str | None:
    if not location:
        return None
    path = URL(location).path.strip("/")
    if path.startswith("room/"):
        path = path[5:]
    return path if LIVE_ROOM_ID.fullmatch(path) else None


async def _fetch_qie_room_data(session, key: str) -> dict | None:
    url = QIE_ORIGIN / "api/v1/room" / key
    async with session.get(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}, allow_redirects=False) as response:
        if response.status == 404:
            raise web.HTTPNotFound()
        if response.status != 200:
            raise web.HTTPBadGateway()
        payload = await _read_json_limited(response)
    if not payload or payload.get("error") != 0:
        return None
    data = payload.get("data")
    return data if isinstance(data, dict) else None


async def resolve_qie_room(request: web.Request) -> web.Response:
    alias = request.match_info["alias"]
    if not QIE_ALIAS.fullmatch(alias):
        raise web.HTTPNotFound()

    slots = request.app[ALIAS_SLOTS]
    if slots.locked():
        raise web.HTTPServiceUnavailable()

    try:
        async with slots, asyncio.timeout(LOOKUP_TIMEOUT):
            session = request.app[BILIBILI_SESSION]
            async with session.head(QIE_ORIGIN / alias, headers={"User-Agent": USER_AGENT}, allow_redirects=False) as response:
                if response.status >= 500 or response.status in (401, 403, 429):
                    raise web.HTTPBadGateway()
                location = response.headers.get("Location", "") if response.status in REDIRECT_STATUSES else ""
                room_id = _extract_qie_redirect_room_id(location)
            if room_id is None:
                data = await _fetch_qie_room_data(session, alias)
                raw_id = str(data.get("room_id", "")) if data else ""
                if LIVE_ROOM_ID.fullmatch(raw_id):
                    room_id = raw_id
    except (ClientError, TimeoutError):
        raise web.HTTPBadGateway() from None

    if room_id is None:
        raise web.HTTPNotFound()
    return web.json_response({"room_id": room_id}, headers={"Cache-Control": "public, max-age=60"})


async def resolve_qie_title(request: web.Request) -> web.Response:
    room_id = request.match_info["id"]
    if not LIVE_ROOM_ID.fullmatch(room_id):
        raise web.HTTPNotFound()
    slots = request.app[ALIAS_SLOTS]
    if slots.locked():
        raise web.HTTPServiceUnavailable()

    try:
        async with slots, asyncio.timeout(LOOKUP_TIMEOUT):
            session = request.app[BILIBILI_SESSION]
            data = await _fetch_qie_room_data(session, room_id)
    except (ClientError, TimeoutError):
        raise web.HTTPBadGateway() from None

    raw_name = data.get("room_name") if data else None
    title = " ".join(unescape(raw_name).split())[:120] if isinstance(raw_name, str) else ""
    if not title:
        raise web.HTTPNotFound()
    return web.json_response({"title": title}, headers={"Cache-Control": "max-age=60"})


async def resolve_huya_title(request: web.Request) -> web.Response:
    room_id = request.match_info["id"]
    if not HUYA_ROOM_ID.fullmatch(room_id):
        raise web.HTTPNotFound()
    slots = request.app[ALIAS_SLOTS]
    if slots.locked():
        raise web.HTTPServiceUnavailable()

    try:
        async with slots, asyncio.timeout(LOOKUP_TIMEOUT):
            session = request.app[BILIBILI_SESSION]
            async with session.get(HUYA_ORIGIN / room_id, headers={"User-Agent": USER_AGENT}, allow_redirects=False) as response:
                if response.status == 404:
                    raise web.HTTPNotFound()
                if response.status != 200:
                    raise web.HTTPBadGateway()
                prefix = bytearray()
                async for chunk in response.content.iter_chunked(4096):
                    prefix.extend(chunk[:TITLE_PREFIX_LIMIT - len(prefix)])
                    match = TITLE_TAG.search(prefix.decode("utf-8", errors="replace"))
                    if match:
                        title = " ".join(unescape(match[1]).split())[:120]
                        if title:
                            return web.json_response({"title": title}, headers={"Cache-Control": "max-age=60"})
                        break
                    if len(prefix) >= TITLE_PREFIX_LIMIT:
                        break
    except (ClientError, TimeoutError):
        raise web.HTTPBadGateway() from None
    raise web.HTTPNotFound()
