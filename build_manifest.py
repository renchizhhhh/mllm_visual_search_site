#!/usr/bin/env python3
"""
build_manifest.py — index the visual-search dataset for the website.

Usage:
    python build_manifest.py path/to/dataset [--out data/manifest.json]

Scans the folder recursively, infers (dimension, condition, set size,
presence, version) from each image's relative path, and writes a manifest
the website reads. Paths in the manifest are relative to the site's data/
directory, so the simplest layout is:

    site/
      index.html  app.js  styles.css
      data/
        manifest.json
        images/            <- your dataset (any internal structure)

Filename conventions understood out of the box (case-insensitive):
    2D/C7/ss128_present_v03.png
    images/c9_3d_set256_absent_12.png
    3d/C4/n64/target1_v7.jpg
Anything using tokens 2d|3d, c1..c9, ss|set|size|n + {4,8,...,256},
present|absent|target1|target0|tp|ta, and v<NN> will parse.
If your generator uses a different scheme, adjust the regexes in
parse_path() below (they mirror parsePath() in app.js).
"""
import argparse, json, re, sys
from pathlib import Path

SET_SIZES = {4, 8, 16, 32, 64, 128, 256}
IMG_EXT = {".png", ".jpg", ".jpeg", ".webp"}

def parse_path(rel: str):
    p = rel.lower().replace("\\", "/")
    meta = {}
    m = re.search(r"(^|[/_\-.])(2d|3d)([/_\-.]|$)", p)
    if m: meta["dim"] = m.group(2).upper()
    m = re.search(r"(^|[/_\-.])c([1-9])([/_\-.]|$)", p)
    if m: meta["cond"] = "C" + m.group(2)
    else:
        m = re.search(r"level[_\-]?([1-9])(?!\d)", p)
        if m: meta["cond"] = "C" + m.group(1)
    m = re.search(r"(?:ss|setsize|set|size|n)[_\-]?(\d+)(?!\d)", p)
    if m and int(m.group(1)) in SET_SIZES:
        meta["set_size"] = int(m.group(1))
    else:
        m = re.search(r"(^|[/_\-.])(4|8|16|32|64|128|256)([/_\-.])", p)
        if m: meta["set_size"] = int(m.group(2))
    if re.search(r"present|target1|_p1\b|(^|[/_\-.])tp([/_\-.]|$)", p):
        meta["present"] = True
    elif re.search(r"absent|target0|_p0\b|(^|[/_\-.])ta([/_\-.]|$)", p):
        meta["present"] = False
    m = re.search(r"(?:^|[/_\-.])v(?:er(?:sion)?)?[_\-]?(\d{1,2})(?!\d)", p)
    if m: meta["version"] = int(m.group(1))
    return meta

REQUIRED = ("dim", "cond", "set_size", "present")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dataset", type=Path, help="root folder of the image dataset")
    ap.add_argument("--out", type=Path, default=Path("data/manifest.json"))
    ap.add_argument("--base", default=None,
                    help="path prefix stored in the manifest (default: dataset folder "
                         "relative to the manifest's parent, e.g. images/)")
    args = ap.parse_args()

    root = args.dataset.resolve()
    if not root.is_dir():
        sys.exit(f"error: {root} is not a directory")

    out = args.out.resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        base = args.base if args.base is not None else str(root.relative_to(out.parent))
    except ValueError:
        base = args.base or root.name
        print(f"note: dataset is outside {out.parent}; using base prefix '{base}'. "
              f"Move or symlink the dataset into the site's data/ folder before hosting.")

    images, skipped = [], []
    for f in sorted(root.rglob("*")):
        if f.suffix.lower() not in IMG_EXT:
            continue
        rel = f.relative_to(root).as_posix()
        meta = parse_path(rel)
        if all(k in meta for k in REQUIRED):
            meta["path"] = f"{base}/{rel}".lstrip("/")
            images.append(meta)
        else:
            skipped.append((rel, [k for k in REQUIRED if k not in meta]))

    manifest = {"version": 1, "n_images": len(images), "images": images}
    out.write_text(json.dumps(manifest, indent=1))
    print(f"wrote {out} — {len(images)} images indexed")

    if skipped:
        print(f"\n{len(skipped)} files could NOT be parsed (first 20):")
        for rel, missing in skipped[:20]:
            print(f"  {rel}   missing: {', '.join(missing)}")
        print("adjust the regexes in parse_path() if needed (and mirror the change "
              "in parsePath() inside app.js for the local-folder picker).")

    # small sanity summary
    from collections import Counter
    c = Counter((m["dim"], m["cond"]) for m in images)
    if c:
        print("\ncoverage (dim, condition -> images):")
        for k in sorted(c): print(f"  {k[0]} {k[1]}: {c[k]}")

if __name__ == "__main__":
    main()
