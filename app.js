/* Pips Solver: the page. The rules and the solver live in solver.js. */
(() => {
  "use strict";
  const S = window.PipsSolver;
  const STORAGE_KEY = "pips";
  const SIZES = [6, 8, 10];
  const MOST = 28;      // dominoes a puzzle can have
  const MAX_MS = 4000;  // past this, the solver gives up rather than freeze the page
  const COLORS = 6;
  const SHOW = { "": () => "", "=": () => "=", "!=": () => "≠", sum: (n) => String(n), "<": (n) => `<${n}`, ">": (n) => `>${n}` };

  const $ = (id) => document.getElementById(id);
  const boardEl = $("board"), laidEl = $("laid"), bar = $("bar"), note = $("note"), numberIn = $("number");

  /* ---------- the puzzle ---------- */

  const fresh = (w) => ({ w, region: new Array(w * w).fill(-1), rules: [], dominoes: [] });

  /** A saved puzzle, or an empty board: whatever comes in, a good state comes out. `shown` holds the dominoes shown a step at a time, or null. */
  function normalize(s) {
    const good = s && SIZES.includes(s.w) && Array.isArray(s.region) && s.region.length === s.w * s.w && s.region.every((r) => Number.isInteger(r) && r >= -1 && r < 100);
    const p = good ? { w: s.w, region: s.region.slice(), rules: [], dominoes: [] } : fresh(8);
    if (good) {
      for (const r of new Set(p.region)) {
        const rule = r >= 0 && s.rules && s.rules[r];
        if (r >= 0) p.rules[r] = rule && S.OPS.includes(rule.op) ? { op: rule.op, n: Number.isInteger(rule.n) && rule.n >= 0 && rule.n < 100 ? rule.n : 0 } : { op: "", n: 0 };
      }
      if (Array.isArray(s.dominoes)) p.dominoes = s.dominoes.filter((d) => Array.isArray(d) && d.length === 2 && d.every((v) => Number.isInteger(v) && v >= 0 && v < 7)).slice(0, MOST).map(([a, b]) => (a < b ? [a, b] : [b, a])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    }
    const down = (x) => x && Number.isInteger(x.i) && Number.isInteger(x.j) && p.region[x.i] >= 0 && p.region[x.j] >= 0 && x.a >= 0 && x.a < 7 && x.b >= 0 && x.b < 7;
    return { ...p, solved: good && !!s.solved, shown: good && Array.isArray(s.shown) && s.shown.every(down) ? s.shown.map(({ i, j, a, b }) => ({ i, j, a, b })) : null };
  }

  const saved = Playset.store.read(STORAGE_KEY) || {};
  let state = normalize(saved.state);
  let history = Playset.store.history(200, saved.history, normalize);
  let again = saved.again === true;                                    // Auto goes on to another puzzle
  let level = window.PipsPuzzles[saved.level] ? saved.level : "easy"; // the last kind of random puzzle
  let mode = saved.mode === "dominoes" ? "dominoes" : "board";
  let folded = !!saved.folded; // on a phone: what's for putting in a puzzle is put away, and the board is trimmed
  let current = null;   // the region being drawn
  let focus = 0;        // the square the arrow keys are on
  let answer = null, several = false, latest = null, pending = 0, noteHeight = 0;

  function save() {
    Playset.store.write(STORAGE_KEY, { state, again, level, mode, folded, history: history.list }, { shrink: () => history.halve() });
  }

  function change(next) {
    auto.stop();
    replace(next);
  }

  /** The same, for Auto's own new puzzles. `quiet` adds to the step before, as a drag does. */
  function replace(next, quiet = false) {
    if (!quiet) history.push(state);
    state = normalize({ ...next, solved: false, shown: null });
    if (current !== null && !state.region.includes(current)) current = null;
    focus = Math.min(focus, state.region.length - 1);
    forget();
    update();
  }

  function forget() {
    answer = latest = null;
    pending++;
    show("");
  }

  /* ---------- drawing ---------- */

  const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
  const half = (v) => `<svg viewBox="0 0 30 30" aria-hidden="true">${PIPS[v].map((k) => `<circle cx="${7 + (k % 3) * 8}" cy="${7 + Math.floor(k / 3) * 8}" r="2.9" />`).join("")}</svg>`;

  let squares = [];
  function build() {
    if (squares.length === state.region.length) return;
    for (const el of [boardEl, laidEl]) el.style.setProperty("--w", state.w);
    boardEl.textContent = "";
    squares = state.region.map((_, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "ps-plain sq";
      el.dataset.i = i;
      boardEl.append(el);
      return el;
    });
  }

  /** A color for each region, never the same as one beside it. */
  function colorsOf(regions) {
    const w = state.w, out = new Map();
    for (const [r, cells] of [...regions].sort((a, b) => a[0] - b[0])) {
      if (!state.rules[r].op) continue; // (no rule, no color)
      const near = new Set();
      for (const i of cells) for (const j of Playset.grid.neighbors(w, w).around[i]) if (out.has(state.region[j])) near.add(out.get(state.region[j]));
      let c = r % COLORS;
      for (let k = 0; k < COLORS && near.has(c); k++) c = (c + 1) % COLORS;
      out.set(r, c);
    }
    return out;
  }

  const down = () => (answer && !state.shown ? answer : state.shown || []);
  const cellCount = () => state.region.filter((r) => r >= 0).length;

  /** What's still missing before it can be solved, or what to know about it. */
  function advice() {
    const cells = cellCount(), need = cells / 2, have = state.dominoes.length;
    const bad = S.impossible(state);
    if (bad.length) return "The region in red can't keep its rule. Check its number.";
    if (!cells) return mode === "board" ? "Tap or drag across the squares of the first region." : "Draw the board first, or start with the dominoes.";
    if (cells % 2) return `${cells} ${cells === 1 ? "square" : "squares"} so far. Dominoes cover two each, so there must be an even number.`;
    if (have < need) return `${cells} squares, so ${need} ${need === 1 ? "domino" : "dominoes"}. ${have ? `${have} ${have === 1 ? "is" : "are"} in.` : ""}`.trim();
    if (have > need) return `${have} dominoes are too many for ${cells} squares. Take out ${have - need}, or draw more.`;
    return "All set.";
  }

  function draw() {
    build();
    const { w, region, rules } = state, regions = S.regionsOf(region), colors = colorsOf(regions), bad = S.impossible(state), pieces = down();
    const pips = new Map(pieces.flatMap(({ i, j, a, b }) => [[i, a], [j, b]]));
    const tags = []; // the rules, drawn above the dominoes
    squares.forEach((el, i) => {
      const r = region[i], on = r >= 0, cells = on ? regions.get(r) : [], text = on ? SHOW[rules[r].op](rules[r].n) : "";
      el.className = "ps-plain sq" + (on ? ` on ${colors.has(r) ? `c${colors.get(r)}` : "any"}` : "") + (mode === "board" && r === current && on ? " is-current" : "") + (bad.includes(r) ? " is-error" : "");
      for (const [side, j, edge] of [["t", i - w, i < w], ["b", i + w, i >= w * (w - 1)], ["l", i - 1, i % w === 0], ["r", i + 1, i % w === w - 1]]) if (on && !edge && region[j] === r) el.classList.add("to-" + side);
      if (text && cells.at(-1) === i) tags.push(`<span class="spot" style="grid-area:${Math.floor(i / w) + 1}/${(i % w) + 1}"><span class="tag">${text.replace("<", "&lt;")}</span></span>`);
      el.tabIndex = i === focus ? 0 : -1;
      const words = !on ? "off the board" : `region ${[...regions.keys()].indexOf(r) + 1}${text ? `, ${{ "=": "all the same", "!=": "all different", sum: `adds up to ${rules[r].n}`, "<": `less than ${rules[r].n}`, ">": `more than ${rules[r].n}` }[rules[r].op]}` : ", any"}`;
      el.setAttribute("aria-label", `Row ${Math.floor(i / w) + 1}, column ${(i % w) + 1}: ${words}${pips.has(i) ? `, ${pips.get(i)} ${pips.get(i) === 1 ? "pip" : "pips"}` : ""}`);
    });
    laidEl.innerHTML = pieces.map((p) => {
      const { i, j, a, b } = p, flat = j === i + 1, r = Math.floor(i / w) + 1, c = (i % w) + 1;
      return `<span class="domino${flat ? "" : " tall"}${latest && latest.i === i && latest.j === j ? " is-new" : ""}" style="grid-area:${r}/${c}/span ${flat ? 1 : 2}/span ${flat ? 2 : 1}">${half(a)}${half(b)}</span>`;
    }).join("") + tags.join("");

    // Put away, a phone shows only the rows with something in them.
    const rows = region.flatMap((r, i) => (r >= 0 ? [Math.floor(i / w)] : []));
    const top = rows.length ? Math.min(...rows) : 0, under = rows.length ? w - 1 - Math.max(...rows) : 0;
    const app = document.body;
    app.classList.toggle("is-folded", folded && rows.length > 0);
    app.style.setProperty("--trim-top", top / w);
    app.style.setProperty("--trim-under", under / w);
    squares.forEach((el, i) => el.classList.toggle("is-spare", i < top * w || i >= (w - under) * w));

    // The dominoes: the ones already on the board are faded.
    const used = pieces.map(({ a, b }) => S.keyOf(a, b));
    $("tray").innerHTML = state.dominoes.map(([a, b], k) => {
      const at = used.indexOf(S.keyOf(a, b));
      if (at >= 0) used.splice(at, 1);
      return `<button type="button" class="ps-plain domino${at >= 0 ? " is-down" : ""}" data-k="${k}" aria-label="${a}-${b}${at >= 0 ? ", on the board" : ""}, take it out">${half(a)}${half(b)}</button>`;
    }).join("");
    $("pad").querySelectorAll("button").forEach((el) => {
      const [a, b] = el.dataset.d.split("-").map(Number);
      const have = state.dominoes.some((d) => d[0] === a && d[1] === b);
      el.classList.toggle("is-in", have);
      el.disabled = state.dominoes.length >= MOST;
      el.setAttribute("aria-label", `${a}-${b}${have ? ", in already" : ""}`);
    });

    $("modes").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    $("drawing").hidden = mode !== "board";
    $("picking").hidden = mode !== "dominoes";
    const rule = current === null ? null : rules[current];
    $("ops").querySelectorAll("button").forEach((b) => { b.disabled = !rule; b.setAttribute("aria-pressed", String(!!rule && rule.op === b.dataset.op)); });
    numberIn.disabled = !rule || !S.NEEDS[rule.op];
    if (document.activeElement !== numberIn || numberIn.disabled) numberIn.value = rule && S.NEEDS[rule.op] ? rule.n : "";
    $("draw-hint").textContent = rule ? "Now pick this region's rule, or tap more squares to add them." : "Tap or drag across a region's squares, then pick its rule.";
    $("new-region").disabled = current === null;
    $("across").value = w;
    $("undo").disabled = !history.canUndo();
    $("clear").disabled = !cellCount() && !state.dominoes.length;
    $("solve").disabled = !!S.trouble(state) || S.impossible(state).length > 0;
    $("step").disabled = $("solve").disabled || (!!answer && !state.shown);
  }

  function update() {
    draw();
    if (!bar.classList.contains("is-busy") && !bar.classList.contains("is-error") && !down().length) setNote("");
    save();
  }

  function setNote(words) {
    const text = words || (down().length ? "" : advice());
    note.textContent = text;
    note.style.minHeight = "";
    if (auto.on) note.style.minHeight = `${(noteHeight = Math.max(noteHeight, note.offsetHeight))}px`; // so the buttons stay put
    else noteHeight = 0;
  }

  function show(how, words = "") {
    bar.className = "ps-status-bar" + (how ? " " + how : "");
    setNote(words);
    $("said").textContent = auto.on && !how ? "" : how === "is-done" ? `Solved. ${words}`.trim() : words;
  }

  /* ---------- solving ---------- */

  /** Show the next domino and why it goes there, or after a reload, just the ones shown before. */
  function takeStep(resume) {
    state.shown = state.shown || [];
    latest = null;
    let words = "";
    const s = resume ? null : S.next(state, state.shown, answer);
    if (s) {
      const { i, j, a, b, why } = s;
      state.shown.push({ i, j, a, b });
      latest = s;
      words = `The ${S.nameOf(a, b)}. ${why || "This one is harder to see."}`;
      if (several) words += " (This puzzle has more than one answer. These steps lead to one of them.)";
      // With several answers, a step may leave the one it started from for another that's just as good.
      if (!answer.some((x) => x.i === i && x.j === j && x.a === a && x.b === b)) answer = S.solveAll(state, 1, MAX_MS, state.shown)[0] || answer;
    }
    if (state.shown.length === state.dominoes.length) {
      state.shown = null;
      state.solved = true;
      show("is-done", words);
    } else show("", words);
    update();
  }

  /** Find the answer and show it all, or with `step`, only its next domino ("resume" shows the ones shown before). */
  function solve(step = false, back = false) {
    if ($("solve").disabled) return;
    if (step && answer && state.shown) {
      history.push(normalize(state));
      takeStep();
      return;
    }
    const mine = ++pending;
    if (!back) folded = true;
    show("is-busy");
    setTimeout(() => {
      if (mine !== pending) return;
      const before = answer && !state.shown ? null : normalize(state);
      const placed = step && state.shown ? state.shown : [];
      if (!step) state.shown = null;
      latest = null;
      const found = S.solveAll(state, 2, MAX_MS, placed);
      answer = found[0] || null;
      several = found.length > 1;
      state.solved = !!answer;
      if (!answer) show("is-error", found.gaveUp ? "This one was taking too long, so it stopped. Check the rules and the dominoes." : "These dominoes can't cover this board and keep every rule. Check the regions, the rules and the dominoes.");
      else if (several) show("is-done", "This puzzle has more than one answer. Here's one.");
      else show("is-done", found.gaveUp ? "Here's one answer. It ran out of time to check for a second." : "");
      if (answer && before && !back) history.push(before);
      if (step && answer) {
        state.solved = false;
        takeStep(step === "resume");
        return;
      }
      if (!answer) {
        state.shown = null;
        folded = false; // something in it needs fixing
      }
      update();
    }, 30);
  }

  const auto = Playset.autoplay($("auto"), {
    rate: () => window.AnimationSpeed?.rate() ?? 1,
    step() {
      if (bar.classList.contains("is-busy")) return 60;
      if (bar.classList.contains("is-error")) return undefined; // the words say what's wrong
      if ($("solve").disabled || (answer && !state.shown)) return undefined;
      solve(true);
      return bar.classList.contains("is-busy") ? 60 : state.solved ? undefined : 900;
    },
    again: () => again && state.solved,
    restart: () => random(),
    pause: 3200,
    onChange(on) {
      if (on && ($("solve").disabled || (answer && !state.shown))) random(); // nothing to solve, or solved already
      if (!on) update();
    },
  });

  let lastPuzzle = null;
  function random() {
    lastPuzzle = Playset.random.another(window.PipsPuzzles[level], lastPuzzle);
    current = null;
    folded = true;
    replace(S.parse(lastPuzzle));
    focus = Math.max(0, state.region.findIndex((r) => r >= 0));
    draw();
  }

  /* ---------- putting in the board ---------- */

  const blankId = () => { let r = 0; while (state.region.includes(r)) r++; return r; };
  const beside = (i, r) => r !== null && Playset.grid.neighbors(state.w, state.w).orth[i].some((j) => state.region[j] === r);

  /** Put square i in region r (-1 for off the board). */
  function paint(i, r, quiet) {
    auto.stop();
    const region = state.region.slice(), rules = state.rules.slice();
    region[i] = r;
    if (r >= 0 && !state.region.includes(r)) rules[r] = { op: "", n: 0 };
    replace({ ...state, region, rules }, quiet);
  }

  /** A tap on a square, or where a drag starts: true if the drag should go on to add squares. */
  function tap(i) {
    focus = i;
    const r = state.region[i];
    if (folded) { folded = false; mode = "board"; current = r >= 0 ? r : null; update(); return false; }
    if (mode !== "board") { mode = "board"; current = r >= 0 ? r : current; update(); return false; }
    if (r >= 0 && r === current) { paint(i, -1); return false; }
    if (r >= 0) { current = r; draw(); return false; }
    if (!beside(i, current)) current = blankId();
    paint(i, current);
    return true;
  }

  let drag = null;
  boardEl.addEventListener("pointerdown", (e) => {
    const el = e.target.closest(".sq");
    if (!el || e.button) return;
    drag = tap(+el.dataset.i) ? e.pointerId : null;
    el.releasePointerCapture?.(e.pointerId);
  });
  boardEl.addEventListener("pointermove", (e) => {
    if (drag !== e.pointerId || current === null) return;
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".sq");
    if (el && state.region[+el.dataset.i] < 0 && beside(+el.dataset.i, current)) paint(+el.dataset.i, current, true);
  });
  addEventListener("pointerup", () => { drag = null; });
  addEventListener("pointercancel", () => { drag = null; });
  boardEl.addEventListener("click", (e) => { // from the keyboard, or a screen reader
    const el = e.target.closest(".sq");
    if (el && e.detail === 0) tap(+el.dataset.i);
  });
  boardEl.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const to = Playset.grid.arrow(focus, e.key, state.w);
    if (to < 0) return;
    e.preventDefault();
    focus = to;
    draw();
    squares[focus].focus();
  });

  $("new-region").addEventListener("click", () => {
    // The next empty square tapped starts a region, even right beside this one.
    current = null;
    draw();
  });
  $("ops").addEventListener("click", (e) => {
    const b = e.target.closest("[data-op]");
    if (!b || current === null) return;
    const op = b.dataset.op;
    if (state.rules[current].op !== op) {
      const rules = state.rules.slice();
      rules[current] = { op, n: rules[current].n };
      change({ ...state, rules });
    }
    if (S.NEEDS[op]) { numberIn.focus({ preventScroll: true }); numberIn.select(); }
  });
  numberIn.addEventListener("input", () => {
    if (current === null) return;
    const n = Math.max(0, Math.min(99, Math.floor(+numberIn.value) || 0));
    if (state.rules[current].n === n) return;
    const rules = state.rules.slice();
    rules[current] = { ...rules[current], n };
    change({ ...state, rules });
  });
  numberIn.addEventListener("keydown", (e) => { if (e.key === "Enter") numberIn.blur(); });

  /** Another size of grid, with the board kept where it fits. */
  $("across").addEventListener("change", (e) => {
    const w = +e.target.value, on = [...state.region.keys()].filter((i) => state.region[i] >= 0);
    const next = new Array(w * w).fill(-1);
    if (on.length) {
      const rows = on.map((i) => Math.floor(i / state.w)), cols = on.map((i) => i % state.w), top = Math.min(...rows), left = Math.min(...cols);
      const high = Math.max(...rows) - top + 1, across = Math.max(...cols) - left + 1;
      if (Math.max(high, across) > w) {
        e.target.value = state.w;
        setNote(`The board is ${Math.max(high, across)} squares long, so it won't fit in ${w}.`);
        return;
      }
      const dr = Math.floor((w - high) / 2), dc = Math.floor((w - across) / 2);
      on.forEach((i, k) => { next[(rows[k] - top + dr) * w + cols[k] - left + dc] = state.region[i]; });
    }
    change({ ...state, w, region: next });
  });

  /* ---------- the dominoes ---------- */

  for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) $("pad").insertAdjacentHTML("beforeend", `<button type="button" class="ps-plain domino" data-d="${a}-${b}">${half(a)}${half(b)}</button>`);
  $("pad").addEventListener("click", (e) => {
    const b = e.target.closest("[data-d]");
    if (b) change({ ...state, dominoes: [...state.dominoes, b.dataset.d.split("-").map(Number)] });
  });
  Playset.grid.keys($("pad"), { cells: () => $("pad").children, cols: 7 });
  $("tray").addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    change({ ...state, dominoes: state.dominoes.filter((_, k) => k !== +b.dataset.k) });
    if (e.detail === 0) ($("tray").children[Math.min(+b.dataset.k, $("tray").children.length - 1)] || $("pad").firstChild).focus();
  });

  /* ---------- the rest ---------- */

  $("modes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]");
    if (!b || (b.dataset.mode === mode && !folded)) return;
    folded = false;
    mode = b.dataset.mode;
    current = null;
    update();
  });
  $("solve").addEventListener("click", () => { auto.stop(); solve(); });
  $("step").addEventListener("click", () => { auto.stop(); solve(true); });
  $("random").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (!b) return;
    level = b.dataset.level;
    const on = auto.on;
    auto.stop();
    random();
    if (on) auto.start();
  });
  $("again").addEventListener("change", (e) => { again = e.target.checked; save(); });
  $("clear").addEventListener("click", () => { current = null; folded = false; change(fresh(state.w)); });

  /** After a reload or an Undo: show as much of the answer as was up then. */
  function showAgain() {
    if (state.solved) solve(false, true);
    else if (state.shown) solve("resume", true);
  }
  $("undo").addEventListener("click", () => {
    if (!history.canUndo()) return;
    auto.stop();
    state = normalize(history.undo());
    current = null;
    focus = Math.min(focus, state.region.length - 1);
    forget();
    update();
    showAgain();
  });

  window.PipsApp = { get state() { return state; }, get answer() { return answer; }, set: (text) => change(S.parse(text)), solve, auto };
  $("again").checked = again;
  show("");
  draw();
  showAgain();
})();
