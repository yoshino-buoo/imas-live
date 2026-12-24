"""Public video lookups, and the limit on how often one visitor may ask."""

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
from .douyu import resolve_douyu_room, resolve_douyu_title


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
)


class LookupLimit:
    """Lookups make this server call Bilibili or Douyu. Keep one visitor from
    using them up, or getting the server blocked there."""

    def __init__(self):
        self._clients = OrderedDict()

    def check(self, client):
        now = time.monotonic()
        left, seen = self._clients.pop(client, (LOOKUPS_PER_MINUTE, now))
        left = min(LOOKUPS_PER_MINUTE, left + (now - seen) * LOOKUPS_PER_MINUTE / 60)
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
        if request.path.startswith(("/bilibili/", "/douyu/")):
            limit.check(client_address(request))
        return await handler(request)

    return middleware
