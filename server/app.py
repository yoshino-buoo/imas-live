import argparse
import asyncio
import logging
import os
import ssl
import sqlite3
from collections.abc import Mapping
from dataclasses import dataclass, field
from ipaddress import ip_address
from pathlib import Path

from aiohttp import web

from .admin import AdminAccess, FixedRooms
from .bilibili import bilibili_session, resolve_bilibili_vod_source
from .chat_store import ChatStore
from .dashboard import create_dashboard_app
from .dashboard_tls import load_dashboard_tls
from .deployment import DeploymentStatus
from .douyu import ALIAS_SLOTS
from .gate import Gate
from .lookups import LOOKUP_ROUTES, lookup_middleware
from .mayoiuta import register_concerts
from .realtime import DEFAULT_MAX_ROOM_PLAYERS, ROOM_CODE, RoomRelay
from .shows import register_shows
from .songs import register_library


SITE_ROOT = Path(__file__).resolve().parents[1]
ADMIN_AGE = 30 * 24 * 60 * 60  # Of a sign-in on the page. The dashboard keeps its eight hours.
# In a working copy files change without a new version in their address.
WORKING_COPY = (SITE_ROOT / ".git").exists() and os.environ.get("MYGO_IMMUTABLE_ASSETS") != "1"


@dataclass(frozen=True, slots=True)
class DashboardListener:
    public_ip: str
    bind: str
    port: int
    password: str = field(repr=False)
    tls: ssl.SSLContext | None

    @classmethod
    def from_env(cls, env: Mapping[str, str], game_port: int) -> "DashboardListener | None":
        public_ip = env.get("MYGO_DASHBOARD_IP")
        password = env.get("MYGO_DASHBOARD_PASSWORD")
        if not public_ip and not password:
            return None
        if not public_ip or not password:
            raise ValueError("Set both MYGO_DASHBOARD_IP and MYGO_DASHBOARD_PASSWORD")

        address = ip_address(public_ip)
        if address.is_unspecified or address.is_multicast or "%" in public_ip:
            raise ValueError("MYGO_DASHBOARD_IP must be a usable IPv4 or IPv6 address")
        default_bind = str(address) if address.is_loopback else ("0.0.0.0" if address.version == 4 else "::")
        bind = ip_address(env.get("MYGO_DASHBOARD_BIND", default_bind))
        if bind.version != address.version or bind.is_multicast:
            raise ValueError("MYGO_DASHBOARD_BIND must use the same address family as MYGO_DASHBOARD_IP")
        port = int(env.get("MYGO_DASHBOARD_PORT", "8444"))
        if not 1 <= port <= 65535 or port == game_port:
            raise ValueError("Set MYGO_DASHBOARD_PORT to a separate valid TCP port")

        cert = env.get("MYGO_DASHBOARD_TLS_CERT")
        key = env.get("MYGO_DASHBOARD_TLS_KEY")
        if cert and key:
            tls = load_dashboard_tls(cert, key)
        elif not cert and not key and str(address) in {"127.0.0.1", "::1"} and bind.is_loopback:
            tls = None
        else:
            raise ValueError("Configure MYGO_DASHBOARD_TLS_CERT and MYGO_DASHBOARD_TLS_KEY for HTTPS")
        return cls(str(address), str(bind), port, password, tls)


async def index(request):
    return web.FileResponse(SITE_ROOT / "index.html", headers={"Cache-Control": "no-cache"})


async def health(request):
    return web.Response(text="ok\n", headers={"Cache-Control": "no-store"})


async def room_link(request):
    code = request.match_info["code"].lower()
    if ROOM_CODE.fullmatch(code) is None:
        raise web.HTTPNotFound()
    raise web.HTTPFound(location=f"/?room={code}")


async def robots(request):
    return web.Response(text="User-agent: *\nDisallow: /admin/\nDisallow: /bilibili/\nDisallow: /douyu/\n"
                             "Disallow: /qie/\nDisallow: /huya/\nDisallow: /realtime\nDisallow: /rooms\nDisallow: /r/\n")


async def response_headers(request, response):
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    # Other sites may not frame the page and borrow its microphone or admin session.
    response.headers.setdefault("Content-Security-Policy", "frame-ancestors 'self'")
    if request.path.startswith("/assets/") and response.status in (200, 206, 304):
        if request.path.startswith("/assets/local-models/") and request.path != "/assets/local-models/index.json":
            response.headers.setdefault(
                "Cache-Control",
                "public, max-age=86400, stale-while-revalidate=604800" if not WORKING_COPY else "no-cache",
            )
        else:
            # The page names a file's version in its address, so that copy never changes.
            response.headers.setdefault("Cache-Control", (
                "public, max-age=31536000, immutable" if request.query.get("v") and not WORKING_COPY else "no-cache"
            ))


def create_app(
    max_room_players: int = DEFAULT_MAX_ROOM_PLAYERS,
    *,
    admin_key: str | None = None,
    shared_admin_key: str | None = None,
    fixed_rooms_path: Path | str | None = None,
    chat_db_path: Path | str | None = None,
    dashboard: DashboardListener | None = None,
    deployment_request_file: Path | str | None = None,
    deployment_repository: str | None = None,
    mayoiuta_dir: Path | str | None = None,
    tanebi_dir: Path | str | None = None,
):
    app = web.Application(middlewares=[lookup_middleware()])
    music = SITE_ROOT / "music"
    song_files = frozenset(
        path.name for path in music.glob("*") if path.suffix.lower() == ".mp3" and path.is_file() and not path.is_symlink()
    )
    if mayoiuta_dir:
        song_files |= register_concerts(
            app, music / "playlist.js", Path(mayoiuta_dir), Path(tanebi_dir) if tanebi_dir else None,
        )
    else:
        song_files |= register_shows(app, music / "playlist.js", SITE_ROOT / "assets/local-shows")
    song_files |= register_library(app, SITE_ROOT / "assets/local-songs")
    fixed_rooms = FixedRooms(fixed_rooms_path)
    admin = AdminAccess(
        admin_key if fixed_rooms.enabled else None, shared_key=shared_admin_key, age=ADMIN_AGE,
        sessions_path=Path(fixed_rooms_path).with_name("admin-sessions.json") if fixed_rooms_path else None,
    )
    if chat_db_path is None and fixed_rooms_path:
        chat_db_path = Path(fixed_rooms_path).with_name("room-chat.sqlite3")
    chat_store = ChatStore(chat_db_path, fixed_rooms.rooms.keys())
    relay = RoomRelay(
        max_room_players, song_files=song_files, fixed_rooms=fixed_rooms.rooms,
        admin=admin, chat_store=chat_store,
    )
    gate = Gate(Path(fixed_rooms_path).with_name("gate.json") if admin.enabled else None, admin, relay.is_playing)
    app.middlewares.append(gate.guard)

    async def chat_database(_app):
        try:
            yield
        finally:
            await chat_store.close()

    def local_list(path: str) -> None:
        """List what was imported on this machine. Having none is not an error."""
        async def listed(request):
            index = SITE_ROOT / path.lstrip("/")
            headers = {"Cache-Control": "no-cache"}
            return web.FileResponse(index, headers=headers) if index.is_file() else web.json_response([], headers=headers)

        app.router.add_get(path, listed)

    async def room_directory(request):
        return web.json_response({"rooms": relay.active_rooms()}, headers={"Cache-Control": "no-store"})

    async def admin_login(request):
        previous = admin.session(request)
        response = await admin.login(request)
        if previous is not None:
            await relay.revoke_admin(previous)
        return response

    async def admin_logout(request):
        session = admin.session(request)
        response = await admin.logout(request)
        if session is not None:
            await relay.revoke_admin(session)
        return response

    async def open_fixed_room(request):
        admin.require_admin(request)
        headers = {"Cache-Control": "no-store"}
        if request.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType(headers=headers)
        try:
            data = await request.json()
        except (ValueError, RecursionError):
            raise web.HTTPBadRequest(headers=headers) from None
        admin.require_admin(request)
        code = data.get("code") if isinstance(data, dict) else None
        if not isinstance(code, str) or not ROOM_CODE.fullmatch(code):
            raise web.HTTPBadRequest(headers=headers)
        if relay.room_exists(code):
            raise web.HTTPConflict(headers=headers)
        try:
            fixed_rooms.add(code, data.get("name", ""))
        except ValueError:
            raise web.HTTPBadRequest(headers=headers) from None
        except OSError:
            raise web.HTTPServiceUnavailable(headers=headers) from None
        name = fixed_rooms.rooms[code]
        relay.open_fixed_room(code, name)
        return web.json_response({"code": code, "name": name}, status=201, headers=headers)

    async def close_room(code: str) -> None:
        headers = {"Cache-Control": "no-store"}
        if not ROOM_CODE.fullmatch(code):
            raise web.HTTPNotFound(headers=headers)
        if code in fixed_rooms.rooms:
            try:
                fixed_rooms.remove(code)
            except OSError:
                raise web.HTTPServiceUnavailable(headers=headers) from None
        try:
            closed = await relay.close_room(code)
        except sqlite3.Error:
            raise web.HTTPServiceUnavailable(headers=headers) from None
        if not closed:
            raise web.HTTPNotFound(headers=headers)

    async def admin_close_room(request):
        admin.require_admin(request)
        await close_room(request.match_info["code"])
        return web.Response(status=204, headers={"Cache-Control": "no-store"})

    async def room_video(request):
        code = request.match_info["code"].lower()
        if not ROOM_CODE.fullmatch(code):
            raise web.HTTPNotFound()
        state = relay.room_video_state(code)
        if state is None:
            raise web.HTTPNotFound()
        return web.json_response(state, headers={"Cache-Control": "no-store"})

    async def room_video_source(request):
        code = request.query.get("room", "").lower()
        if not ROOM_CODE.fullmatch(code):
            raise web.HTTPNotFound()

        def selected_source_matches():
            state = relay.room_video_state(code)
            video = state["video"] if state else None
            return (
                video is not None and video["type"] == "vod"
                and video.get("bv") == request.match_info["bvid"]
                and str(video.get("p")) == request.match_info["page"]
            )

        if not selected_source_matches():
            raise web.HTTPNotFound()
        response = await resolve_bilibili_vod_source(request)
        if not selected_source_matches():
            raise web.HTTPNotFound()
        return response

    app.cleanup_ctx.append(chat_database)
    app.cleanup_ctx.append(bilibili_session)
    app.on_response_prepare.append(response_headers)
    app.on_shutdown.append(relay.shutdown)
    app.router.add_get("/", index)
    app.router.add_get("/index.html", index)
    app.router.add_get("/healthz", health)
    app.router.add_get("/robots.txt", robots)
    app.router.add_get("/rooms", room_directory)
    app.router.add_get("/rooms/{code}/video", room_video, allow_head=False)
    app.router.add_post("/gate", gate.enter)
    app.router.add_get("/admin/gate", gate.status, allow_head=False)
    app.router.add_post("/admin/gate", gate.change)
    app.router.add_get("/admin/session", admin.status, allow_head=False)
    app.router.add_post("/admin/session", admin_login)
    app.router.add_delete("/admin/session", admin_logout)
    app.router.add_post("/admin/rooms", open_fixed_room)
    app.router.add_delete("/admin/rooms/{code}", admin_close_room)
    app.router.add_get("/r/{code}", room_link)
    app.router.add_get("/realtime", relay.handle, allow_head=False)
    app.router.add_get("/bilibili/vod/{bvid}/{page}/source", room_video_source, allow_head=False)
    app[ALIAS_SLOTS] = asyncio.Semaphore(2)
    for path, handler in LOOKUP_ROUTES:
        app.router.add_get(path, handler, allow_head=False)
    local_list("/assets/local-models/index.json")
    local_list("/assets/local-songs/index.json")
    app.router.add_static("/assets/", SITE_ROOT / "assets")
    app.router.add_static("/music/", music)
    if dashboard is not None:
        panel = create_dashboard_app(
            relay, dashboard.password, dashboard.public_ip, close_room=close_room,
            allow_loopback_http=dashboard.tls is None,
            shared_admin_key=shared_admin_key,
            deployment=DeploymentStatus(deployment_request_file, repository=deployment_repository),
        )

        async def serve_dashboard(_app):
            runner = web.AppRunner(panel, access_log=None)
            await runner.setup()
            try:
                site = web.TCPSite(runner, dashboard.bind, dashboard.port, ssl_context=dashboard.tls)
                await site.start()
                yield
            finally:
                await runner.cleanup()

        app.cleanup_ctx.append(serve_dashboard)
    return app


def main():
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    parser = argparse.ArgumentParser(description="Serve LiveM@s and its rooms")
    parser.add_argument("--host", default=os.environ.get("MYGO_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=os.environ.get("MYGO_PORT", "8080"))
    parser.add_argument(
        "--max-room-players",
        type=int,
        default=os.environ.get("MYGO_MAX_ROOM_PLAYERS", DEFAULT_MAX_ROOM_PLAYERS),
    )
    args = parser.parse_args()
    try:
        app = create_app(
            args.max_room_players,
            admin_key=os.environ.get("MYGO_ADMIN_KEY"),
            shared_admin_key=os.environ.get("MYGO_SHARED_ADMIN_KEY"),
            fixed_rooms_path=os.environ.get("MYGO_FIXED_ROOMS_FILE"),
            chat_db_path=os.environ.get("MYGO_CHAT_DB"),
            dashboard=DashboardListener.from_env(os.environ, args.port),
            deployment_request_file=os.environ.get("MYGO_LIVE_DEPLOY_REQUEST_FILE"),
            deployment_repository=os.environ.get("MYGO_LIVE_REPOSITORY"),
            mayoiuta_dir=os.environ.get("MYGO_MAYOIUTA_DIR"),
            tanebi_dir=os.environ.get("MYGO_TANEBI_DIR"),
        )
    except (OSError, ValueError, sqlite3.Error) as error:
        parser.error(str(error))
    web.run_app(app, host=args.host, port=args.port, access_log=None)


if __name__ == "__main__":
    main()
