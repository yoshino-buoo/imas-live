"""Validate published stage parts without hashing each request's response."""

from dataclasses import dataclass
from hashlib import file_digest
from pathlib import Path
import stat
from time import monotonic, time_ns

# File times move in steps: about 4 ms on many Linux machines, up to 2 s on some disks.
# A file changed twice within one step keeps its stamp, so a fresh stamp proves nothing.
_SETTLED_NS = 2_000_000_000


def _stamp(path: Path) -> tuple[int, ...]:
    info = path.stat(follow_symlinks=False)
    if not stat.S_ISREG(info.st_mode):
        raise ValueError("Expected a regular stage file")
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def _settled(stamp: tuple[int, ...]) -> bool:
    return time_ns() - max(stamp[3:]) > _SETTLED_NS


def _digest(path: Path) -> bytes:
    with path.open("rb") as data:
        return file_digest(data, "sha256").digest()


@dataclass(slots=True)
class PublishedPart:
    size: int
    digest: bytes
    verified: tuple[tuple[int, ...], float] | None

    @classmethod
    def capture(cls, path: Path) -> "PublishedPart":
        stamp = _stamp(path)
        settled = _settled(stamp)
        digest = _digest(path)
        # A gzip sidecar shares the original script's URL, but has its own digest.
        if not path.name.endswith(".gz") and not path.name.startswith(digest.hex()[:24] + "."):
            raise ValueError("Stage content differs from its published URL")
        return cls(stamp[2], digest, (stamp, monotonic()) if settled else None)

    def matches(self, path: Path) -> bool:
        try:
            stamp = _stamp(path)
            if stamp[2] != self.size:
                return False
            if self.verified and stamp == self.verified[0] and monotonic() - self.verified[1] < 300:
                return True
            settled = _settled(stamp)
            if _digest(path) != self.digest or _stamp(path) != stamp:
                return False
            self.verified = (stamp, monotonic()) if settled else None
            return True
        except (OSError, ValueError):
            return False
