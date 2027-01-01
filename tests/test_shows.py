import json
import tempfile
import unittest
from pathlib import Path

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from server.shows import register_shows


class ShowTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.shows, self.playlist = folder / "shows", folder / "playlist.js"
        self.playlist.write_text("window.BGM_LIST = [];", encoding="utf-8")

    def show(self, name, song=b"mp3", **change):
        home = self.shows / name
        home.mkdir(parents=True)
        (home / "show.json").write_text(json.dumps({"id": name, "title": "歌", "bpm": 137, "file": f"{name}.mp3", **change}), encoding="utf-8")
        if song is not None:
            (home / f"{name}.mp3").write_bytes(song)

    async def test_installed_shows_join_the_music_list(self):
        self.show("hanazakari")
        app = web.Application()
        self.assertEqual(register_shows(app, self.playlist, self.shows), {"hanazakari.mp3"})
        async with TestClient(TestServer(app)) as client:
            listed = await client.get("/music/playlist.js")
            self.assertEqual(listed.headers["Cache-Control"], "no-store")
            text = await listed.text()
            self.assertTrue(text.startswith("window.BGM_LIST = [];"))
            track = json.loads(text[text.rindex("= [") + 2:text.rindex(".concat")])[0]
            self.assertEqual({key: track[key] for key in ("file", "title", "bpm", "show")}, {"file": "hanazakari.mp3", "title": "歌", "bpm": 137, "show": "hanazakari"})
            part = await client.get("/music/hanazakari.mp3", headers={"Range": "bytes=1-2"})
            self.assertEqual((part.status, await part.read()), (206, b"p3"))

    async def test_a_song_may_change_its_tempo(self):
        self.show("iv", tempi=[[0, 123], [29.268, 151]])
        self.show("steady")
        app = web.Application()
        register_shows(app, self.playlist, self.shows)
        async with TestClient(TestServer(app)) as client:
            text = await (await client.get("/music/playlist.js")).text()
            tracks = {track["show"]: track for track in json.loads(text[text.rindex("= [") + 2:text.rindex(".concat")])}
            self.assertEqual(tracks["iv"]["tempi"], [[0, 123], [29.268, 151]])
            self.assertNotIn("tempi", tracks["steady"])

    async def test_a_song_may_have_a_cover(self):
        self.show("tulip")
        self.show("plain")
        (self.shows / "tulip/cover.webp").write_bytes(b"picture")
        app = web.Application()
        register_shows(app, self.playlist, self.shows)
        async with TestClient(TestServer(app)) as client:
            text = await (await client.get("/music/playlist.js")).text()
            tracks = {track["show"]: track for track in json.loads(text[text.rindex("= [") + 2:text.rindex(".concat")])}
            # Pages keep a cover until its name changes.
            self.assertRegex(tracks["tulip"]["cover"], r"^[0-9a-f]{12}$")
            self.assertNotIn("cover", tracks["plain"])

    async def test_skips_incomplete_or_unexpected_folders(self):
        self.show("silent", song=None)
        self.show("other", id="hanazakari")
        self.show("outside", file="../secret.mp3")
        self.show("Bad Name")
        (self.shows / "empty").mkdir()
        app = web.Application()
        with self.assertLogs("server.shows", "WARNING") as logs:
            self.assertEqual(register_shows(app, self.playlist, self.shows), frozenset())
        self.assertEqual(len(logs.output), 3)
        self.assertEqual(len(app.router.routes()), 0)

    def test_nothing_installed(self):
        app = web.Application()
        self.assertEqual(register_shows(app, self.playlist, self.shows), frozenset())
        self.assertEqual(len(app.router.routes()), 0)


if __name__ == "__main__":
    unittest.main()
