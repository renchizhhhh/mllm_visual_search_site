# Human-like attention? — project website

Static site (no build step, no backend) for the paper *Human-like attention? A
psychophysical comparison of visual search in humans and MLLMs*. Includes a
live pop-out demo, a self-run version of the experiment, and dataset/benchmark
documentation.

## Files

```
index.html          page + experiment shell
styles.css          styles (includes the viewport-fit stimulus stage)
app.js              stimulus generator, image sources, experiment runner
build_manifest.py   indexes your real dataset into data/manifest.json
scripts/
  calc_human_refs.py prints aggregate human RT/error references from the
                    external participant CSV; it does not copy raw data
data/
  manifest.json     index of the hosted stimulus subset (generated)
  images/           504-image subset: {2D,3D}/level{1..9}, versions v1–v2
                    of every condition × set size × present/absent cell (~42 MB)
assets/figures/     result figures from the paper (embedded in Findings)
```

The hosted subset was copied from the full dataset
(`CLEVR_Stack/Dataset/{2D,3D}_compressed/`) — versions 1–2 of 25. The full
6,300-image set (~517 MB) is intentionally *not* in the repo to keep it
Pages-friendly; regenerate a different subset by copying other versions in
and re-running `build_manifest.py data/images`.

## Publish on GitHub Pages

The site is fully static — no build step:

1. Create a repo and push the contents of this folder to its root
   (or to a `docs/` folder).
2. Repo → Settings → Pages → Source: *Deploy from a branch* →
   branch `main`, folder `/` (root) (or `/docs`).
3. The site is live at `https://<user>.github.io/<repo>/` a minute later.
   All asset paths are relative, so project pages and user pages both work.

The `data/images` subset is ~42 MB / 504 files — well inside GitHub's
limits, but the first push takes a moment.

## Run locally

Any static server works (needed for `fetch()` of the manifest):

```
python -m http.server 8000
# open http://localhost:8000
```

A server is required: the site `fetch()`es `data/manifest.json`, which
browsers block from `file://`. Opened from disk, the experiment is
unavailable and the hero falls back to a synthetic 2D demo.

## Changing the hosted images

1. Copy or symlink images into `data/images/` (any internal structure).
2. `python build_manifest.py data/images`

The script infers `dimension / condition / set size / present / version`
from filenames (both `2D_level7/...` and `c7`-token schemes work; see the
docstring of `build_manifest.py`) and lists unparseable files so you can
tweak the regex. The hero demo, the stimuli-overview grid, and the
experiment all read from `data/`.

Note: the stimuli-overview grid hardcodes
`data/images/{2D,3D}/level{1..9}/shapes_n64_targetpresent_v1.jpg`
(see `drawConditionsGrid()` in `app.js`) — keep those files if you
change the subset.

## Why the image now always fits the screen

The stimulus stage is a fixed 16:9 box sized by *both* viewport axes:

```css
width: min(96vw, calc((100dvh - var(--exp-chrome)) * 16 / 9));
```

`--exp-chrome` is the height reserved for the progress bar, instruction line
and response buttons. Whichever axis is the binding constraint, the entire
1920×1080 image is contained (`object-fit: contain`), so nothing is ever
cropped — including on phones, where `100dvh` accounts for the collapsing
URL bar. A fullscreen mode is available for cleaner measurement.

## Notes on the self-test

- Trial flow matches the study: 1000 ms fixation → stimulus → `A`/`P`
  keypress (or on-screen buttons). Optional correctness feedback is available
  for demos but is off by default. Images are preloaded during
  the fixation so RT starts exactly at stimulus onset.
- Results are computed per condition (mean RT, present/absent RT split,
  error rate) and compared with human reference means hardcoded in `app.js`.
  Regenerate them with:
  `python3 scripts/calc_human_refs.py /path/to/all_participant_data_with_general.csv`.
- "Download my trials (CSV)" exports raw trial data; nothing is sent to a
  server.
- 3D trials require real images (hosted or local folder); the synthetic
  fallback only generates the 2D branch per Appendix A specs.

## Before publishing

- Point the **PDF** and **Code & dataset** buttons (`#pdf-link`,
  `#repo-link` in `index.html`) at the real URLs.
- Refresh `HUMAN_REF` in `app.js` with `scripts/calc_human_refs.py` if the
  participant data or filtering rule changes.
