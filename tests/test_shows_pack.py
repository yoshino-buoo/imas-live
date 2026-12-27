import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

spec = importlib.util.spec_from_file_location("shows_pack", Path(__file__).resolve().parents[1] / "scripts/shows-pack.py")
shows_pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shows_pack)


def show(name):
    return json.dumps({"id": name, "title": name.upper(), "file": f"{name}.mp3", "cast": ["kaori"]})


class ShowsPackTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.pack = self.folder / "shows.zip"

    def shows(self, home, **contents):
        for name, text in contents.items():
            (self.folder / home / name).mkdir(parents=True)
            (self.folder / home / name / "show.json").write_text(show(name))
            for file in (f"{name}.mp3", "dance.bin", "kaori.json", "kaori.bin", "cloth.webp"):
                (self.folder / home / name / file).write_text(text)
        return self.folder / home

    def test_round_trip_keeps_other_shows(self):
        self.assertEqual(shows_pack.pack(self.pack, self.shows("a", weekend="new")), ["WEEKEND"])
        self.assertEqual(shows_pack.unpack(self.pack, self.folder / "fresh/local-shows"), ["WEEKEND"])
        self.assertEqual((self.folder / "fresh/local-shows/weekend/cloth.webp").read_text(), "new")

        other = self.shows("b", weekend="old", friday="old")
        (other / "weekend/left-over.webp").write_text("old")
        shows_pack.unpack(self.pack, other)
        self.assertEqual((other / "weekend/dance.bin").read_text(), "new")
        self.assertEqual((other / "friday/dance.bin").read_text(), "old")
        self.assertFalse((other / "weekend/left-over.webp").exists())
        self.assertEqual({path.name for path in other.iterdir()}, {"weekend", "friday"})

    def test_refuses_unsafe_or_incomplete_packs(self):
        whole = {"weekend/show.json": show("weekend"), "weekend/weekend.mp3": "", "weekend/dance.bin": "", "weekend/kaori.json": "", "weekend/kaori.bin": ""}
        for change in (
            {"../evil.json": ""}, {"weekend/run.js": ""}, {"weekend/a/b.webp": ""}, {"index.json": "[]"},
            {"weekend/show.json": None}, {"weekend/kaori.bin": None}, {"weekend/weekend.mp3": None}, {"weekend/show.json": show("other")},
        ):
            with self.subTest(change=change):
                with zipfile.ZipFile(self.pack, "w") as archive:
                    for name, text in {**whole, **change}.items():
                        if text is not None:
                            archive.writestr(name, text)
                home = self.folder / "target"
                with self.assertRaises(SystemExit):
                    shows_pack.unpack(self.pack, home)
                self.assertFalse(home.exists())

    def test_nothing_to_pack(self):
        with self.assertRaises(SystemExit):
            shows_pack.pack(self.pack, self.folder / "none")


if __name__ == "__main__":
    unittest.main()
