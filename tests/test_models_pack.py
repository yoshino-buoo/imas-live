import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

spec = importlib.util.spec_from_file_location("models_pack", Path(__file__).resolve().parents[1] / "scripts/models-pack.py")
models_pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(models_pack)


class ModelsPackTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.pack = self.folder / "models.zip"

    def models(self, name, **contents):
        home = self.folder / name
        for model, text in contents.items():
            (home / model).mkdir(parents=True)
            for file in ("model.json", "geometry.bin", "face.png"):
                (home / model / file).write_text(text)
        (home / "index.json").write_text(json.dumps([{"id": model, "zh": model} for model in contents]))
        return home

    def test_round_trip_keeps_other_models(self):
        self.assertEqual(len(models_pack.pack(self.pack, self.models("a", kotone="new", saki="new"))), 2)
        empty = self.folder / "fresh/local-models"
        models_pack.unpack(self.pack, empty)
        self.assertEqual((empty / "saki/face.png").read_text(), "new")

        other = self.models("b", temari="old", kotone="old")
        models_pack.unpack(self.pack, other)
        self.assertEqual([entry["id"] for entry in json.loads((other / "index.json").read_text())], ["temari", "kotone", "saki"])
        self.assertEqual((other / "kotone/model.json").read_text(), "new")
        self.assertEqual((other / "temari/model.json").read_text(), "old")
        self.assertEqual({path.name for path in other.iterdir()}, {"index.json", "temari", "kotone", "saki"})

    def test_packs_one_series_or_all_others(self):
        home = self.models("a", kotone="", uzuki="", rin="")
        groups = {"kotone": "gakuen", "uzuki": "cinderella", "rin": "cinderella"}
        (home / "index.json").write_text(json.dumps([{"id": model, "group": group} for model, group in groups.items()]))
        for choice, expected in (({"only": "cinderella"}, {"uzuki", "rin"}), ({"without": "cinderella"}, {"kotone"})):
            with self.subTest(choice=choice):
                models_pack.pack(self.pack, home, **choice)
                fresh = self.folder / next(iter(choice))
                models_pack.unpack(self.pack, fresh)
                self.assertEqual({path.name for path in fresh.iterdir()}, {"index.json", *expected})
        with self.assertRaises(SystemExit):
            models_pack.pack(self.pack, home, only="nobody")

    def test_takes_the_crowd_along(self):
        home = self.models("a", kotone="", uzuki="")
        (home / "crowd").mkdir()
        for file in ("crowd.json", "crowd.bin", "person1.jpg"):
            (home / "crowd" / file).write_text("people")
        (home / "index.json").write_text(json.dumps([{"id": "kotone", "group": "gakuen"}, {"id": "uzuki", "group": "cinderella"}]))
        models_pack.pack(self.pack, home)
        fresh = self.folder / "fresh"
        models_pack.unpack(self.pack, fresh)
        self.assertEqual((fresh / "crowd/person1.jpg").read_text(), "people")
        self.assertEqual({entry["id"] for entry in json.loads((fresh / "index.json").read_text())}, {"kotone", "uzuki"})
        models_pack.pack(self.pack, home, only="gakuen")
        with zipfile.ZipFile(self.pack) as archive:
            self.assertFalse([name for name in archive.namelist() if name.startswith("crowd/")])
        (home / "crowd/crowd.bin").unlink()
        with self.assertRaises(SystemExit):
            models_pack.pack(self.pack, home)

    def test_refuses_unsafe_or_incomplete_packs(self):
        index = json.dumps([{"id": "kotone"}])
        whole = {"index.json": index, "kotone/model.json": "", "kotone/geometry.bin": ""}
        for change in (
            {"../evil.js": ""}, {"kotone/run.js": ""}, {"kotone/a/b.png": ""}, {"other/model.json": ""}, {"crowd/crowd.json": ""},
            {"kotone/geometry.bin": None}, {"index.json": None}, {"index.json": '[{"id": "../x"}]'},
        ):
            with self.subTest(change=change):
                with zipfile.ZipFile(self.pack, "w") as archive:
                    for name, text in {**whole, **change}.items():
                        if text is not None:
                            archive.writestr(name, text)
                home = self.folder / "target"
                with self.assertRaises(SystemExit):
                    models_pack.unpack(self.pack, home)
                self.assertFalse(home.exists())


if __name__ == "__main__":
    unittest.main()
