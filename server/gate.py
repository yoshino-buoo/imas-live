"""One passcode for the whole site. An administrator sets it and switches it on; until then, and
in every copy of the project that never sets one, the site is open."""

import hashlib
import json
import re
import secrets
from collections.abc import Callable
from pathlib import Path
from unicodedata import normalize

from aiohttp import web

from .admin import AdminAccess, save_private
from .lookups import LookupLimit, client_address


COOKIE = "mygo-gate"
AGE = 180 * 24 * 60 * 60  # Begins again with every visit.
SHORTEST, LONGEST = 8, 64
TRIES_PER_MINUTE = 10
ROOT = Path(__file__).resolve().parents[1]
NO_STORE = {"Cache-Control": "no-store"}
# What needs no passcode. The line to the rooms stays open for those who were in one when it was
# switched on or changed; nobody else gets a page that could connect. deploy/update.sh asks for the
# rooms before a restart, and phones fetch the icons for the home screen without cookies.
OPEN = frozenset({
    "/gate", "/healthz", "/robots.txt", "/realtime", "/rooms",
    "/assets/favicon.ico", "/assets/icon.svg", "/assets/icon-192.png", "/assets/apple-touch-icon.png",
})


def gate_page() -> str:
    """The page that asks for the passcode: the curtain of index.html with a form in it, and no other file.
    Should the curtain ever look different there, the form stands alone."""
    index = (ROOT / "index.html").read_text("utf-8")
    style = re.search(r"<style>\s*/\* The curtain while.*?</style>", index, re.S)
    picture = re.search(r'<div id="loader"[^>]*>(.*?)<div class="ldText">', index, re.S)
    page = (ROOT / "server/gate.html").read_text("utf-8")
    if style and picture:
        page = page.replace("<!-- curtain style -->", style[0]).replace("<!-- curtain picture -->", picture[1])
    return page


def passed_page() -> str:
    """index.html for whoever may come in while there is a passcode: its curtain says so."""
    return (ROOT / "index.html").read_text("utf-8").replace('<div id="loader"', '<div id="loader" data-passed', 1)


def spelled(code) -> str:
    """The same passcode however a keyboard writes it: full or half width, with or without spaces around it."""
    return normalize("NFKC", code).strip() if isinstance(code, str) else ""


class Gate:
    def __init__(self, path: Path | str | None, admin: AdminAccess, is_playing: Callable[[str], bool]):
        self._path = Path(path) if path else None
        self._admin = admin
        self._is_playing = is_playing
        self._tries = LookupLimit(TRIES_PER_MINUTE)
        self._state = {"on": False, "code": "", "pass": ""}
        if self._path and self._path.exists():
            saved = json.loads(self._path.read_text("utf-8"))
            self._state = {"on": saved["on"] is True, "code": str(saved["code"]), "pass": str(saved["pass"])}

    def _digest(self, code: str) -> str:
        return hashlib.sha256((self._state["pass"] + code).encode()).hexdigest()

    def _let_in(self, request, response):
        secure = request.secure or request.headers.get("X-Forwarded-Proto") == "https"
        # Lax: a link in a chat is followed from another site.
        response.set_cookie(COOKIE, self._state["pass"], max_age=AGE, path="/", secure=secure, httponly=True, samesite="Lax")
        return response

    @web.middleware
    async def guard(self, request, handler):
        state, path = self._state, request.path
        if not state["on"] or path in OPEN or path.startswith(("/admin/", "/r/")):
            return await handler(request)
        page = path in ("/", "/index.html")
        known = secrets.compare_digest(request.cookies.get(COOKIE, "").encode(errors="replace"), state["pass"].encode())
        if known or self._admin.is_admin(request):
            if not page:
                return await handler(request)
            return self._let_in(request, web.Response(text=passed_page(), content_type="text/html", headers={"Cache-Control": "no-cache"}))
        if page:
            return web.Response(text=gate_page(), content_type="text/html", headers=NO_STORE)
        # Whoever is in a room goes on as before, with everything others bring along, until the page is opened again.
        if self._is_playing(client_address(request)):
            return await handler(request)
        raise web.HTTPUnauthorized(headers=NO_STORE)

    async def enter(self, request):
        if not self._state["on"]:  # Switched off since the page asked. Nothing is handed out for later.
            return web.Response(status=204, headers=NO_STORE)
        self._tries.check(client_address(request))
        code = (await request.read())[:1000].decode(errors="replace")
        # The administrator's key opens too, for one who forgot the passcode.
        if self._digest(spelled(code)) != self._state["code"] and not self._admin.knows(code.strip()):
            raise web.HTTPUnauthorized(headers=NO_STORE)
        return self._let_in(request, web.Response(status=204, headers=NO_STORE))

    def _shown(self, **more):
        return web.json_response({"on": self._state["on"], "set": bool(self._state["code"]), **more}, headers=NO_STORE)

    async def status(self, request):
        if not self._admin.is_admin(request):
            raise web.HTTPForbidden(headers=NO_STORE)
        return self._shown()

    async def change(self, request):
        self._admin.require_admin(request)
        try:
            wish = await request.json()
            on, code = wish.get("on", self._state["on"]), spelled(wish.get("code"))
        except (ValueError, AttributeError):
            raise web.HTTPBadRequest(headers=NO_STORE) from None
        if not isinstance(on, bool) or code and not SHORTEST <= len(code) <= LONGEST or on and not (code or self._state["code"]):
            raise web.HTTPBadRequest(headers=NO_STORE)
        same = bool(code) and self._digest(code) == self._state["code"]
        before = self._state
        self._state = {**before, "on": on}
        if code and not same:  # A new passcode turns everybody away who came in with the old one.
            self._state["pass"] = secrets.token_urlsafe(24)
            self._state["code"] = self._digest(code)
        try:
            save_private(self._path, self._state)
        except OSError:
            self._state = before
            raise web.HTTPServiceUnavailable(headers=NO_STORE) from None
        # The administrator who changed it need not enter it.
        return self._let_in(request, self._shown(same=same))
