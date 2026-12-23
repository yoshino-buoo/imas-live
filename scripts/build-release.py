#!/usr/bin/env python3
"""Pack what a public server needs, and nothing else, into one archive.

    .venv/bin/python scripts/build-release.py --site-url https://live.example.com

Tests, performance sources and anything git ignores are left out. Imported
character models are ignored by git too; add them with --with-models.
With --macos the archive also holds this project's own Python and packages, so
a Mac with Apple silicon needs nothing else installed.
"""

import argparse
import gzip
import hashlib
import io
import re
import subprocess
import tarfile
from datetime import date
from html import escape
from importlib.metadata import distributions
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
FOLDERS = ("assets/", "server/", "deploy/")
FILES = ("index.html", "music/playlist.js", "requirements.txt")
MODELS = "assets/local-models/"


def listed(*options):
    names = subprocess.run(
        ["git", "ls-files", "-z", *options], cwd=ROOT, check=True, capture_output=True, text=True,
    ).stdout.split("\0")
    return {name for name in names if name}


def release_files(with_models=False):
    names = listed("--cached", "--others", "--exclude-standard")
    chosen = {name for name in names if name in FILES or name.startswith(FOLDERS)}
    chosen = {name for name in chosen if not name.startswith(MODELS)}
    if with_models:
        models = {path.relative_to(ROOT).as_posix() for path in (ROOT / MODELS).rglob("*") if path.is_file()}
        if MODELS + "index.json" not in models:
            raise SystemExit("There are no imported models to include")
        chosen |= {name for name in models if not PurePosixPath(name).name.startswith(".")}
    # Deleted files stay in git's list until the deletion is committed.
    files = {name: ROOT / name for name in sorted(chosen) if (ROOT / name).is_file()}
    for path in files.values():
        if path.is_symlink():
            raise SystemExit(f"Refusing to pack a link: {path.relative_to(ROOT)}")
    return files


def site_url(value):
    url = urlsplit(value)
    if url.scheme != "https" or not url.hostname or url.path.strip("/") or url.query or url.fragment or url.username:
        raise argparse.ArgumentTypeError("use an address such as https://live.example.com")
    return f"https://{url.netloc}/"


def with_address(page, url):
    """Give search engines and link previews the public address."""
    tags = (f'<link rel="canonical" href="{escape(url)}">\n'
            f'<meta property="og:url" content="{escape(url)}">\n'
            f'<meta property="og:image" content="{escape(url)}assets/icon-192.png">\n')
    marker = '<meta property="og:type"'
    if page.count(marker) != 1 or 'rel="canonical"' in page:
        raise SystemExit("index.html no longer has the expected place for the site address")
    return page.replace(marker, tags + marker)


def missing_files(page, names):
    """Local files the page asks for that would not be in the archive."""
    wanted = re.findall(r'(?:src|href)="\./([^"?#]+)', page)
    return sorted(set(wanted) - set(names))


def macos_runtime():
    """The relocatable Python in .python and exactly the pinned packages."""
    pythons = [path for path in (ROOT / ".python").glob("cpython-3.12.*-macos-aarch64-none") if not path.is_symlink()]
    sites = list((ROOT / ".venv/lib").glob("python3.12/site-packages"))
    if len(pythons) != 1 or len(sites) != 1:
        raise SystemExit("--macos needs the project's own Python 3.12 for Apple silicon in .python and .venv")
    home, site = pythons[0], sites[0]
    contents = {"python/bin/python3.12": (home / "bin/python3.12").read_bytes()}
    contents["python/lib/libpython3.12.dylib"] = (home / "lib/libpython3.12.dylib").read_bytes()
    unused = {"__pycache__", "site-packages", "ensurepip", "idlelib", "lib2to3", "tkinter", "turtledemo", "test", "pydoc_data"}
    library = home / "lib/python3.12"
    for path in sorted(library.rglob("*")):
        inside = path.relative_to(library)
        if path.is_file() and not unused & set(inside.parts) and not path.name.startswith("_tkinter"):
            contents[f"python/lib/python3.12/{inside.as_posix()}"] = path.read_bytes()

    installed = {re.sub(r"[-_.]+", "-", item.metadata["Name"]).lower(): item for item in distributions(path=[str(site)])}
    for pin in (ROOT / "requirements.txt").read_text(encoding="utf-8").split():
        name, _, version = pin.partition("==")
        item = installed.get(re.sub(r"[-_.]+", "-", name).lower())
        if item is None or item.version != version:
            raise SystemExit(f".venv does not hold {pin}")
        for file in item.files:
            path = Path(file.locate()).resolve()
            if path.is_relative_to(site.resolve()) and path.is_file() and "__pycache__" not in path.parts:
                contents[f"packages/{path.relative_to(site.resolve()).as_posix()}"] = path.read_bytes()
    return contents


def build(output, version, url=None, with_models=False, macos=False):
    if not re.fullmatch(r"[0-9A-Za-z][0-9A-Za-z.-]*", version):
        raise SystemExit("A version may hold letters, digits, dots and hyphens")
    files = release_files(with_models)
    contents = {name: path.read_bytes() for name, path in files.items()}
    page = contents["index.html"].decode("utf-8")
    if missing := missing_files(page, contents):
        raise SystemExit("Missing from the release: " + ", ".join(missing))
    if url:
        contents["index.html"] = with_address(page, url).encode("utf-8")

    if macos:
        contents |= macos_runtime()
    name = f"imas-live-{version}" + ("-macos-arm64" if macos else "")
    packed = io.BytesIO()
    # Fixed times and owners: the same files always make the same archive.
    with gzip.GzipFile(fileobj=packed, mode="wb", mtime=0) as stream, tarfile.open(fileobj=stream, mode="w") as archive:
        for path, data in contents.items():
            entry = tarfile.TarInfo(f"{name}/{path}")
            entry.size = len(data)
            entry.mode = 0o755 if path.endswith((".sh", "/bin/python3.12")) else 0o644
            archive.addfile(entry, io.BytesIO(data))
    output.mkdir(parents=True, exist_ok=True)
    target = output / f"{name}.tar.gz"
    target.write_bytes(packed.getvalue())
    digest = hashlib.sha256(packed.getvalue()).hexdigest()
    target.with_name(target.name + ".sha256").write_text(f"{digest}  {target.name}\n", encoding="ascii")
    return target, contents


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--site-url", type=site_url, help="public address, for search engines and link previews")
    parser.add_argument("--version", default=date.today().strftime("%Y.%m.%d"))
    parser.add_argument("--with-models", action="store_true", help="include assets/local-models")
    parser.add_argument("--macos", action="store_true", help="make a self-contained archive for a Mac with Apple silicon")
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    target, contents = build(args.output, args.version, args.site_url, args.with_models, args.macos)
    print(f"{target}  {target.stat().st_size / 1e6:.1f} MB, {len(contents)} files")
    print("Character models:", "included" if args.with_models else "left out")
    if not args.site_url:
        print("No --site-url: the page has no public address for search engines and link previews")


if __name__ == "__main__":
    main()
