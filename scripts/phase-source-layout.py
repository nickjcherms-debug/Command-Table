#!/usr/bin/env python3
"""Translate Phase's original frontend paths before Git computes a sync patch."""

import argparse
import os
import posixpath
import re
import subprocess
import tempfile
from pathlib import Path

OLD_PAGES = "client/src/pages/"
MAGIC_ROUTES = "client/src/games/mtg/routes/"
PLATFORM_ROUTES = "client/src/platform/routes/"
PLATFORM_PAGES = {"AdminPage", "HubPage", "OpenDesktopPage"}
PREVIEW_ROUTES = {
    "digimon": {"DigimonPage.tsx", "DigimonDecksPage.tsx"},
    "lorcana": {"LorcanaPage.tsx"},
    "onepiece": {"OnePiecePage.tsx"},
}
RELATIVE_PATH = re.compile(
    r"""(?P<quote>['"])(?P<path>\.\.?/[\w@./-]+(?:\?[\w=&-]+)?)(?P=quote)"""
)
PAGE_FILENAME = re.compile(
    r"""(?P<quote>['"])(?P<prefix>client/src/|src/|)pages/(?P<tail>[\w./-]+\.(?:ts|tsx))(?P=quote)"""
)
REPOSITORY_PAGE_PATH = re.compile(r"\bclient/src/pages/[\w./-]+\.(?:tsx|ts)\b")


def destination(path):
    if path.startswith(OLD_PAGES):
        tail = path[len(OLD_PAGES):]
        page = posixpath.basename(tail).split(".", 1)[0]
        if page in PLATFORM_PAGES:
            return PLATFORM_ROUTES + tail
        return MAGIC_ROUTES + tail
    for game, files in PREVIEW_ROUTES.items():
        root = f"client/src/games/{game}/"
        if path.startswith(root) and path[len(root):] in files:
            return root + "routes/" + path[len(root):]
    return path


def source_with_new_paths(path, content):
    new_path = destination(path)
    old_folder = posixpath.dirname(path)
    new_folder = posixpath.dirname(new_path)

    def relative(match):
        specifier, separator, query = match["path"].partition("?")
        if specifier.endswith("/"):
            return match[0]
        original_target = posixpath.normpath(posixpath.join(old_folder, specifier))
        inferred_target = original_target
        # Older preview routes can be addressed with or without a TSX extension.
        if destination(original_target) == original_target and not posixpath.splitext(original_target)[1]:
            inferred_target += ".tsx"
        target = destination(inferred_target)
        if inferred_target != original_target:
            target = target.removesuffix(".tsx")
        if old_folder == new_folder and target == original_target:
            return match[0]
        relative_path = posixpath.relpath(target, new_folder or ".")
        if not relative_path.startswith("../") and relative_path != "..":
            relative_path = "./" + relative_path
        quote = match["quote"]
        return f"{quote}{relative_path}{separator}{query}{quote}"

    def page_filename(match):
        path = destination(OLD_PAGES + match["tail"])
        root = {"client/src/": "", "src/": "client/", "": "client/src/"}[match["prefix"]]
        quote = match["quote"]
        return quote + path.removeprefix(root) + quote

    content = RELATIVE_PATH.sub(relative, content)
    if path.startswith(("client/", "scripts/")):
        content = PAGE_FILENAME.sub(page_filename, content)
    return content


def git(*args, data=None, env=None):
    return subprocess.run(
        ["git", *args], input=data, env=env, stdout=subprocess.PIPE, check=True
    ).stdout


def paths(data):
    return [part.decode() for part in data.split(b"\0") if part]


def is_source(path):
    return path.startswith(("client/", "scripts/")) and Path(path).suffix in {".ts", ".tsx", ".js", ".mjs"}


def translated_blob(path, original):
    if is_source(path):
        text = source_with_new_paths(path, original.decode("utf-8"))
    elif b"client/src/pages/" in original and Path(path).suffix in {".md", ".rs", ".sh"}:
        text = original.decode("utf-8")
    else:
        return original
    return REPOSITORY_PAGE_PATH.sub(lambda match: destination(match[0]), text).encode("utf-8")


def sync_tree(revision, changed, index):
    entries = []
    destinations = set()
    for entry in paths(git("ls-tree", "-rz", revision)):
        metadata, source = entry.split("\t", 1)
        if source not in changed:
            continue
        mode, object_type, oid = metadata.split()
        target = destination(source)
        if target in destinations:
            raise ValueError(f"{revision}: multiple source paths map to {target}")
        destinations.add(target)
        if object_type == "blob" and mode in {"100644", "100755"} and (
            is_source(source) or Path(source).suffix in {".md", ".rs", ".sh"}
        ):
            original = git("cat-file", "blob", oid)
            translated = translated_blob(source, original)
            if original != translated:
                oid = git("hash-object", "-w", "--stdin", data=translated).decode().strip()
        entries.append(f"{mode} {oid}\t{target}\0")
    env = {**os.environ, "GIT_INDEX_FILE": str(index)}
    git("update-index", "-z", "--index-info", data="".join(entries).encode(), env=env)
    return git("write-tree", env=env).decode().strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    parser.add_argument("head")
    args = parser.parse_args()
    changed = set(paths(git("diff", "--name-only", "--no-renames", "-z", args.base, args.head)))
    with tempfile.TemporaryDirectory(prefix="phase-layout-") as directory:
        for name, revision in (("base", args.base), ("head", args.head)):
            print(sync_tree(revision, changed, Path(directory) / name))


if __name__ == "__main__":
    main()
