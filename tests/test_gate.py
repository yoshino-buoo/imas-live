import asyncio
import json
import time
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from aiohttp import CookieJar
from aiohttp.test_utils import TestClient, TestServer

from server.app import create_app
from server.gate import ROOT, TRIES_PER_MINUTE, gate_page


KEY = "test-gate-only-key-59d0b7c1e4a84f2f"
CODE = "芳乃的应援棒是紫色"
FILE = "/assets/room-directory.js"


class GateTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.rooms = Path(directory.name) / "rooms.json"
        self.app = await self.serve()
        self.admin = await self.visitor()

    async def serve(self, **options):
        server = TestServer(create_app(**{"admin_key": KEY, "fixed_rooms_path": self.rooms, **options}))
        await server.start_server()
        self.addAsyncCleanup(server.close)
        return server

    async def visitor(self, server=None):
        client = TestClient(server or self.app, cookie_jar=CookieJar(unsafe=True, treat_as_secure_origin=str((server or self.app).make_url("/"))))
        self.addAsyncCleanup(client.session.close)
        return client

    async def set(self, **wish):
        headers = {"Origin": str(self.app.make_url("/").origin())}
        async with self.admin.post("/admin/session", json={"key": KEY}, headers=headers) as response:
            self.assertEqual(response.status, 200)
        async with self.admin.post("/admin/gate", json=wish, headers=headers) as response:
            return response.status, await response.json() if response.status == 200 else None

    async def sees(self, client):
        async with client.get("/?room=abcd") as page, client.get(FILE) as file:
            return "asks" if 'id="gate"' in await page.text() else "page", file.status

    async def enter(self, client, code, **options):
        async with client.post("/gate", data=code.encode(), **options) as response:
            return response.status

    async def test_open_until_an_administrator_switches_it_on(self):
        guest = await self.visitor()
        self.assertEqual(await self.sees(guest), ("page", 200))
        self.assertEqual((await self.set(on=True))[0], 400)
        self.assertEqual((await self.set(on=True, code="七个字不够用"))[0], 400)
        self.assertEqual(await self.set(code=CODE), (200, {"on": False, "set": True, "same": False}))
        self.assertEqual(await self.sees(guest), ("page", 200))
        self.assertEqual(await self.enter(guest, "随便写的一句话"), 204)  # Off: nothing to keep for later.
        self.assertEqual(await self.set(on=True), (200, {"on": True, "set": True, "same": False}))
        self.assertEqual(await self.sees(guest), ("asks", 401))
        self.assertEqual(await self.sees(self.admin), ("page", 200))
        self.assertEqual(await self.set(on=False), (200, {"on": False, "set": True, "same": False}))
        self.assertEqual(await self.sees(guest), ("page", 200))

    async def test_passcode_lets_in_and_a_new_one_turns_away(self):
        await self.set(on=True, code=CODE)
        guest = await self.visitor()
        self.assertEqual(await self.enter(guest, "不是这一句口令"), 401)
        self.assertEqual(await self.enter(guest, f" {CODE} "), 204)
        self.assertEqual(await self.sees(guest), ("page", 200))
        async with guest.get("/") as response:
            self.assertIn("Max-Age=15552000", response.headers["Set-Cookie"])
        await self.set(code="另外一句新的口令")
        self.assertEqual(await self.sees(guest), ("asks", 401))
        self.assertEqual(await self.enter(guest, CODE), 401)

    async def test_off_and_on_again_asks_only_who_was_never_in(self):
        await self.set(on=True, code=CODE)
        known, new = await self.visitor(), await self.visitor()
        self.assertEqual(await self.enter(known, CODE), 204)
        for _ in range(3):
            await self.set(on=False)
            self.assertEqual((await self.sees(known), await self.sees(new)), (("page", 200), ("page", 200)))
            await self.set(on=True)
            self.assertEqual((await self.sees(known), await self.sees(new)), (("page", 200), ("asks", 401)))

    async def test_changed_while_off_asks_everybody_once_on(self):
        await self.set(on=True, code=CODE)
        guest = await self.visitor()
        self.assertEqual(await self.enter(guest, CODE), 204)
        await self.set(on=False)
        await self.set(code="另外一句新的口令")
        self.assertEqual(await self.sees(guest), ("page", 200))
        await self.set(on=True)
        self.assertEqual(await self.sees(guest), ("asks", 401))
        self.assertEqual(await self.enter(guest, CODE), 401)
        self.assertEqual(await self.enter(guest, "另外一句新的口令"), 204)
        await self.set(code=CODE)  # And back to the first one: those who came in with it long ago enter it again.
        self.assertEqual(await self.sees(guest), ("asks", 401))
        self.assertEqual(await self.enter(guest, CODE), 204)

    async def test_the_same_passcode_again_changes_nothing(self):
        self.assertEqual(await self.set(on=True, code=CODE), (200, {"on": True, "set": True, "same": False}))
        guest = await self.visitor()
        self.assertEqual(await self.enter(guest, CODE), 204)
        self.assertEqual(await self.set(code=f"{CODE} "), (200, {"on": True, "set": True, "same": True}))
        self.assertEqual(await self.sees(guest), ("page", 200))

    async def test_switched_off_while_somebody_is_asked(self):
        await self.set(on=True, code=CODE)
        guest = await self.visitor()
        self.assertEqual(await self.sees(guest), ("asks", 401))
        await self.set(on=False)
        self.assertEqual(await self.enter(guest, "随便什么"), 204)
        self.assertEqual(await self.sees(guest), ("page", 200))
        await self.set(on=True)
        self.assertEqual(await self.sees(guest), ("asks", 401))

    async def test_signed_in_administrators_are_not_asked_anywhere(self):
        other = await self.visitor()
        async with other.post("/admin/session", json={"key": KEY}, headers={"Origin": str(self.app.make_url("/").origin())}) as response:
            self.assertEqual(response.status, 200)
        await self.set(on=True, code=CODE)
        self.assertEqual(await self.sees(other), ("page", 200))
        await self.set(code="另外一句新的口令")
        self.assertEqual(await self.sees(other), ("page", 200))

    async def test_curtain_says_so_only_while_there_is_a_passcode(self):
        async def says(client):
            async with client.get("/") as page:
                return "data-passed" in await page.text()
        guest = await self.visitor()
        self.assertFalse(await says(guest))
        await self.set(on=True, code=CODE)
        self.assertFalse(await says(guest))
        self.assertEqual(await self.enter(guest, CODE), 204)
        self.assertTrue(await says(guest))
        self.assertTrue(await says(self.admin))
        await self.set(on=False)
        self.assertFalse(await says(guest))

    async def test_whoever_is_in_a_room_goes_on_until_the_page_is_opened_again(self):
        def at(address):
            return {"X-Forwarded-For": address, "Origin": str(self.app.make_url("/").origin())}

        async def file(address):
            async with guest.get(FILE, headers=at(address)) as response:
                return response.status
        guest, player, stranger = await self.visitor(), "203.0.113.20", "203.0.113.21"
        room = await guest.ws_connect("/realtime", headers=at(player))
        await room.send_json({"topic": "realtime:live_room_gatetest", "event": "phx_join", "ref": "1",
                              "payload": {"config": {"presence": {"key": "p1"}}}})
        while (await room.receive_json(timeout=3))["event"] != "phx_reply":
            pass
        await self.set(on=True, code=CODE)
        self.assertEqual((await file(player), await file(stranger)), (200, 401))
        await self.set(code="另外一句新的口令")
        self.assertEqual(await file(player), 200)
        async with guest.get("/", headers=at(player)) as response:
            self.assertIn('id="gate"', await response.text())
        await room.close()
        for _ in range(50):
            if await file(player) == 401:
                break
            await asyncio.sleep(.02)
        self.assertEqual(await file(player), 401)

    async def test_administrator_key_opens_too(self):
        await self.set(on=True, code=CODE)
        guest = await self.visitor()
        self.assertEqual(await self.enter(guest, KEY), 204)
        self.assertEqual(await self.sees(guest), ("page", 200))

    async def test_kept_over_a_restart_without_the_passcode_itself(self):
        await self.set(on=True, code=CODE)
        saved = self.rooms.with_name("gate.json")
        self.assertNotIn(CODE, json.loads(saved.read_text("utf-8")).values())
        self.assertEqual(saved.stat().st_mode & 0o777, 0o600)
        guest = await self.visitor(await self.serve())
        self.assertEqual(await self.sees(guest), ("asks", 401))
        self.assertEqual(await self.enter(guest, CODE), 204)

    async def test_administrator_stays_signed_in_for_a_month_and_over_a_restart(self):
        headers = {"Origin": str(self.app.make_url("/").origin())}
        async with self.admin.post("/admin/session", json={"key": KEY}, headers=headers) as response:
            cookie = response.cookies["__Host-mygo-admin"]
        self.assertEqual(cookie["max-age"], str(30 * 24 * 60 * 60))
        self.assertEqual(self.rooms.with_name("admin-sessions.json").stat().st_mode & 0o777, 0o600)

        async def signed_in(**options):
            guest = await self.visitor(await self.serve(**options))
            async with guest.get("/admin/session", headers={"Cookie": f"__Host-mygo-admin={cookie.value}"}) as response:
                return (await response.json())["authenticated"]
        self.assertTrue(await signed_in())
        self.assertFalse(await signed_in(admin_key="another-key-for-this-test-0123456789"))
        with patch("server.admin.time.time", return_value=time.time() + 31 * 24 * 60 * 60):
            self.assertFalse(await signed_in())
        async with self.admin.delete("/admin/session", headers=headers) as response:
            self.assertEqual(response.status, 200)
        self.assertFalse(await signed_in())

    async def test_only_administrators_change_it(self):
        guest = await self.visitor()
        headers = {"Origin": str(self.app.make_url("/").origin())}
        async with guest.post("/admin/gate", json={"on": True, "code": CODE}, headers=headers) as response:
            self.assertEqual(response.status, 403)
        async with guest.get("/admin/gate") as response:
            self.assertEqual(response.status, 403)

    async def test_what_stays_open_and_how_often_one_may_try(self):
        await self.set(on=True, code=CODE)
        guest = await self.visitor()
        for path, status in (("/healthz", 200), ("/robots.txt", 200), ("/admin/session", 200), ("/rooms", 200), ("/assets/apple-touch-icon.png", 200),
                             ("/rooms/abcd/video", 401), ("/bilibili/live/123/sound", 401), ("/music/none.mp3", 401)):
            async with guest.get(path) as response:
                self.assertEqual(response.status, status, path)
        async with guest.get("/realtime") as response:  # Whoever is in a room can come back to it.
            self.assertNotEqual(response.status, 401)
        async with guest.get("/r/abcd", allow_redirects=False) as response:
            self.assertEqual(response.headers["Location"], "/?room=abcd")
        for _ in range(TRIES_PER_MINUTE):
            self.assertEqual(await self.enter(guest, "乱猜一句", headers={"X-Forwarded-For": "203.0.113.5"}), 401)
        self.assertEqual(await self.enter(guest, CODE, headers={"X-Forwarded-For": "203.0.113.5"}), 429)
        self.assertEqual(await self.enter(guest, CODE, headers={"X-Forwarded-For": "203.0.113.6"}), 204)

    async def test_nonsense_is_refused_and_breaks_nothing(self):
        await self.set(on=True, code=CODE)
        guest = await self.visitor()
        async with guest.post("/gate", data=b"\xff\xfe\x00", headers={"Content-Type": "text/plain; charset=none"}) as response:
            self.assertEqual(response.status, 401)
        self.assertEqual(await self.enter(guest, "长" * 5000), 401)
        async with guest.get("/", headers={"Cookie": "mygo-gate=ä€; other=1"}) as response:
            self.assertIn('id="gate"', await response.text())
        headers = {"Origin": str(self.app.make_url("/").origin())}
        for body in (b"[]", b"{", b'{"on": 1}', b'{"code": 5, "on": "yes"}', '{"code": "短"}'.encode()):
            async with self.admin.post("/admin/gate", data=body, headers=headers) as response:
                self.assertEqual(response.status, 400, body)
        self.assertEqual(await self.enter(guest, CODE), 204)

    async def test_page_wears_the_curtain_and_does_without(self):
        self.assertIn('class="ldLogo"', gate_page())
        self.assertIn("@keyframes ldWave", gate_page())
        with TemporaryDirectory() as folder, patch("server.gate.ROOT", Path(folder)):
            (Path(folder) / "server").mkdir()
            (Path(folder) / "index.html").write_text("<p>another page</p>")
            (Path(folder) / "server/gate.html").write_bytes((ROOT / "server/gate.html").read_bytes())
            self.assertIn('id="gate"', gate_page())

    async def test_no_administrator_no_gate(self):
        server = await self.serve(admin_key=None, fixed_rooms_path=None)
        guest = await self.visitor(server)
        self.assertEqual(await self.sees(guest), ("page", 200))


if __name__ == "__main__":
    unittest.main()
