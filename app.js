/* ==========================================================================
   Human-like attention? — site logic
   - Synthetic 2D stimulus generator (specs from Appendix A of the paper)
   - Image source: hosted dataset subset (data/manifest.json); synthetic 2D fallback for the hero
   - Experiment runner (fixation -> stimulus -> A/P response -> optional feedback)
   - Results vs. approximate paper reference values, CSV export
   ========================================================================== */
"use strict";

/* --------------------------------------------------------------------------
 * 1. Stimulus specification (Appendix A, 2D branch)
 * ------------------------------------------------------------------------ */
const SPEC = {
  W: 1920, H: 1080,
  marginY: 92, marginX: 204,
  circleR: 28, squareSide: 49,
  yellow: "rgb(255,255,0)", blue: "rgb(0,0,180)",
  textureDark: "rgb(38,38,0)",
  bg: "#8e8e8e",
};

// item: {shape:'square'|'circle', color:'yellow'|'blue', material:'solid'|'textured'}
const T = { shape: "square", color: "yellow", material: "solid" }; // target

const CONDITIONS = {
  C1: { label: "F_ColorShape", distractors: [{ shape: "circle", color: "blue", material: "solid" }] },
  C2: { label: "F_Color",      distractors: [{ shape: "square", color: "blue", material: "solid" }] },
  C3: { label: "F_Shape",      distractors: [{ shape: "circle", color: "yellow", material: "solid" }] },
  C4: { label: "F_Material",   distractors: [{ shape: "square", color: "yellow", material: "textured" }] },
  C5: { label: "F_Color_Het",  distractors: [
        { shape: "square", color: "blue", material: "solid" },
        { shape: "circle", color: "blue", material: "solid" }] },
  C6: { label: "F_Shape_Het",  distractors: [
        { shape: "circle", color: "yellow", material: "solid" },
        { shape: "circle", color: "blue", material: "solid" }] },
  C7: { label: "C_ColorShape", distractors: [
        { shape: "circle", color: "yellow", material: "solid" },
        { shape: "square", color: "blue", material: "solid" }] },
  C8: { label: "C_ColorShape_Het", distractors: [
        { shape: "square", color: "blue", material: "solid" },
        { shape: "circle", color: "yellow", material: "solid" },
        { shape: "circle", color: "blue", material: "solid" }] },
  C9: { label: "C_ColorShapeMaterial", distractors: [
        { shape: "square", color: "blue", material: "solid" },
        { shape: "circle", color: "yellow", material: "solid" },
        { shape: "square", color: "yellow", material: "textured" }] },
};

/* Human references computed from all_participant_data_with_general.csv via
   scripts/calc_human_refs.py. Practice rows are excluded, and RTs outside
   150-20,000 ms are removed according to the paper's analysis procedure. */
const HUMAN_REF = {
  "2D": {
    C1: { humanRT: 781.3, humanErr: 1.76, n: 8726 },
    C2: { humanRT: 796.8, humanErr: 1.84, n: 8701 },
    C3: { humanRT: 1337.6, humanErr: 2.54, n: 8704 },
    C4: { humanRT: 1540.9, humanErr: 6.75, n: 8726 },
    C5: { humanRT: 802.9, humanErr: 1.84, n: 8712 },
    C6: { humanRT: 1268.6, humanErr: 2.69, n: 8711 },
    C7: { humanRT: 1692.5, humanErr: 9.37, n: 8734 },
    C8: { humanRT: 1565.8, humanErr: 6.19, n: 8721 },
    C9: { humanRT: 2227.3, humanErr: 12.99, n: 8721 }
  },
  "3D": {
    C1: { humanRT: 831.1, humanErr: 1.72, n: 8737 },
    C2: { humanRT: 856.3, humanErr: 1.73, n: 8739 },
    C3: { humanRT: 1561.2, humanErr: 4.55, n: 8734 },
    C4: { humanRT: 1836.6, humanErr: 8.31, n: 8724 },
    C5: { humanRT: 859.8, humanErr: 1.63, n: 8735 },
    C6: { humanRT: 1509.2, humanErr: 4.42, n: 8734 },
    C7: { humanRT: 1907.8, humanErr: 8.34, n: 8733 },
    C8: { humanRT: 1758.7, humanErr: 5.51, n: 8734 },
    C9: { humanRT: 2420.8, humanErr: 12.08, n: 8716 }
  }
};

/* Approximate model references read from Figure 5 for lightweight comparison. */
const MLLM_REF = {
  C1: 0.5,
  C2: 0.5,
  C3: 1.5,
  C4: 10.0,
  C5: 0.5,
  C6: 0.8,
  C7: 11.0,
  C8: 22.0,
  C9: 19.5,
};

/* --------------------------------------------------------------------------
 * 2. Synthetic 2D generator (canvas)
 * ------------------------------------------------------------------------ */
function bboxOf(item) {
  const s = item.shape === "square" ? SPEC.squareSide : SPEC.circleR * 2;
  return s;
}
function overlaps(a, b, pad = 8) {
  return Math.abs(a.x - b.x) < (a.s + b.s) / 2 + pad &&
         Math.abs(a.y - b.y) < (a.s + b.s) / 2 + pad;
}
function placeItems(items, rng) {
  const placed = [];
  for (const item of items) {
    const s = bboxOf(item);
    let ok = false;
    for (let tries = 0; tries < 4000 && !ok; tries++) {
      const x = SPEC.marginX + s / 2 + rng() * (SPEC.W - 2 * SPEC.marginX - s);
      const y = SPEC.marginY + s / 2 + rng() * (SPEC.H - 2 * SPEC.marginY - s);
      const cand = { ...item, x, y, s };
      if (!placed.some(p => overlaps(p, cand))) { placed.push(cand); ok = true; }
    }
    if (!ok) return null; // too dense; caller retries with fresh layout
  }
  return placed;
}
function drawTexture(ctx, item) {
  // Gaussian-noise texture on ~1/6 of the surface, perceived as darker yellow
  const s = item.s, n = Math.round((s * s) / 6 / 9);
  ctx.fillStyle = SPEC.textureDark;
  for (let i = 0; i < n; i++) {
    const px = item.x - s / 2 + Math.random() * (s - 3);
    const py = item.y - s / 2 + Math.random() * (s - 3);
    if (item.shape === "circle") {
      const dx = px - item.x, dy = py - item.y;
      if (dx * dx + dy * dy > (s / 2 - 3) ** 2) continue;
    }
    ctx.fillRect(px, py, 3, 3);
  }
}
function renderStimulus(canvas, cond, setSize, present, seedRng = Math.random) {
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = SPEC.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(canvas.width / SPEC.W, canvas.height / SPEC.H);

  const dTypes = CONDITIONS[cond].distractors;
  const nDist = present ? setSize - 1 : setSize;
  const items = present ? [{ ...T }] : [];
  for (let i = 0; i < nDist; i++) items.push({ ...dTypes[i % dTypes.length] });

  let placed = null;
  for (let attempt = 0; attempt < 5 && !placed; attempt++) placed = placeItems(items, seedRng);
  if (!placed) placed = placeItems(items.slice(0, Math.floor(items.length * 0.9)), seedRng) || [];

  for (const it of placed) {
    ctx.fillStyle = it.color === "yellow" ? SPEC.yellow : SPEC.blue;
    if (it.shape === "square") {
      ctx.fillRect(it.x - it.s / 2, it.y - it.s / 2, it.s, it.s);
    } else {
      ctx.beginPath(); ctx.arc(it.x, it.y, it.s / 2, 0, Math.PI * 2); ctx.fill();
    }
    if (it.material === "textured") drawTexture(ctx, it);
  }
  ctx.restore();
}

/* --------------------------------------------------------------------------
 * 3. Image sources
 *    Each source implements: ready(): Promise, has(q): bool,
 *    load(q, imgEl, canvasEl): Promise<'img'|'canvas'>
 *    where q = {dim, cond, setSize, present, version}
 * ------------------------------------------------------------------------ */
const keyOf = q => `${q.dim}|${q.cond}|${q.setSize}|${q.present ? 1 : 0}`;

class IndexedSource {
  constructor() { this.index = new Map(); this.count = 0; }
  add(meta, urlOrGetter) {
    if (meta.dim == null || meta.cond == null || meta.setSize == null || meta.present == null) return false;
    const k = keyOf(meta);
    if (!this.index.has(k)) this.index.set(k, []);
    this.index.get(k).push(urlOrGetter);
    this.count++;
    return true;
  }
  has(q) { const v = this.index.get(keyOf(q)); return !!(v && v.length); }
  pickUrl(q) {
    const v = this.index.get(keyOf(q));
    return v[Math.floor(Math.random() * v.length)];
  }
  async load(q, imgEl, canvasEl) {
    let src = this.pickUrl(q);
    if (typeof src === "function") src = await src();
    await new Promise((res, rej) => {
      imgEl.onload = res; imgEl.onerror = rej; imgEl.src = src;
    });
    return "img";
  }
}

class ManifestSource extends IndexedSource {
  async ready() {
    const resp = await fetch("data/manifest.json");
    if (!resp.ok) throw new Error("no manifest");
    const manifest = await resp.json();
    for (const e of manifest.images || []) {
      this.add({ dim: e.dim, cond: e.cond, setSize: e.set_size, present: !!e.present, version: e.version },
               "data/" + e.path.replace(/^\/+/, ""));
    }
    if (this.count === 0) throw new Error("manifest empty");
  }
}

/* --------------------------------------------------------------------------
 * 4. Hero demo + condition previews (real dataset images)
 *    Hero cycles one target-present image per dim × condition (n >= 64).
 *    Falls back to the synthetic 2D generator when the manifest is
 *    unreachable (e.g. opening index.html from file://).
 * ------------------------------------------------------------------------ */
(async function initHero() {
  const img = document.getElementById("hero-img");
  const canvas = document.getElementById("hero-canvas");
  const tag = document.getElementById("hero-tag");
  if (!img || !canvas) return;

  let pool = [];
  try {
    const resp = await fetch("data/manifest.json");
    if (!resp.ok) throw new Error("no manifest");
    const manifest = await resp.json();
    for (const dim of ["2D", "3D"]) for (const cond of Object.keys(CONDITIONS)) {
      const cell = (manifest.images || []).filter(e =>
        e.dim === dim && e.cond === cond && e.present && e.set_size >= 64);
      if (cell.length) pool.push(cell[Math.floor(Math.random() * cell.length)]);
    }
    // Fisher–Yates: random order, but every condition appears once per cycle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  } catch { pool = []; }

  let i = -1;
  function show() {
    if (!pool.length) { // synthetic fallback
      canvas.hidden = false; img.hidden = true; tag.hidden = true;
      renderStimulus(canvas, "C1", 48, true);
      return;
    }
    i = (i + 1) % pool.length;
    const e = pool[i];
    img.src = "data/" + e.path;
    img.hidden = false; canvas.hidden = true;
    tag.textContent = `${e.dim} · ${e.cond} ${CONDITIONS[e.cond].label} · ${e.set_size} items`;
    tag.hidden = false;
  }
  show();
  document.getElementById("hero-shuffle")?.addEventListener("click", show);
  img.addEventListener("click", show);
  canvas.addEventListener("click", show);
})();

/* Stimuli overview: matched 2D (top) and 3D (bottom) example per condition */
(function drawConditionsGrid() {
  const grid = document.getElementById("conditions-grid");
  if (!grid) return;
  for (const cond of Object.keys(CONDITIONS)) {
    const fig = document.createElement("figure");
    for (const dim of ["2D", "3D"]) {
      const img = document.createElement("img");
      img.src = `data/images/${dim}/level${cond.slice(1)}/shapes_n64_targetpresent_v1.jpg`;
      img.alt = `${cond} example stimulus (${dim}, 64 items, target present)`;
      img.loading = "lazy";
      fig.appendChild(img);
    }
    const cap = document.createElement("figcaption");
    cap.textContent = `${cond} ${CONDITIONS[cond].label}`;
    fig.appendChild(cap);
    grid.appendChild(fig);
  }
})();

/* --------------------------------------------------------------------------
 * 5. Experiment runner
 * ------------------------------------------------------------------------ */
const $ = id => document.getElementById(id);
const els = {
  overlay: $("exp-overlay"), stage: $("exp-stage"), fixation: $("fixation"),
  img: $("stim-img"), canvas: $("stim-canvas"), feedback: $("feedback"),
  progress: $("exp-progress"), instruction: $("exp-instruction"),
  setup: $("setup-panel"), results: $("results-panel"),
};

const state = {
  source: null, sourceName: "synthetic",
  trials: [], i: 0, data: [], stimShownAt: 0, accepting: false, dim: "2D",
  showFeedback: false,
};

/* ---- stimulus source: the hosted dataset subset ---- */
async function resolveSource() {
  const s = new ManifestSource();
  try { await s.ready(); return [s, "hosted dataset"]; }
  catch {
    throw new Error("data/manifest.json could not be loaded — serve the site over " +
                    "HTTP (e.g. python -m http.server), not from file://.");
  }
}
/* ---- trial list ---- */
const checkedVals = name => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(o => o.value);
function trialTotal() {
  const input = $("opt-trials");
  const min = +(input.min || 1);
  const max = +(input.max || 100);
  const n = Math.min(max, Math.max(min, Math.round(+input.value || 10)));
  input.value = n;
  return n;
}
function buildTrialPool() {
  const conds = checkedVals("opt-cond");
  const sets = checkedVals("opt-set").map(Number);
  const dim = checkedVals("opt-dim")[0];
  const pool = [];
  for (const cond of conds) for (const s of sets) for (const present of [true, false])
    pool.push({ dim, cond, setSize: s, present });
  return pool;
}
function buildTrials() {
  const pool = buildTrialPool();
  const total = trialTotal();
  const trials = [];
  if (!pool.length) return trials;
  for (let i = 0; i < total; i++)
    trials.push({ ...pool[Math.floor(Math.random() * pool.length)] });
  return trials;
}
$("opt-trials").addEventListener("input", trialTotal);
trialTotal();

/* ---- run ---- */
async function startExperiment(fullscreen) {
  let source, name;
  try { [source, name] = await resolveSource(); }
  catch (err) { alert(err.message); return; }

  const trials = buildTrials();
  if (!trials.length) {
    alert("Select at least one condition and set size before starting.");
    return;
  }
  const missing = trials.filter(t => !source.has(t));
  if (missing.length) {
    const uniq = [...new Set(missing.map(t => `${t.dim} ${t.cond} n=${t.setSize} ${t.present ? "present" : "absent"}`))];
    alert(`This source has no images for ${missing.length} of ${trials.length} trials, e.g.:\n` +
          uniq.slice(0, 6).join("\n") +
          `\n\nSwitch source, or change dimension/conditions/set sizes.`);
    return;
  }

  state.source = source; state.sourceName = name;
  state.trials = trials; state.i = 0; state.data = [];
  state.dim = trials[0].dim;
  state.showFeedback = $("opt-feedback").checked;
  els.instruction.innerHTML =
    `Solid yellow ${state.dim === "3D" ? "cube" : "square"}: press <kbd>A</kbd> for absent or <kbd>P</kbd> for present`;
  els.setup.hidden = true; els.results.hidden = true; els.overlay.hidden = false;
  if (fullscreen && els.overlay.requestFullscreen) {
    try { await els.overlay.requestFullscreen(); } catch {}
  }
  nextTrial();
}

async function nextTrial() {
  if (state.i >= state.trials.length) { finish(); return; }
  const t = state.trials[state.i];
  els.progress.textContent = `trial ${state.i + 1} / ${state.trials.length} · ${t.cond} · n=${t.setSize}`;
  els.feedback.hidden = true; els.img.hidden = true; els.canvas.hidden = true;
  els.fixation.hidden = false;

  // Preload the stimulus during the 1000 ms fixation
  const which = await state.source.load(t, els.img, els.canvas);
  await sleep(1000);

  els.fixation.hidden = true;
  (which === "img" ? els.img : els.canvas).hidden = false;
  state.stimShownAt = performance.now();
  state.accepting = true;
}

function respond(resp) {
  if (!state.accepting) return;
  state.accepting = false;
  const rt = performance.now() - state.stimShownAt;
  const t = state.trials[state.i];
  const correct = (resp === "present") === t.present;
  state.data.push({ ...t, resp, correct, rt: Math.round(rt), source: state.sourceName });

  els.img.hidden = true; els.canvas.hidden = true;
  state.i++;
  if (state.showFeedback) {
    els.feedback.textContent = correct ? "Correct" : "Incorrect";
    els.feedback.className = "feedback " + (correct ? "correct" : "incorrect");
    els.feedback.hidden = false;
    setTimeout(nextTrial, 600);
  } else {
    els.feedback.hidden = true;
    setTimeout(nextTrial, 150);
  }
}

function quit() {
  els.overlay.hidden = true; els.setup.hidden = false;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (state.data.length) finishTables();
}
function finish() {
  els.overlay.hidden = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  finishTables();
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---- keyboard + buttons ---- */
document.addEventListener("keydown", e => {
  if (els.overlay.hidden) return;
  const k = e.key.toLowerCase();
  if (k === "a") respond("absent");
  else if (k === "p") respond("present");
  else if (k === "escape") quit();
});
document.querySelectorAll(".resp-btn").forEach(b =>
  b.addEventListener("click", () => respond(b.dataset.resp)));
$("exp-quit").addEventListener("click", quit);
$("start-btn").addEventListener("click", () => startExperiment(false));
$("fs-btn").addEventListener("click", () => startExperiment(true));
$("restart-btn").addEventListener("click", () => { els.results.hidden = true; els.setup.hidden = false; });

/* --------------------------------------------------------------------------
 * 6. Results
 * ------------------------------------------------------------------------ */
function groupBy(arr, fn) {
  const m = new Map();
  for (const x of arr) { const k = fn(x); (m.get(k) || m.set(k, []).get(k)).push(x); }
  return m;
}
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

function finishTables() {
  els.setup.hidden = true;
  els.results.hidden = false;
  const byCond = groupBy(state.data, d => d.cond);
  const conds = [...byCond.keys()].sort();

  let html = `<table><thead><tr>
    <th>Condition</th><th>Trials</th><th>Mean RT (ms)</th>
    <th>RT present</th><th>RT absent</th><th>Error %</th></tr></thead><tbody>`;
  for (const c of conds) {
    const d = byCond.get(c);
    const pres = d.filter(x => x.present), abs = d.filter(x => !x.present);
    html += `<tr><td>${c} ${CONDITIONS[c]?.label ?? ""}</td><td>${d.length}</td>
      <td>${Math.round(mean(d.map(x => x.rt)))}</td>
      <td>${pres.length ? Math.round(mean(pres.map(x => x.rt))) : "–"}</td>
      <td>${abs.length ? Math.round(mean(abs.map(x => x.rt))) : "–"}</td>
      <td>${(100 * d.filter(x => !x.correct).length / d.length).toFixed(1)}</td></tr>`;
  }
  html += "</tbody></table>";
  $("results-table").innerHTML = html;

  let cmp = `<table><thead><tr><th>Condition</th>
    <th>Your RT</th><th>Human RT*</th>
    <th>Your err%</th><th>Human err%*</th><th>MLLM err%*</th></tr></thead><tbody>`;
  for (const c of conds) {
    const d = byCond.get(c);
    const ref = HUMAN_REF[state.dim]?.[c];
    if (!ref) continue;
    const mllmErr = MLLM_REF[c];
    const rt = Math.round(mean(d.map(x => x.rt)));
    const err = 100 * d.filter(x => !x.correct).length / d.length;
    cmp += `<tr><td>${c}</td>
      <td class="${rt <= ref.humanRT ? "you-better" : "you-worse"}">${rt}</td><td>${Math.round(ref.humanRT)}</td>
      <td class="${err <= ref.humanErr ? "you-better" : "you-worse"}">${err.toFixed(1)}</td>
      <td>${ref.humanErr.toFixed(1)}</td><td>${mllmErr.toFixed(1)}</td></tr>`;
  }
  cmp += "</tbody></table>";
  $("compare-table").innerHTML = cmp;
}

$("download-csv").addEventListener("click", () => {
  const head = "dim,condition,set_size,target_present,response,correct,rt_ms,source\n";
  const rows = state.data.map(d =>
    [d.dim, d.cond, d.setSize, d.present ? 1 : 0, d.resp, d.correct ? 1 : 0, d.rt, JSON.stringify(d.source)].join(","));
  const blob = new Blob([head + rows.join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "visual_search_trials.csv";
  a.click();
  URL.revokeObjectURL(a.href);
});
