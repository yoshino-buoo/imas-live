import importlib.util
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from server.songs import library_files, register_library


def importer():
    """The song importer, without the packages that only reading the game's files needs."""
    path = Path(__file__).resolve().parents[1] / "scripts/import-cgss-songs.py"
    spec = importlib.util.spec_from_file_location("import_cgss_songs", path)
    module = importlib.util.module_from_spec(spec)
    stubs = {name: types.ModuleType(name) for name in ("lz4", "lz4.block")}
    stubs["lz4"].block = stubs["lz4.block"]
    with mock.patch.dict(sys.modules, stubs), mock.patch.object(sys, "path", [str(path.parent), *sys.path]):
        spec.loader.exec_module(module)
    return module


class SongTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_rooms_may_play_what_is_listed_and_there(self):
        self.assertEqual(library_files(self.folder), frozenset())
        (self.folder / "cgss-1001.mp3").write_bytes(b"mp3")
        (self.folder / "secret.mp3").write_bytes(b"mp3")
        (self.folder / "index.json").write_text(json.dumps([{"id": "cgss-1001"}, {"id": "cgss-gone"}, {"id": "../secret"}]), encoding="utf-8")
        self.assertEqual(library_files(self.folder), {"cgss-1001.mp3"})

    def test_a_broken_list_only_leaves_the_songs_out(self):
        (self.folder / "index.json").write_text("[{}]", encoding="utf-8")
        with self.assertLogs("server.songs", "WARNING"):
            self.assertEqual(library_files(self.folder), frozenset())

    def test_titles_singers_and_readings(self):
        songs = importer()
        for given, title in {
            "お願い ! シンデレラ": "お願い！シンデレラ", "チカラ ! イズ ! ぱわー ! !": "チカラ！イズ！ぱわー！！", "Café au lait !": "Café au lait!",
            "ススメ☆オトメ ～jewel parade～\\n（CUTE VERSION）": "ススメ☆オトメ ～jewel parade～（CUTE VERSION）",
            "WINTER and \\nWINDOW": "WINTER and WINDOW", "情熱\\nファンファンファーレ": "情熱ファンファンファーレ", "Yes! Party Time!!": "Yes! Party Time!!",
        }.items():
            self.assertEqual(songs.clean(given), title)
        self.assertEqual(songs.singers("THE IDOLM@STER CINDERELLA GIRLS!!\\n\\n安部菜々（CV：三宅麻理恵）\\n鷺沢文香（CV：M・A・O）\\n\\n作詞：ゆよゆっぺ"), ["安部菜々", "鷺沢文香"])
        self.assertEqual(songs.singers("作詞：yura\\n作曲：小西裕子\\n\\nRemixed by AJURIKA"), ["Remixed by AJURIKA"])
        for kana, latin in {"きょうはっぴー": "kyouhappi", "しゃいん": "shain", "まっちゃ": "matcha", "ジェット": "jetto", "ファイト": "faito", "ふゅーちゃー": "fyucha"}.items():
            self.assertEqual(songs.library.latin(kana), latin)

    def test_the_list_keeps_the_songs_of_other_games(self):
        library = importer().library
        with mock.patch.object(library, "SONGS", self.folder):
            (self.folder / "b-1.mp3").write_bytes(b"mp3")
            library.keep([library.entry("b-1", "million", "電波感傷", ["歌織"], 165, "でんぱかんしょう"), library.entry("b-2", "million", "Tulip", [], 154, "ちゅーりっぷ")])
            library.keep([library.entry("a-1", "cinderella", "あいくるしい", [], 84, "あいくるしい")])
            songs = json.loads((self.folder / "index.json").read_text(encoding="utf-8"))
        # Latin titles by the alphabet, then Japanese ones by their reading.
        self.assertEqual([(song["id"], song["series"]) for song in songs], [("b-2", "million"), ("a-1", "cinderella"), ("b-1", "million")])
        self.assertEqual((songs[2]["latin"], songs[2]["cover"]), ("denpakanshou", False))
        self.assertNotEqual(songs[2]["version"], songs[0]["version"])


class SendingTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory())) / "local-songs"
        folder.mkdir()
        self.song = bytes(range(256)) * 8192  # Two megabytes.
        (folder / "a-1.mp3").write_bytes(self.song)
        (folder / "other.mp3").write_bytes(b"not listed")
        (folder / "index.json").write_text('[{"id": "a-1"}]', encoding="utf-8")
        app = web.Application()
        self.assertEqual(register_library(app, folder), {"a-1.mp3"})
        self.client = TestClient(TestServer(app))
        self.addAsyncCleanup(self.client.close)
        await self.client.start_server()

    async def test_a_player_gets_some_seconds_at_once_and_the_rest_as_it_plays(self):
        with mock.patch("server.songs.asyncio.sleep", mock.AsyncMock()) as waited:
            for asked, start in (("bytes=0-", 0), ("bytes=100-2097151", 100)):
                answer = await self.client.get("/assets/local-songs/a-1.mp3", headers={"Range": asked})
                self.assertEqual((answer.status, answer.content_type, answer.headers["Accept-Ranges"]), (206, "audio/mpeg", "bytes"))
                self.assertEqual(answer.headers["Content-Range"], f"bytes {start}-{len(self.song) - 1}/{len(self.song)}")
                self.assertEqual(await answer.read(), self.song[start:])
        self.assertGreater(waited.await_count, 50)

    async def test_scripts_get_what_they_ask_for_at_once(self):
        with mock.patch("server.songs.asyncio.sleep", mock.AsyncMock()) as waited:
            whole = await self.client.get("/assets/local-songs/a-1.mp3")
            self.assertEqual((whole.status, await whole.read()), (200, self.song))
            part = await self.client.get("/assets/local-songs/a-1.mp3", headers={"Range": "bytes=10-1048585"})
            self.assertEqual((part.status, await part.read()), (206, self.song[10:1048586]))
            self.assertEqual((await self.client.get("/assets/local-songs/a-1.mp3", headers={"Range": "bytes=9999999-"})).status, 416)
            self.assertEqual((await self.client.get("/assets/local-songs/other.mp3")).status, 404)
        waited.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
