from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from time import time_ns
import unittest
from unittest.mock import patch

from server import stage_integrity as integrity


class StageIntegrityTests(unittest.TestCase):
    def setUp(self):
        data = b"published part"
        self.path = Path(self.enterContext(TemporaryDirectory())) / f"{sha256(data).hexdigest()[:24]}.bin"
        self.path.write_bytes(data)
        self.damaged = bytes([data[0] ^ 1]) + data[1:]

    def same_stamp(self, age):
        # What a disk with coarse times shows: every write within a step looks alike.
        changed = time_ns() - age
        stamp = 1, 2, self.path.stat().st_size, changed, changed
        self.enterContext(patch.object(integrity, "_stamp", return_value=stamp))

    def test_damage_within_one_time_step_of_publishing_is_seen(self):
        self.same_stamp(0)
        part = integrity.PublishedPart.capture(self.path)
        self.assertTrue(part.matches(self.path))
        self.path.write_bytes(self.damaged)
        self.assertFalse(part.matches(self.path))

    def test_settled_file_is_not_hashed_for_every_request(self):
        self.same_stamp(integrity._SETTLED_NS * 2)
        part = integrity.PublishedPart.capture(self.path)
        with patch.object(integrity, "_digest") as digest:
            self.assertTrue(part.matches(self.path))
            digest.assert_not_called()

    def test_fresh_file_is_trusted_once_it_has_settled(self):
        self.same_stamp(0)
        part = integrity.PublishedPart.capture(self.path)
        later = time_ns() + integrity._SETTLED_NS * 2
        with patch.object(integrity, "time_ns", return_value=later):
            with patch.object(integrity, "_digest", wraps=integrity._digest) as digest:
                self.assertTrue(part.matches(self.path))
                self.assertTrue(part.matches(self.path))
                digest.assert_called_once()


if __name__ == "__main__":
    unittest.main()
