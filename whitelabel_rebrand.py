#!/usr/bin/env python3
"""
White-label rebrand for a clone of NousResearch/hermes-agent (MIT).

Usage (run from anywhere):
  python3 rebrand.py /path/to/hermes-agent                # dry run: report only
  python3 rebrand.py /path/to/hermes-agent --apply        # make the changes

Optional flags:
  --name "Tavishi Agent"   product name
  --slug tavishi           CLI command, config dir (~/.tavishi), module prefix
  --company "Tavishi Tech"
  --site tavishi.tech
  --repo tarun8600/tavishi-agent   your GitHub fork (installer/update URLs)

What it does NOT touch (on purpose):
  * LICENSE / NOTICE / COPYING files: MIT requires keeping the original
    copyright notice. Keep it.
  * Hermes LLM model names (Hermes-3, Hermes-4, NousResearch/Hermes-...):
    those are real model IDs; renaming them breaks model calls.
  * Facebook's Hermes JS engine packages (hermes-parser, hermes-estree...).
  * Nous Portal / Nous API endpoints: listed in the report for you to
    decide (remove the provider, or keep it as one option).
Images (banner, logos, icons) are listed so you can replace them by hand.
"""
import argparse
import os
import re
import subprocess
import sys

SKIP_DIRS = {".git", ".github", "node_modules", ".venv", "venv", "__pycache__", "dist",
             "build", ".next", ".pytest_cache", ".mypy_cache"}
KEEP_FILES = re.compile(r"^(LICENSE|LICENCE|NOTICE|COPYING)(\..*)?$", re.I)
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".icns", ".webp"}

# Strings that contain "hermes"/"nous" but must never change.
PROTECT = [
    r"\bhermes-(parser|estree|engine|profile-transformer|eslint)\b",  # FB JS engine
    r"NousResearch/(Hermes|Nous|DeepHermes)[\w.\-]*",               # HF model repos
    r"\b(Deep)?Hermes[- ]?\d[\w.\-]*",                                # Hermes-3, Hermes 4
    r"\b(deep)?hermes-?\d[\w.\-]*",                                   # hermes-3-llama...
    r"[\w.\-]*\.nousresearch\.com\S*",                                # api./portal. subdomains
]
FLAG = re.compile(r"nous\s*portal|portal\.nousresearch|inference-api\.nousresearch|"
                  r"api\.nousresearch|NOUS_API", re.I)


def build_rules(a):
    slug, Slug, SLUG = a.slug.lower(), a.slug.capitalize(), a.slug.upper()
    owner, repo = a.repo.split("/")
    return [
        (r"NousResearch/hermes-agent", f"{owner}/{repo}"),
        (r"nousresearch/hermes-agent", f"{owner.lower()}/{repo}"),
        (r"https?://(www\.)?nousresearch\.com", f"https://{a.site}"),
        (r"Nous Research", a.company),
        (r"Hermes Agent", a.name),
        (r"Hermes Desktop", f"{Slug} Desktop"),
        (r"hermes-agent", repo),
        (r"HERMES", SLUG),
        (r"Hermes", Slug),
        (r"hermes", slug),
    ]


def is_text(path):
    try:
        with open(path, "rb") as f:
            chunk = f.read(8192)
        if b"\0" in chunk:
            return False
        chunk.decode("utf-8")
        return True
    except (UnicodeDecodeError, OSError):
        return False


def mask(text):
    saved = []
    def keep(m):
        saved.append(m.group(0))
        return f"\x00KEEP{len(saved) - 1}\x00"
    for p in PROTECT:
        text = re.sub(p, keep, text)
    return text, saved


def unmask(text, saved):
    return re.sub(r"\x00KEEP(\d+)\x00", lambda m: saved[int(m.group(1))], text)


def rewrite(text, rules):
    text, saved = mask(text)
    count = 0
    for pat, rep in rules:
        text, n = re.subn(pat, rep, text)
        count += n
    return unmask(text, saved), count


def walk(root):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            yield os.path.join(dirpath, fn)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("root")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--name", default="Tavishi Agent")
    ap.add_argument("--slug", default="tavishi")
    ap.add_argument("--company", default="Tavishi Tech")
    ap.add_argument("--site", default="tavishi.tech")
    ap.add_argument("--repo", default="tavishi-web/tavishi-agent")
    a = ap.parse_args()
    root = os.path.abspath(a.root)
    if not os.path.isdir(root):
        sys.exit(f"Not a folder: {root}")
    rules = build_rules(a)

    edited, total, images, flagged, kept = [], 0, [], [], []
    for path in walk(root):
        rel = os.path.relpath(path, root)
        base = os.path.basename(path)
        if KEEP_FILES.match(base) or base == "whitelabel_rebrand.py":
            kept.append(rel)
            continue
        if os.path.splitext(base)[1].lower() in IMAGE_EXT and \
                re.search(r"hermes|nous|banner|logo|icon", rel, re.I):
            images.append(rel)
        if not is_text(path):
            continue
        with open(path, encoding="utf-8") as f:
            old = f.read()
        for i, line in enumerate(old.splitlines(), 1):
            if FLAG.search(line):
                flagged.append(f"{rel}:{i}: {line.strip()[:120]}")
        new, n = rewrite(old, rules)
        if n:
            edited.append((rel, n))
            total += n
            if a.apply:
                with open(path, "w", encoding="utf-8") as f:
                    f.write(new)

    # Rename files and folders whose names contain hermes (deepest first).
    renames = []
    for dirpath, dirnames, filenames in os.walk(root, topdown=False):
        if any(part in SKIP_DIRS for part in os.path.relpath(dirpath, root).split(os.sep)):
            continue
        for name in filenames + dirnames:
            if name in SKIP_DIRS or KEEP_FILES.match(name) or name == "whitelabel_rebrand.py":
                continue
            new_name, n = rewrite(name, rules)
            if n and new_name != name:
                renames.append((os.path.join(dirpath, name), os.path.join(dirpath, new_name)))
    if a.apply:
        use_git = os.path.isdir(os.path.join(root, ".git"))
        for src, dst in renames:
            if use_git:
                r = subprocess.run(["git", "mv", src, dst], cwd=root, capture_output=True)
                if r.returncode == 0:
                    continue
            os.rename(src, dst)

    mode = "APPLIED" if a.apply else "DRY RUN (nothing changed; add --apply)"
    print(f"\n=== White-label report: {mode} ===")
    print(f"Brand: {a.name} | command: {a.slug} | config dir: ~/.{a.slug} | repo: {a.repo}")
    print(f"\nText replacements: {total} in {len(edited)} files")
    for rel, n in sorted(edited, key=lambda x: -x[1])[:25]:
        print(f"  {n:5d}  {rel}")
    if len(edited) > 25:
        print(f"  ... and {len(edited) - 25} more files")
    print(f"\nRenamed paths: {len(renames)}")
    for src, dst in renames[:25]:
        print(f"  {os.path.relpath(src, root)} -> {os.path.basename(dst)}")
    print(f"\nKept untouched (MIT notice, keep these): {', '.join(kept) or 'none found'}")
    print(f"\nReplace these images by hand ({len(images)}):")
    for i in images:
        print(f"  {i}")
    print(f"\nDecide on Nous Portal / Nous API mentions ({len(flagged)}):")
    for line in flagged[:40]:
        print(f"  {line}")
    if len(flagged) > 40:
        print(f"  ... and {len(flagged) - 40} more")
    print("\nNext: run the tests (pytest, pnpm test), then grep -ri 'hermes\\|nous' to review leftovers.")


if __name__ == "__main__":
    main()
