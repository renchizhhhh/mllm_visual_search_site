#!/usr/bin/env python3
"""
Compute human reference values for the website from the trial-level CSV.

The script intentionally reads the source CSV in-place and prints aggregate
JavaScript only; it does not copy participant-level data into the site.

Usage:
    python3 scripts/calc_human_refs.py /path/to/all_participant_data_with_general.csv
"""
import argparse
import csv
import re
from collections import defaultdict
from pathlib import Path


CATEGORY_RE = re.compile(r"(2d|3d)_lv([1-9])", re.I)


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("csv_path", type=Path)
    return parser.parse_args()


def main():
    args = parse_args()
    cells = defaultdict(list)

    with args.csv_path.open(newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            category = row["category"]
            if "practice" in category.lower():
                continue

            match = CATEGORY_RE.search(category)
            if not match:
                continue

            try:
                rt = float(row["response_time"])
            except ValueError:
                continue

            if rt < 150 or rt > 20000:
                continue

            dim = match.group(1).upper()
            cond = "C" + match.group(2)
            correct = row["correct"].strip().lower() == "true"
            cells[(dim, cond)].append((rt, correct))

    print("const HUMAN_REF = {")
    for dim in ("2D", "3D"):
        print(f'  "{dim}": {{')
        for i in range(1, 10):
            cond = f"C{i}"
            values = cells[(dim, cond)]
            if not values:
                raise SystemExit(f"missing values for {dim} {cond}")
            mean_rt = sum(rt for rt, _ in values) / len(values)
            err = 100 * sum(not correct for _, correct in values) / len(values)
            comma = "," if i < 9 else ""
            print(
                f"    {cond}: {{ humanRT: {mean_rt:.1f}, "
                f"humanErr: {err:.2f}, n: {len(values)} }}{comma}"
            )
        print("  }" + ("," if dim == "2D" else ""))
    print("};")


if __name__ == "__main__":
    main()
