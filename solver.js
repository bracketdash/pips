/* Pips: the rules, the solver, and the next step with a reason. No page access, so it works in Node too.

   A puzzle is { w, region, rules, dominoes }:
     w          squares across (the grid is as many down)
     region     for each square of the grid, the number of its region, or -1 where there's no board
     rules      for each region number, { op, n }: "sum", "<" and ">" go with n; "=" and "!=" don't; "" is no rule
     dominoes   a list of [a, b], each 0 to 6
   A placement is { i, j, a, b }: a domino over squares i and j (i < j), with a pips on i and b on j. */
(function (root) {
  "use strict";

  const OPS = ["", "=", "!=", "sum", "<", ">"];
  const NEEDS = { sum: true, "<": true, ">": true }; // the rules that go with a number
  const keyOf = (a, b) => (a < b ? a * 7 + b : b * 7 + a);
  const nameOf = (a, b) => `${Math.min(a, b)}-${Math.max(a, b)}`;

  /** Each region's squares, by region number. */
  function regionsOf(region) {
    const out = new Map();
    region.forEach((r, i) => { if (r >= 0) out.has(r) ? out.get(r).push(i) : out.set(r, [i]); });
    return out;
  }

  /** The regions whose rule nothing could keep, however the dominoes fell. */
  function impossible({ region, rules }) {
    const bad = [];
    for (const [r, cells] of regionsOf(region)) {
      const { op, n } = rules[r] || { op: "" }, most = 6 * cells.length;
      if ((op === "!=" && cells.length > 7) || (op === "sum" && n > most) || (op === "<" && n < 1) || (op === ">" && n >= most)) bad.push(r);
    }
    return bad;
  }

  /** The board part way through: what's on each square, and which dominoes are left. */
  class Board {
    constructor({ w, region, rules, dominoes }) {
      this.w = w;
      this.region = region;
      this.val = region.map(() => -1);
      this.cells = [...region.keys()].filter((i) => region[i] >= 0);
      this.regs = [];
      this.regOf = region.map(() => null);
      for (const [r, cells] of regionsOf(region)) {
        const reg = { id: r, op: "", n: 0, ...rules[r], cells, sum: 0, left: cells.length, has: new Array(7).fill(0) };
        this.regs.push(reg);
        cells.forEach((i) => (this.regOf[i] = reg));
      }
      this.near = region.map((r, i) => (r < 0 ? [] : [i - w, i + w, ...(i % w ? [i - 1] : []), ...((i + 1) % w ? [i + 1] : [])].filter((j) => region[j] >= 0)));
      this.types = []; // [{ a, b, n }]: each kind of domino, and how many are left
      this.pool = new Array(7).fill(0); // how many halves with each number are left
      for (const [x, y] of dominoes) {
        const a = Math.min(x, y), b = Math.max(x, y), t = this.types.find((k) => k.a === a && k.b === b);
        if (t) t.n++; else this.types.push({ a, b, n: 1 });
        this.pool[a]++; this.pool[b]++;
      }
    }

    put({ i, j, a, b }) { this.set(i, a, 1); this.set(j, b, 1); this.use(a, b, 1); }
    take({ i, j, a, b }) { this.set(i, a, -1); this.set(j, b, -1); this.use(a, b, -1); }
    set(i, v, by) {
      const r = this.regOf[i];
      this.val[i] = by > 0 ? v : -1;
      r.sum += v * by; r.left -= by; r.has[v] += by;
    }
    use(a, b, by) {
      this.pool[a] -= by; this.pool[b] -= by;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      this.types.find((k) => k.a === lo && k.b === hi).n -= by;
    }

    /** The least and most that `n` of the halves left can add up to. */
    reach(n) {
      let least = 0, most = 0;
      for (let v = 0, k = n; v < 7 && k; v++) { const m = Math.min(k, this.pool[v]); least += m * v; k -= m; }
      for (let v = 6, k = n; v >= 0 && k; v--) { const m = Math.min(k, this.pool[v]); most += m * v; k -= m; }
      return [least, most];
    }

    /** Can this region still keep its rule, going by the halves that are left? */
    holds(r) {
      if (!r.op) return true;
      if (r.op === "=") {
        const v = r.has.findIndex(Boolean);
        if (v < 0) return !r.left || this.pool.some((n) => n >= r.left);
        return r.has[v] === r.cells.length - r.left && this.pool[v] >= r.left;
      }
      if (r.op === "!=") return r.has.every((n) => n < 2) && this.pool.filter((n, v) => n && !r.has[v]).length >= r.left;
      const [least, most] = this.reach(r.left);
      if (r.op === "sum") return r.sum + least <= r.n && r.n <= r.sum + most;
      return r.op === "<" ? r.sum + least < r.n : r.sum + most > r.n;
    }
    allHold() { return this.regs.every((r) => this.holds(r)); }

    /** Every way to cover square i that keeps every rule within reach. */
    ways(i, enough = Infinity) {
      const out = [];
      if (this.val[i] >= 0) return out;
      for (const j of this.near[i]) {
        if (this.val[j] >= 0) continue;
        for (const t of this.types) {
          if (!t.n) continue;
          for (let turn = 0; turn < (t.a === t.b ? 1 : 2); turn++) {
            const mine = turn ? t.b : t.a, other = turn ? t.a : t.b;
            const p = i < j ? { i, j, a: mine, b: other } : { i: j, j: i, a: other, b: mine };
            this.put(p);
            const ok = this.holds(this.regOf[i]) && this.holds(this.regOf[j]) && this.allHold();
            this.take(p);
            if (ok) { out.push(p); if (out.length >= enough) return out; }
          }
        }
      }
      return out;
    }

    /** Which numbers each region could take next, as bits. A quick look, for choosing where to search. */
    masks() {
      for (const r of this.regs) {
        r.mask = 0;
        if (!r.left) continue;
        const [least, most] = this.reach(r.left - 1), first = r.has.findIndex(Boolean);
        for (let v = 0; v < 7; v++) {
          const s = r.sum + v;
          if (r.op === "=" ? first < 0 || v === first : r.op === "!=" ? !r.has[v] : r.op === "sum" ? s + least <= r.n && s + most >= r.n
            : r.op === "<" ? s + least < r.n : r.op === ">" ? s + most > r.n : true) r.mask |= 1 << v;
        }
      }
    }

    /** The open square with the fewest ways to cover it, or -1 when none is open, or -2 when one can't be covered. */
    tightest() {
      this.masks();
      let best = -1, least = Infinity;
      for (const i of this.cells) {
        if (this.val[i] >= 0) continue;
        const mine = this.regOf[i].mask;
        let n = 0;
        for (const j of this.near[i]) {
          if (this.val[j] >= 0) continue;
          const theirs = this.regOf[j].mask;
          for (const t of this.types) {
            if (!t.n) continue;
            if ((mine >> t.a) & (theirs >> t.b) & 1) n++;
            if (t.a !== t.b && (mine >> t.b) & (theirs >> t.a) & 1) n++;
          }
        }
        if (!n) return -2;
        if (n < least) { least = n; best = i; }
      }
      return best;
    }
  }

  /** What's wrong with the puzzle before any solving, or "". */
  function trouble(p) {
    const cells = p.region.filter((r) => r >= 0).length;
    if (!cells) return "empty";
    if (cells % 2) return "odd";
    if (p.dominoes.length * 2 < cells) return "few";
    if (p.dominoes.length * 2 > cells) return "many";
    return "";
  }

  /** Answers (lists of placements) that keep what's `placed`, up to `limit`. `gaveUp` is set on the list if time ran out. */
  function solveAll(p, limit = 2, ms = Infinity, placed = []) {
    const out = [];
    if (trouble(p)) return out;
    const board = new Board(p), way = placed.slice(), end = Date.now() + ms;
    placed.forEach((x) => board.put(x));
    let n = 0;
    const go = () => {
      if ((++n & 255) === 0 && Date.now() > end) { out.gaveUp = true; return true; }
      const i = board.tightest();
      if (i === -2) return false;
      if (i === -1) { out.push(way.slice()); return out.length >= limit; }
      for (const x of board.ways(i)) {
        board.put(x); way.push(x);
        const stop = go();
        board.take(x); way.pop();
        if (stop) return true;
      }
      return false;
    };
    if (board.allHold()) go();
    return out;
  }

  const same = (x, y) => x.i === y.i && x.j === y.j && x.a === y.a && x.b === y.b;

  /** What a region asks for, in words, to follow "its region must". */
  const RULE_TEXT = {
    "=": () => "be all the same", "!=": () => "be all different", sum: (n) => `add up to ${n}`,
    "<": (n) => `add up to less than ${n}`, ">": (n) => `add up to more than ${n}`,
  };

  /**
   * The next domino to place after `placed`, with `why`: one that can be worked out from what's there. When
   * nothing can, it takes one from the `answer`, with no `why`. Null when they're all down.
   */
  function next(p, placed, answer) {
    const board = new Board(p);
    placed.forEach((x) => board.put(x));
    const open = board.cells.filter((i) => board.val[i] < 0);
    if (!open.length) return null;
    const where = (i) => `row ${Math.floor(i / p.w) + 1}, column ${(i % p.w) + 1}`;
    const must = (i) => { const r = board.regOf[i]; return r.op && r.cells.length ? `, where its region must ${RULE_TEXT[r.op](r.n)}` : ""; };
    /** A placement forced by these ways of covering each open square, if there is one. */
    const forced = (waysAt, deep) => {
      for (const i of open) if (waysAt.get(i).length === 1) {
        const x = waysAt.get(i)[0];
        const j = x.i === i ? x.j : x.i, alone = board.near[i].filter((k) => board.val[k] < 0).length === 1;
        return { ...x, why: deep ? `Anything else on ${where(i)} leaves a square that can't be covered, or breaks a rule.`
          : `Nothing else fits on ${where(i)}${must(i) || (must(j) && `, next to ${where(j)}${must(j)}`)}${alone ? ". Only one square beside it is open" : ""}.` };
      }
      for (const t of board.types) if (t.n === 1) {
        const all = [];
        for (const list of waysAt.values()) for (const x of list) if (keyOf(x.a, x.b) === keyOf(t.a, t.b) && !all.some((y) => same(x, y))) all.push(x);
        if (all.length === 1) return { ...all[0], why: deep ? `Anywhere else, the ${nameOf(t.a, t.b)} leaves a square that can't be covered, or breaks a rule.` : `This is the only place left for the ${nameOf(t.a, t.b)}.` };
      }
      return null;
    };
    const plain = new Map(open.map((i) => [i, board.ways(i)]));
    const easy = forced(plain, false);
    if (easy) return easy;
    // One step further: leave out what would leave some other square with nothing to cover it.
    const fine = new Map();
    const works = (x) => {
      const key = [x.i, x.j, x.a, x.b].join();
      if (!fine.has(key)) {
        board.put(x);
        fine.set(key, board.tightest() !== -2 && open.every((k) => board.val[k] >= 0 || board.ways(k, 1).length));
        board.take(x);
      }
      return fine.get(key);
    };
    const deep = new Map(open.map((i) => [i, plain.get(i).filter(works)]));
    const hard = forced(deep, true);
    if (hard) return hard;
    // Too deep to explain: take the one from the answer with the fewest other ways.
    const left = answer.filter((x) => !placed.some((y) => same(x, y)));
    const ways = (x) => Math.min(deep.get(x.i).length, deep.get(x.j).length);
    return { ...left.reduce((x, y) => (ways(y) < ways(x) ? y : x)), why: "" };
  }

  /* ---------- puzzles as text ----------
     "AAB./.CCB A=12 B< C!= 01 34 56": the rows, with a letter for each region and a dot off the board, then the rules, then the dominoes. */

  const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  function parse(text, sizes = [6, 8, 10]) {
    const [shape, ...rest] = text.split(" ");
    const rows = shape.split("/"), across = Math.max(...rows.map((r) => r.length)), w = sizes.find((s) => s >= Math.max(across, rows.length));
    const top = Math.floor((w - rows.length) / 2), left = Math.floor((w - across) / 2), region = new Array(w * w).fill(-1);
    rows.forEach((row, r) => [...row].forEach((c, k) => { if (c !== ".") region[(top + r) * w + left + k] = LETTERS.indexOf(c); }));
    const rules = [], dominoes = [];
    for (const part of rest) {
      if (/^\d\d$/.test(part)) dominoes.push([+part[0], +part[1]]);
      else {
        const [, c, op, n] = part.match(/^([A-Za-z])(!=|=|<|>|\+)(\d*)$/);
        rules[LETTERS.indexOf(c)] = { op: op === "+" ? "sum" : op, n: +n };
      }
    }
    for (let r = 0; r <= Math.max(...region); r++) rules[r] = rules[r] || { op: "", n: 0 };
    return { w, region, rules, dominoes };
  }

  const api = { OPS, NEEDS, regionsOf, impossible, trouble, solveAll, next, parse, LETTERS, keyOf, nameOf, Board };
  if (typeof module !== "undefined") module.exports = api;
  else root.PipsSolver = api;
})(typeof window !== "undefined" ? window : globalThis);
