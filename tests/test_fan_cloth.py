import sys
import unittest
from pathlib import Path

try:
    import numpy  # noqa: F401
except ImportError:
    raise unittest.SkipTest("the importers need numpy")

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import fan_cloth


def chain(name, count, kind="hair", bend=None):
    bones = [{"bone": f"{name}{i}", "tip": f"{name}{i + 1}", "kind": kind, "hits": []} for i in range(count)]
    bones[0]["long"] = count
    if bend:
        bones[bend]["bend"] = True
    return bones


def linked(bones):
    """Every bone goes on where the one before ends."""
    return all(a["tip"] == b["bone"] for a, b in zip(bones, bones[1:]))


class FanClothTests(unittest.TestCase):
    def test_strands_start_at_the_root(self):
        bones = chain("a", 3) + chain("b", 2)
        self.assertEqual([[bone["bone"] for bone in strand] for strand in fan_cloth.strands(bones[::-1])], [["b0", "b1"], ["a0", "a1", "a2"]])

    def test_thinned_chains_keep_their_ends(self):
        chains = fan_cloth.thin([chain("a", 5), chain("b", 4)], 5)
        self.assertLessEqual(sum(map(len, chains)), 5)
        self.assertTrue(all(map(linked, chains)))
        self.assertEqual([strand[-1]["tip"] for strand in chains], ["a5", "b4"])

    def test_a_skirt_is_thinned_evenly(self):
        chains = fan_cloth.thin([chain(name, 4, "skirt") for name in "abcdef"], 20, even=True)
        self.assertEqual({len(strand) for strand in chains}, {3})
        self.assertTrue(all(map(linked, chains)))

    def test_a_coat_keeps_its_bend_at_the_hips(self):
        chains = fan_cloth.thin([chain(name, 5, "coat", bend=3) for name in "abcd"], 8, even=True)
        self.assertEqual([[bone["bone"][1:] for bone in strand] for strand in chains], [["0", "3"]] * 4)

    def test_only_the_ends_of_strands_are_left_out(self):
        bones = [{**bone, "hits": [i]} for i, bone in enumerate(chain("a", 6) + chain("b", 1))]
        about = fan_cloth.arrange(bones, list("0123456"), lambda name: int(name[1:]), most=4)
        self.assertEqual([bone["bone"] for bone in about["bones"]], ["a0", "b0", "a1", "a2"])
        self.assertEqual(["".join(about["bodies"][hit] for hit in bone["hits"]) for bone in about["bones"]], ["0", "6", "1", "2"])


if __name__ == "__main__":
    unittest.main()
