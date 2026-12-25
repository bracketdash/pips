"use strict";
const { check, eq, section, done } = require("./check.js").suite();
const S = require("../solver.js");
const PUZZLES = require("../puzzles.js");

let seed = 11;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));

/** Does this answer cover the board with these dominoes and keep every rule? Written plainly, apart from the solver. */
function good(p, way) {
  const val = {};
  for (const { i, j, a, b } of way) {
    if (i in val || j in val || p.region[i] < 0 || p.region[j] < 0) return false;
    if (!(j === i + p.w || (j === i + 1 && j % p.w))) return false;
    val[i] = a; val[j] = b;
  }
  const names = (list) => list.map(([a, b]) => S.nameOf(a, b)).sort().join();
  if (names(way.map(({ a, b }) => [a, b])) !== names(p.dominoes)) return false;
  for (const [r, cells] of S.regionsOf(p.region)) {
    if (cells.some((i) => !(i in val))) return false;
    const v = cells.map((i) => val[i]), sum = v.reduce((x, y) => x + y, 0), { op, n } = p.rules[r];
    if (op === "=" && v.some((x) => x !== v[0])) return false;
    if (op === "!=" && new Set(v).size < v.length) return false;
    if ((op === "sum" && sum !== n) || (op === "<" && sum >= n) || (op === ">" && sum <= n)) return false;
  }
  return true;
}

/** Every answer, the slow way: cover the first open square with every domino, and check the rules at the end. */
function slow(p) {
  const found = new Set(), open = [...p.region.keys()].filter((i) => p.region[i] >= 0);
  const go = (way, covered, left) => {
    const i = open.find((k) => !covered.has(k));
    if (i === undefined) { if (good(p, way)) found.add(text(way)); return; }
    for (const j of [i + 1, i + p.w]) {
      if (j === i + 1 && j % p.w === 0) continue;
      if (!(p.region[j] >= 0) || covered.has(j)) continue;
      left.forEach(([a, b], k) => {
        const rest = left.filter((_, q) => q !== k), on = new Set([...covered, i, j]);
        go([...way, { i, j, a, b }], on, rest);
        if (a !== b) go([...way, { i, j, a: b, b: a }], on, rest);
      });
    }
  };
  go([], new Set(), p.dominoes);
  return found;
}
const text = (way) => way.map(({ i, j, a, b }) => [i, j, a, b].join()).sort().join(" ");

/** A small puzzle with rules picked at random: some have no answer, some have many. */
function scramble() {
  const w = 4, region = new Array(16).fill(-1), n = int(2, 4) * 2;
  const cells = [int(0, 15)];
  while (cells.length < n) { const i = cells[int(0, cells.length - 1)], j = [i - w, i + w, i % w ? i - 1 : -1, (i + 1) % w ? i + 1 : -1][int(0, 3)]; if (j >= 0 && j < 16 && !cells.includes(j)) cells.push(j); }
  const many = int(1, n), rules = [];
  cells.forEach((i) => (region[i] = int(0, many - 1)));
  for (let r = 0; r < many; r++) rules[r] = { op: S.OPS[int(0, 5)], n: int(0, 9) };
  const dominoes = Array.from({ length: n / 2 }, () => [int(0, 3), int(0, 3)]);
  return { w, region, rules, dominoes };
}

section("against a plain search", () => {
  let none = 0, one = 0, many = 0, bad = 0, unsound = 0, steps = 0, stuck = 0;
  for (let k = 0; k < 5000; k++) {
    const p = scramble(), want = slow(p), got = new Set(S.solveAll(p, Infinity).map(text));
    if (want.size !== got.size || [...want].some((x) => !got.has(x))) bad++;
    if (!want.size) { none++; continue; }
    want.size === 1 ? one++ : many++;
    // Every step with a reason holds in all the answers that fit what's down so far.
    const placed = [];
    let left = [...want];
    for (;;) {
      const answer = S.solveAll(p, 1, Infinity, placed)[0];
      if (!answer) { stuck++; break; }
      const x = S.next(p, placed, answer);
      if (!x) break;
      const has = (way) => way.split(" ").includes([x.i, x.j, x.a, x.b].join());
      if (x.why && !left.every(has)) unsound++;
      left = left.filter(has);
      placed.push(x);
      steps++;
      if (!left.length) { stuck++; break; }
    }
    if (!good(p, placed)) stuck++;
  }
  eq("finds every answer and only those", bad, 0);
  check("with puzzles of every kind", none > 100 && one > 25 && many > 100, [none, one, many]);
  check("a step with a reason is right in every answer", !unsound && steps > 1000, [unsound, steps]);
  eq("the steps always reach an answer", stuck, 0);
});

section("the random puzzles", () => {
  for (const [level, list] of Object.entries(PUZZLES)) {
    let bad = 0, why = 0, steps = 0, slowest = 0;
    for (const line of list) {
      const p = S.parse(line), start = Date.now(), found = S.solveAll(p, 2);
      slowest = Math.max(slowest, Date.now() - start);
      if (found.length !== 1 || !good(p, found[0]) || S.trouble(p) || S.impossible(p).length) { bad++; continue; }
      const placed = [];
      for (let x; (x = S.next(p, placed, found[0])); placed.push(x)) { steps++; if (x.why) why++; }
      if (text(placed) !== text(found[0])) bad++;
    }
    eq(`${level}: one answer each, reached step by step`, bad, 0);
    check(`${level}: nearly every step has a reason`, why / steps > 0.9, [why, steps]);
    check(`${level}: 40 different ones, none slow`, new Set(list).size === 40 && slowest < 1000, slowest);
  }
});

section("odds and ends", () => {
  const p = S.parse("AAB/CCB A=12 B= C!= 01 02 03".replace("A=12", "A+12"));
  eq("reads the board", [p.w, p.region.filter((r) => r >= 0).length, p.rules.map((r) => r.op + r.n)], [6, 6, ["sum12", "=0", "!=0"]]);
  eq("ready to solve", S.trouble(p), "");
  eq("too few dominoes", S.trouble({ ...p, dominoes: [[0, 1]] }), "few");
  eq("too many", S.trouble({ ...p, dominoes: [[0, 1], [1, 1], [2, 2], [3, 3]] }), "many");
  eq("an odd board", S.trouble(S.parse("AAA 01")), "odd");
  eq("nothing drawn", S.trouble(S.parse(". 01")), "empty");
  eq("a rule nothing can keep", S.impossible(S.parse("AABB A+13 B>11 01 02")), [0]);
  eq("the same domino twice is fine", S.solveAll(S.parse("AABB A+2 B+2 11 11"), 5).length, 1);
  const hard = { w: 10, region: Array.from({ length: 100 }, (_, i) => (i % 10 < 7 && i < 80 ? 0 : -1)), rules: [{ op: "", n: 0 }], dominoes: [] };
  for (let a = 0; a < 7; a++) for (let b = a; b < 7; b++) hard.dominoes.push([a, b]);
  const start = Date.now(), out = S.solveAll(hard, Infinity, 300);
  check("the time limit holds", out.gaveUp && Date.now() - start < 1500, Date.now() - start);
});

done();
