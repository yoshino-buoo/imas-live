"""Public video lookups, and the limit on how often one visitor may ask."""

import logging
import time
from collections import OrderedDict
from ipaddress import ip_address

from aiohttp import web

from .bilibili import (
    resolve_bilibili_live_sound,
    resolve_bilibili_live_title,
    resolve_bilibili_room,
    resolve_bilibili_vod,
    resolve_bilibili_vod_source,
    resolve_bilibili_vod_title,
)
from .cn_live import resolve_huya_title, resolve_qie_room, resolve_qie_title
from .douyu import resolve_douyu_room, resolve_douyu_title


LOGGER = logging.getLogger(__name__)
LOOKUPS_PER_MINUTE = 60
MAX_LOOKUP_CLIENTS = 4096


def own_page(handler):
    """For this site's own pages only. Browsers label requests from elsewhere."""
    async def checked(request):
        if request.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin":
            raise web.HTTPForbidden()
        return await handler(request)
    return checked


LOOKUP_ROUTES = (
    ("/bilibili/live/{id}", resolve_bilibili_room),
    ("/bilibili/vod/{bvid}/{page}", resolve_bilibili_vod),
    ("/bilibili/vod/{bvid}/{page}/solo", own_page(resolve_bilibili_vod_source)),
    ("/bilibili/live/{id}/sound", own_page(resolve_bilibili_live_sound)),
    ("/bilibili/title/vod/{bvid}", resolve_bilibili_vod_title),
    ("/bilibili/title/live/{id}", resolve_bilibili_live_title),
    ("/douyu/live/{alias}", resolve_douyu_room),
    ("/douyu/title/live/{id}", resolve_douyu_title),
    ("/qie/live/{alias}", resolve_qie_room),
    ("/qie/title/live/{id}", resolve_qie_title),
    ("/huya/title/live/{id}", resolve_huya_title),
)


class LookupLimit:
    """Lookups make this server call Bilibili or Douyu. Keep one visitor from
    using them up, or getting the server blocked there."""

    def __init__(self, per_minute=LOOKUPS_PER_MINUTE):
        self._per_minute = per_minute
        self._clients = OrderedDict()

    def check(self, client):
        now = time.monotonic()
        left, seen = self._clients.pop(client, (self._per_minute, now))
        left = min(self._per_minute, left + (now - seen) * self._per_minute / 60)
        self._clients[client] = (max(0, left - 1), now)
        if len(self._clients) > MAX_LOOKUP_CLIENTS:
            self._clients.popitem(last=False)
        if left < 1:
            raise web.HTTPTooManyRequests(headers={"Cache-Control": "no-store", "Retry-After": "2"})


def client_address(request):
    # Only a proxy on this machine is believed about who is asking.
    remote = request.remote or ""
    try:
        local = ip_address(remote).is_loopback
    except ValueError:
        local = False
    if local:
        return request.headers.get("X-Forwarded-For", "").rpartition(",")[2].strip()[:64] or remote
    return remote


def lookup_middleware():
    limit = LookupLimit()

    @web.middleware
    async def middleware(request, handler):
        if request.path.startswith(("/bilibili/", "/douyu/", "/qie/", "/huya/")):
            client = client_address(request)
            try:
                limit.check(client)
            except web.HTTPTooManyRequests:
                LOGGER.warning("lookup rate_limited path=%s client=%s", request.path, client)
                raise
            started = time.monotonic()
            try:
                response = await handler(request)
            except web.HTTPException as exc:
                ms = (time.monotonic() - started) * 1000
                if exc.status >= 500 or ms >= 1500:
                    LOGGER.warning("lookup error path=%s status=%d ms=%.0f", request.path, exc.status, ms)
                elif exc.status >= 400 and exc.status != 403:
                    LOGGER.info("lookup miss path=%s status=%d ms=%.0f", request.path, exc.status, ms)
                raise
            ms = (time.monotonic() - started) * 1000
            if ms >= 1500:
                LOGGER.warning("lookup slow path=%s status=%d ms=%.0f", request.path, response.status, ms)
            return response
        return await handler(request)

    return middleware
