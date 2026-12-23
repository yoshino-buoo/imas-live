import hashlib
import importlib.util
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from aiohttp.test_utils import TestClient, TestServer

from server.app import create_app
from server.lookups import LOOKUPS_PER_MINUTE

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("build_release", ROOT / "scripts/build-release.py")
build_release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_release)


@unittest.skipUnless((ROOT / ".git").exists(), "needs the repository")
class ReleaseArchiveTests(unittest.TestCase):
    def setUp(self):
        self.output = Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_archive_holds_only_public_files_and_is_repeatable(self):
        target, contents = build_release.build(self.output, "1.0", "https://live.example.com/")
        first = target.read_bytes()
        self.assertEqual((self.output / (target.name + ".sha256")).read_text().split()[0], hashlib.sha256(first).hexdigest())
        with tarfile.open(target) as archive:
            names = {name.removeprefix("imas-live-1.0/") for name in archive.getnames()}
        self.assertEqual(names, set(contents))
        self.assertLessEqual({"index.html", "server/app.py", "requirements.txt", "deploy/install-release.sh"}, names)
        for name in names:
            self.assertFalse(name.startswith((".", "tests/", "performances/", "scripts/", "assets/local-models/")), name)
            self.assertFalse(name.endswith((".mp3", ".mp4", ".sqlite3", ".env", ".local.js")), name)
        page = contents["index.html"].decode()
        self.assertIn('<link rel="canonical" href="https://live.example.com/">', page)
        self.assertEqual(build_release.build(self.output, "1.0", "https://live.example.com/")[0].read_bytes(), first)

    def test_rejects_unusable_addresses_and_versions(self):
        for value in ("http://live.example.com", "https://live.example.com/path", "live.example.com", "https://a@b.example"):
            with self.subTest(value=value), self.assertRaises(build_release.argparse.ArgumentTypeError):
                build_release.site_url(value)
        with self.assertRaises(SystemExit):
            build_release.build(self.output, "../1")


class PublicServerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = await self.enterAsyncContext(TestClient(TestServer(create_app())))

    async def test_headers_and_robots(self):
        async with self.client.get("/robots.txt") as response:
            self.assertIn("Disallow: /admin/", await response.text())
        for working_copy, path, want in (
            (False, "/assets/ui.css?v=1", "public, max-age=31536000, immutable"),
            (False, "/assets/ui.css", "no-cache"), (True, "/assets/ui.css?v=1", "no-cache"),
        ):
            with self.subTest(path=path, working_copy=working_copy), patch("server.app.WORKING_COPY", working_copy):
                async with self.client.get(path) as response:
                    self.assertEqual(response.headers["Cache-Control"], want)
                    self.assertEqual(response.headers["Content-Security-Policy"], "frame-ancestors 'self'")
        async with self.client.get("/assets/missing.js?v=1") as response:
            self.assertEqual(response.status, 404)
            self.assertNotIn("Cache-Control", response.headers)

    async def test_one_visitor_cannot_use_up_the_video_lookups(self):
        async def look(client):
            # An impossible id is refused before anything is sent to Bilibili.
            headers = {"X-Forwarded-For": f"203.0.113.9, {client}"}
            async with self.client.get("/bilibili/vod/bad/1", headers=headers) as response:
                return response.status
        results = [await look("198.51.100.1") for _ in range(LOOKUPS_PER_MINUTE + 5)]
        self.assertEqual(results[:LOOKUPS_PER_MINUTE], [404] * LOOKUPS_PER_MINUTE)
        self.assertEqual(results[-1], 429)
        self.assertEqual(await look("198.51.100.2"), 404)
        async with self.client.get("/healthz") as response:
            self.assertEqual(response.status, 200)


class InstallTests(unittest.TestCase):
    """Runs the installer with stand-ins for everything that needs root."""

    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.root, self.log = self.folder / "opt", self.folder / "calls"
        tools = self.folder / "bin"
        tools.mkdir()
        (self.folder / "units").mkdir()
        scripts = {
            "id": 'case "$1" in -u) echo 0;; *) echo imas-live;; esac',
            "chown": ":", "systemctl": f'echo "$*" >> "{self.log}"',
            # Drops the options and the clean environment, keeps the command.
            "runuser": 'while [ "$1" != -i ]; do shift; done; shift\n'
                       'while case "$1" in *=*) true;; *) false;; esac; do shift; done; exec "$@"',
            "install": 'args=(); while (( $# )); do case "$1" in -o) shift;; *) args+=("$1");; esac; shift; done\n'
                       'exec /usr/bin/install "${args[@]}"',
            # The trial server "runs" as a sleep. Health depends on the port asked.
            "curl": 'case "$*" in *":18744/"*) test ! -e "$FAIL_STAGE" && echo ok;; '
                    '*) test ! -e "$FAIL_LIVE" && echo ok;; esac',
            "python": f'''case "$*" in
  "-m venv "*) mkdir -p "$3/bin"; printf '#!/bin/sh\\ncase "$*" in *server.app*) exec sleep 30;; esac\\n' > "$3/bin/python"; chmod +x "$3/bin/python";;
  *) exec "{sys.executable}" "$@";; esac''',
        }
        for name, body in scripts.items():
            (tools / name).write_text("#!/bin/bash\n" + body + "\n")
            (tools / name).chmod(0o755)
        self.env = {
            "PATH": f"{tools}:/usr/bin:/bin", "IMAS_LIVE_ROOT": str(self.root), "IMAS_LIVE_UNIT_DIR": str(self.folder / "units"),
            "IMAS_LIVE_PYTHON": str(tools / "python"), "IMAS_LIVE_HEALTH_TIMEOUT": "2",
            "FAIL_STAGE": str(self.folder / "fail-stage"), "FAIL_LIVE": str(self.folder / "fail-live"),
        }

    def archive(self, version):
        source = self.folder / f"imas-live-{version}"
        for name in ("server/app.py", "index.html", "requirements.txt", "deploy/systemd/imas-live.service"):
            (source / name).parent.mkdir(parents=True, exist_ok=True)
            (source / name).write_text(version)
        target = self.folder / f"{source.name}.tar.gz"
        with tarfile.open(target, "w:gz") as packed:
            packed.add(source, source.name)
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        Path(f"{target}.sha256").write_text(f"{digest}  {target.name}\n")
        return target

    def install(self, archive):
        return subprocess.run(["bash", ROOT / "deploy/install-release.sh", archive], env=self.env,
                              capture_output=True, text=True, timeout=30)

    def running(self):
        link = self.root / "current"
        return Path(os.readlink(link)).name if link.is_symlink() else None

    def test_installs_updates_and_recovers(self):
        first = self.install(self.archive("1"))
        self.assertEqual(first.returncode, 0, first.stderr)
        self.assertEqual(self.running(), "imas-live-1")
        self.assertEqual((self.folder / "units/imas-live.service").read_text(), "1")
        self.assertIn("restart imas-live.service", self.log.read_text())

        Path(self.env["FAIL_STAGE"]).touch()
        self.log.write_text("")
        self.assertNotEqual(self.install(self.archive("2")).returncode, 0)
        self.assertEqual((self.running(), self.log.read_text()), ("imas-live-1", ""))
        self.assertFalse((self.root / "releases/imas-live-2").exists())
        Path(self.env["FAIL_STAGE"]).unlink()

        Path(self.env["FAIL_LIVE"]).touch()
        broken = self.install(self.archive("3"))
        self.assertNotEqual(broken.returncode, 0)
        self.assertIn("restoring imas-live-1", broken.stderr)
        self.assertEqual(self.running(), "imas-live-1")
        Path(self.env["FAIL_LIVE"]).unlink()

        self.assertEqual(self.install(self.archive("4")).returncode, 0)
        self.assertEqual(self.running(), "imas-live-4")
        self.assertTrue((self.root / "releases/imas-live-1").is_dir())

    def test_refuses_a_damaged_archive(self):
        archive = self.archive("1")
        archive.write_bytes(archive.read_bytes() + b"x")
        result = self.install(archive)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("checksum", result.stderr)
        self.assertFalse(self.root.exists())


if __name__ == "__main__":
    unittest.main()
