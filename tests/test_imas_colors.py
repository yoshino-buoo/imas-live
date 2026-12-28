import importlib.util
import json
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]


class ImasColorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = (ROOT / "assets/imas-colors.js").read_text(encoding="utf-8")
        cls.data, _ = json.JSONDecoder().raw_decode(source.split("window.IMAS_COLORS = ", 1)[1])
        cls.idols = [idol for brand in cls.data["brands"] for group in brand["groups"] for idol in group["idols"]]

    def test_every_menu_level_has_entries(self):
        self.assertEqual([brand["id"] for brand in self.data["brands"]][0], "765AS")
        for brand in self.data["brands"]:
            self.assertTrue(brand["zh"] and brand["ja"] and brand["groups"], brand["id"])
            for group in brand["groups"]:
                self.assertTrue(group["idols"], (brand["id"], group["id"]))
                self.assertTrue(group["n"] or len(brand["groups"]) == 1, (brand["id"], group["id"]))

    def test_ids_are_unique_and_colours_are_valid(self):
        ids = [idol["id"] for idol in self.idols]
        self.assertEqual(len(ids), len(set(ids)))
        colours = [idol["c"] for idol in self.idols]
        colours += [group.get("c") for brand in self.data["brands"] for group in brand["groups"]]
        for colour in filter(None, colours):
            self.assertRegex(colour, re.compile(r"^#[0-9a-f]{6}$"))

    def test_colours_found_elsewhere_are_in_the_data(self):
        spec = importlib.util.spec_from_file_location("update_imas_colors", ROOT / "scripts/update-imas-colors.py")
        script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(script)
        known = {idol["id"]: idol["c"] for idol in self.idols}
        self.assertEqual({name: known.get(name) for name in script.OVERRIDES},
                         {name: "#" + colour for name, colour in script.OVERRIDES.items()})

    def test_default_lineup_matches_the_colour_data(self):
        simulator = (ROOT / "assets/simulator.js").read_text(encoding="utf-8")
        lineup = re.search(r'group:"765PRO ALLSTARS",members:\[(.*?)\],oshi:', simulator).group(1)
        members = {name: colour for colour, name in re.findall(r'color:"(#[0-9a-f]{6})",name:__T\("([^"]+)"\)', lineup)}
        self.assertEqual(len(members), 13)
        known = {idol["n"]: idol["c"] for idol in self.idols}
        self.assertEqual(members, {name: known.get(name) for name in members})


if __name__ == "__main__":
    unittest.main()
