/* Makes puzzles.js: random puzzles with exactly one answer.
     node tools/make-puzzles.js > puzzles.js */
"use strict";
const S = require("../solver.js");
const LEVELS = { easy: { n: [4, 5], box: 5 }, medium: { n: [7, 8], box: 6 }, hard: { n: [10, 13], box: 8 } };
const EACH = +process.argv[2] || 40;
let seed = +process.argv[3] || 1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (list) => list[int(0, list.length - 1)];

function one({ n: [least, most], box }) {
  const w = 10, N = int(least, most), val = new Map(), all = [];
  for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) all.push([a, b]);
  const dominoes = [];
  for (let k = 0; k < N; k++) dominoes.push(all.splice(int(0, all.length - 1), 1)[0]);
  const near = (i) => [i - w, i + w, ...(i % w ? [i - 1] : []), ...((i + 1) % w ? [i + 1] : [])].filter((j) => j >= 0 && j < w * w);
  const inBox = (cells) => {
    const r = cells.map((i) => Math.floor(i / w)), c = cells.map((i) => i % w);
    return Math.max(...r) - Math.min(...r) < box && Math.max(...c) - Math.min(...c) < box;
  };
  for (const [a, b] of dominoes) {
    const spots = [];
    for (let i = 0; i < w * w; i++) for (const j of near(i)) {
      if (val.has(i) || val.has(j)) continue;
      const touch = [...near(i), ...near(j)].filter((k) => val.has(k)).length;
      if (val.size ? touch && inBox([...val.keys(), i, j]) : i === 44) {
        // Snug shapes, not long snakes, with the same numbers side by side, which makes for good regions.
        const alike = near(i).filter((k) => val.get(k) === a).length + near(j).filter((k) => val.get(k) === b).length;
        for (let k = 0; k < Math.max(1, touch * touch) + alike * 12; k++) spots.push([i, j]);
      }
    }
    if (!spots.length) return null;
    const [i, j] = pick(spots);
    val.set(i, a); val.set(j, b);
  }
  // Split it into regions, each grown from a square.
  const region = new Array(w * w).fill(-1), rules = [];
  const left = new Set(val.keys());
  while (left.size) {
    const cells = [pick([...left])], size = pick([1, 2, 2, 3, 3, 3, 4, 5]);
    left.delete(cells[0]);
    while (cells.length < size) {
      let edge = [...new Set(cells.flatMap(near))].filter((i) => left.has(i));
      const alike = edge.filter((i) => cells.every((k) => val.get(k) === val.get(i)));
      if (alike.length && rnd() < 0.92) edge = alike;
      if (!edge.length) break;
      const i = pick(edge);
      cells.push(i); left.delete(i);
    }
    const id = rules.length;
    cells.forEach((i) => (region[i] = id));
    rules.push(ruleFor(cells));
  }
  /** A rule that's true of these squares; an exact one with `strict`. */
  function ruleFor(cells, strict = false) {
    const v = cells.map((i) => val.get(i)), sum = v.reduce((x, y) => x + y), x = strict ? 1 : rnd();
    return cells.length > 1 && v.every((y) => y === v[0]) ? { op: "=", n: 0 }
      : cells.length > 2 && new Set(v).size === v.length && x < 0.7 ? { op: "!=", n: 0 }
        : cells.length === 1 && x < 0.3 ? { op: "", n: 0 }
          : x < 0.45 && sum < 6 * cells.length ? { op: "<", n: sum + int(1, 2) } : x < 0.55 && sum > 1 ? { op: ">", n: sum - int(1, 2) } : { op: "sum", n: sum };
  }
  const p = { w, region, rules, dominoes };
  // While it has a second answer, make the rules tighter where the two differ.
  for (let round = 0; round < 12; round++) {
    const cellsOf = S.regionsOf(region), small = [...cellsOf.values()].filter((c) => c.length === 1).length;
    if (S.impossible(p).length || small > N * 0.6 || rules.filter((r) => !r.op).length > N / 3) return null;
    const found = S.solveAll(p, 2, 250);
    if (found.gaveUp || !found.length) return null;
    if (found.length === 1) return p;
    const [x, y] = found.map((way) => { const v = []; way.forEach((d) => { v[d.i] = d.a; v[d.j] = d.b; }); return v; });
    const differ = [...region.keys()].filter((i) => region[i] >= 0 && x[i] !== y[i]);
    if (!differ.length) return null; // the same numbers, with the dominoes lying another way
    const i = pick(differ), r = region[i], cells = cellsOf.get(r);
    if (["", "<", ">"].includes(rules[r].op)) rules[r] = ruleFor(cells, true);
    else if (cells.length > 1) {
      // Split it in two, by growing one part from the square that differs.
      const part = [i], rest = cells.filter((k) => k !== i), size = Math.min(cells.length - 1, int(1, 3));
      while (part.length < size) { const edge = rest.filter((k) => near(k).some((q) => part.includes(q))); if (!edge.length) break; const k = pick(edge); part.push(k); rest.splice(rest.indexOf(k), 1); }
      const joined = [rest[0]];
      for (const k of joined) near(k).forEach((q) => { if (rest.includes(q) && !joined.includes(q)) joined.push(q); });
      if (joined.length < rest.length) continue;
      part.forEach((k) => (region[k] = rules.length));
      rules.push(ruleFor(part, true));
      rules[r] = ruleFor(rest, true);
    } else return null;
  }
  return null;
}

function toText({ w, region, rules, dominoes }) {
  const on = [...region.keys()].filter((i) => region[i] >= 0), r = on.map((i) => Math.floor(i / w)), c = on.map((i) => i % w), rows = [], letters = new Map();
  for (let y = Math.min(...r); y <= Math.max(...r); y++) {
    let row = "";
    for (let x = Math.min(...c); x <= Math.max(...c); x++) {
      const k = region[y * w + x];
      if (k >= 0 && !letters.has(k)) letters.set(k, S.LETTERS[letters.size]);
      row += k < 0 ? "." : letters.get(k);
    }
    rows.push(row);
  }
  const words = [...letters].filter(([k]) => rules[k].op).map(([k, l]) => l + (rules[k].op === "sum" ? "+" : rules[k].op) + (S.NEEDS[rules[k].op] ? rules[k].n : ""));
  return [rows.join("/"), ...words, ...dominoes.map(([a, b]) => `${a}${b}`).sort()].join(" ");
}

const out = {};
for (const [level, how] of Object.entries(LEVELS)) {
  out[level] = [];
  while (out[level].length < EACH) { const p = one(how); if (p) out[level].push(toText(p)); }
}
console.log(`/* Random puzzles with exactly one answer each, made by tools/make-puzzles.js. PipsSolver.parse() reads them. */
(function (root) {
  "use strict";
  const PUZZLES = ${JSON.stringify(out, null, 2).replace(/\n/g, "\n  ").replace(/"(easy|medium|hard)"/g, "$1")};
  if (typeof module !== "undefined") module.exports = PUZZLES;
  else root.PipsPuzzles = PUZZLES;
})(typeof window !== "undefined" ? window : globalThis);`);
