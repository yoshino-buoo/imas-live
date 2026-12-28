import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from server.app import create_app
from server.chat_store import ChatStore
from server.media import RoomMedia


class CnLiveLookupTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.head_hits = []
        self.api_hits = []
        self.huya_hits = []

        async def qie_head(request):
            alias = request.match_info["alias"]
            self.head_hits.append(alias)
            if alias == "redirectalias":
                raise web.HTTPFound(location="/10000419")
            return web.Response(status=200)

        async def qie_api(request):
            key = request.match_info["key"]
            self.api_hits.append(key)
            if key == "apialias":
                return web.json_response({"error": 0, "data": {"room_id": "10000888", "room_name": "企鹅测试直播间"}})
            if key == "10000419":
                return web.json_response({"error": 0, "data": {"room_id": "10000419", "room_name": "  【重播】AEW &amp; 搏击  "}})
            return web.json_response({"error": 1, "data": None})

        async def huya_page(request):
            rid = request.match_info["id"]
            self.huya_hits.append(rid)
            if rid == "lpl":
                return web.Response(text="<html><head><title>LPL 官方直播间 - 虎牙直播</title></head></html>", content_type="text/html")
            if rid == "missing":
                return web.Response(status=404)
            return web.Response(text="<html><head><title>  虎牙房间 &amp; 测试 </title></head></html>", content_type="text/html")

        upstream = web.Application()
        upstream.router.add_head("/{alias}", qie_head)
        upstream.router.add_get("/api/v1/room/{key}", qie_api)
        upstream.router.add_get("/{id}", huya_page)
        self.upstream = TestServer(upstream)
        await self.upstream.start_server()
        self.addAsyncCleanup(self.upstream.close)
        origin = self.upstream.make_url("/").origin()
        self.enterContext(patch.multiple("server.cn_live", QIE_ORIGIN=origin, HUYA_ORIGIN=origin))

        self.client = TestClient(TestServer(create_app()))
        self.addAsyncCleanup(self.client.close)
        await self.client.start_server()

    async def test_qie_room_redirect_api_fallback_and_validation(self):
        async with self.client.get("/qie/live/redirectalias") as r:
            self.assertEqual(r.status, 200)
            self.assertEqual(await r.json(), {"room_id": "10000419"})
        self.assertEqual(self.api_hits, [])

        async with self.client.get("/qie/live/apialias") as r:
            self.assertEqual(r.status, 200)
            self.assertEqual(await r.json(), {"room_id": "10000888"})

        async with self.client.get("/qie/live/notfound") as r:
            self.assertEqual(r.status, 404)

        async with self.client.get("/qie/live/123bad") as r:
            self.assertEqual(r.status, 404)

    async def test_qie_and_huya_titles(self):
        async with self.client.get("/qie/title/live/10000419") as r:
            self.assertEqual(r.status, 200)
            self.assertEqual(await r.json(), {"title": "【重播】AEW & 搏击"})

        async with self.client.get("/qie/title/live/abc") as r:
            self.assertEqual(r.status, 404)

        async with self.client.get("/huya/title/live/lpl") as r:
            self.assertEqual(r.status, 200)
            self.assertEqual(await r.json(), {"title": "LPL 官方直播间 - 虎牙直播"})

        async with self.client.get("/huya/title/live/missing") as r:
            self.assertEqual(r.status, 404)

    async def test_media_validation_for_qie_and_huya(self):
        self.assertEqual(
            RoomMedia.prepare("video", {"type": "live", "provider": "qie", "room_id": "10000419"}, frozenset())["provider"],
            "qie",
        )
        self.assertEqual(
            RoomMedia.prepare("video", {"type": "live", "provider": "huya", "room_id": "lpl"}, frozenset())["provider"],
            "huya",
        )
        with self.assertRaises(ValueError):
            RoomMedia.prepare("video", {"type": "live", "provider": "qie", "room_id": "abc"}, frozenset())
        with self.assertRaises(ValueError):
            RoomMedia.prepare("video", {"type": "live", "provider": "huya", "room_id": "bad!id"}, frozenset())


class CnLiveRoomAndStoreTests(unittest.IsolatedAsyncioTestCase):
    async def test_chat_store_migrates_legacy_schema_and_stores_qie_huya(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "room-chat.sqlite3"
            conn = sqlite3.connect(db_path)
            conn.executescript("""
                CREATE TABLE chat_rooms (
                    room_key TEXT PRIMARY KEY NOT NULL,
                    code TEXT NOT NULL,
                    fixed INTEGER NOT NULL CHECK (fixed IN (0, 1)),
                    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))
                );
                CREATE TABLE fixed_room_live_events (
                    id INTEGER PRIMARY KEY,
                    room_key TEXT NOT NULL REFERENCES chat_rooms (room_key),
                    action TEXT NOT NULL CHECK (action IN ('set', 'stop', 'replace', 'close')),
                    provider TEXT NOT NULL CHECK (provider IN ('bilibili', 'douyu', 'youtube')),
                    source_room_id TEXT NOT NULL,
                    source_url TEXT NOT NULL,
                    actor TEXT,
                    at INTEGER NOT NULL
                );
                INSERT INTO chat_rooms (room_key, code, fixed, archived) VALUES ('rk1', 'fixed1', 1, 0);
                INSERT INTO fixed_room_live_events (room_key, action, provider, source_room_id, source_url, actor, at)
                VALUES ('rk1', 'set', 'douyu', '12345', 'https://www.douyu.com/12345', 'admin', 1);
            """)
            conn.commit()
            conn.close()

            store = ChatStore(db_path, ["fixed1"])
            try:
                await store.set_live_source("rk1", "fixed1", "qie", "10000419", "admin", 2, "set")
                await store.set_live_source("rk1", "fixed1", "huya", "lpl", "admin", 3, "set")
                history = await store.live_source_history()
                providers = [e["provider"] for e in history["events"]]
                self.assertEqual(providers, ["huya", "qie", "douyu"])
                self.assertEqual(history["events"][0]["url"], "https://www.huya.com/lpl")
                self.assertEqual(history["events"][1]["url"], "https://www.qie.tv/10000419")
            finally:
                await store.close()

    async def test_realtime_syncs_qie_huya_and_hides_from_older_clients(self):
        client = TestClient(TestServer(create_app()))
        await client.start_server()
        self.addAsyncCleanup(client.close)
        origin = str(client.make_url("/").origin())
        topic = "realtime:live_room_cnlive"

        async def join_as(pid, *, with_cn):
            ws = await client.ws_connect("/realtime", headers={"Origin": origin})
            caps = ["room_media", "douyu_live", "youtube_media"]
            if with_cn:
                caps += ["qie_live", "huya_live"]
            await ws.send_json({
                "topic": topic,
                "event": "phx_join",
                "payload": {"config": {"presence": {"key": pid}}, "capabilities": caps},
                "ref": "join",
            })
            reply = await ws.receive_json()
            self.assertEqual(reply["payload"]["status"], "ok")
            server_caps = reply["payload"]["response"].get("capabilities", [])
            self.assertEqual("qie_live" in server_caps, with_cn)
            self.assertEqual("huya_live" in server_caps, with_cn)
            await ws.send_json({
                "topic": topic,
                "event": "presence",
                "payload": {"event": "track", "payload": {"n": pid}},
            })
            while True:
                msg = await ws.receive_json()
                if msg["event"] == "presence_state":
                    break
            return ws

        host = await join_as("host", with_cn=True)
        modern = await join_as("modern", with_cn=True)
        legacy = await join_as("legacy", with_cn=False)
        self.addAsyncCleanup(host.close)
        self.addAsyncCleanup(modern.close)
        self.addAsyncCleanup(legacy.close)

        await host.send_json({
            "topic": topic,
            "event": "room_media",
            "payload": {"kind": "video", "media": {"type": "live", "provider": "qie", "room_id": "10000419"}},
            "ref": "media1",
        })

        async def next_media_state(ws, predicate):
            while True:
                msg = await ws.receive_json()
                if msg.get("event") == "room_media_state" and predicate(msg["payload"]):
                    return msg["payload"]

        st_modern = await next_media_state(modern, lambda p: p.get("video") is not None)
        self.assertEqual(st_modern["video"]["provider"], "qie")
        self.assertEqual(st_modern["video"]["room_id"], "10000419")

        st_legacy = await next_media_state(legacy, lambda p: p.get("revision", 0) >= st_modern["revision"])
        self.assertIsNone(st_legacy["video"])

        await host.send_json({
            "topic": topic,
            "event": "room_media",
            "payload": {"kind": "video", "media": {"type": "live", "provider": "huya", "room_id": "lpl"}},
            "ref": "media2",
        })
        st_modern2 = await next_media_state(modern, lambda p: (p.get("video") or {}).get("provider") == "huya")
        self.assertEqual(st_modern2["video"]["room_id"], "lpl")
        st_legacy2 = await next_media_state(legacy, lambda p: p.get("revision", 0) >= st_modern2["revision"])
        self.assertIsNone(st_legacy2["video"])
