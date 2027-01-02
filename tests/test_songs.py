import importlib.util
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

from server.songs import library_files


def importer():
    """The song importer, without the packages that only reading the game's files needs."""
    path = Path(__file__).resolve().parents[1] / "scripts/import-cgss-songs.py"
    spec = importlib.util.spec_from_file_location("import_cgss_songs", path)
    module = importlib.util.module_from_spec(spec)
    stubs = {name: types.ModuleType(name) for name in ("lz4", "lz4.block", "PIL")}
    stubs["lz4"].block, stubs["PIL"].Image = stubs["lz4.block"], None
    with mock.patch.dict(sys.modules, stubs):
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
            self.assertEqual(songs.latin(kana), latin)


if __name__ == "__main__":
    unittest.main()
