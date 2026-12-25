// PDF table to CSV / Excel: the parts that need no page.
//
// A PDF has no rows or columns, only pieces of text with a position (and
// sometimes ruling lines). This file rebuilds the grid from those positions and
// writes it out as CSV, TSV and the parts of an .xlsx file. The tool page is in
// pdftable.js; tests/pdftable.test.mjs runs this file directly in Node.
//
// All coordinates are in PDF points with y growing down the page.

const median = (list) => {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b);
  return s[s.length >> 1];
};
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const turn = (q, x, y) => (q === 0 ? [x, y] : q === 1 ? [y, -x] : q === 2 ? [-x, -y] : [-y, x]);

// ── Reading a page ──────────────────────────────────────────────────────────

// PDF.js often returns "Tea 1,200.00 5,000.00" as one piece with one width, so
// the place of each word has to be worked out. These are the Helvetica advance
// widths for ASCII 32 to 126; every font on the page is scaled to its own size.
const ADVANCE = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number);
const advance = (ch, mono) => (mono ? 600 : ADVANCE[ch.charCodeAt(0) - 32] || 556) / 1000;
const natural = (str, mono) => [...str].reduce((sum, ch) => sum + advance(ch, mono), 0);

function splitWords(piece) {
  const tokens = piece.str.split(/\s+/).filter(Boolean);
  const make = (s, x0, x1) => ({ s, x0, x1, y: piece.y, h: piece.h, id: piece.id, rtl: piece.rtl });
  if (tokens.length === 1) return [make(tokens[0], piece.x0, piece.x1)];
  const unit = piece.h * piece.scale;
  const width = piece.x1 - piece.x0;
  const space = advance(" ", piece.mono) * unit;
  let sizes = tokens.map((s) => natural(s, piece.mono) * unit);
  const gaps = tokens.slice(1).map(() => space);
  const sum = (list) => list.reduce((x, y) => x + y, 0);
  const spare = width - sum(sizes) - sum(gaps);
  if (spare > piece.h * 0.15) {
    // Extra room is a column gap, and the likely place for one is next to a number.
    const n = tokens.map(looksNumeric);
    const spots = [(i) => n[i] && n[i + 1], (i) => n[i] || n[i + 1], () => true].map((f) => gaps.map((_, i) => i).filter(f)).find((list) => list.length);
    for (const i of spots) gaps[i] += spare / spots.length;
  } else {
    const fit = width / (sum(sizes) + sum(gaps));
    sizes = sizes.map((w) => w * fit);
    gaps.forEach((_, i) => (gaps[i] *= fit));
  }
  let x = piece.x0;
  return tokens.map((s, i) => {
    const word = make(s, x, x + sizes[i]);
    x += sizes[i] + (gaps[i] || 0);
    return word;
  });
}

// textContent: page.getTextContent(). ops: page.getOperatorList() (optional).
// transform: page.getViewport({ scale: 1 }).transform. OPS: the PDF.js constants.
export function readPage({ number, textContent, transform, ops = null, OPS = {} }) {
  const scale = Math.hypot(transform[0], transform[1]);
  const pieces = [];
  let unreadable = 0;
  let total = 0;
  for (const item of textContent.items) {
    if (!item.str || !item.str.trim()) continue;
    const m = mul(transform, item.transform);
    const h = Math.hypot(m[2], m[3]);
    if (!h) continue;
    const angle = Math.atan2(m[1], m[0]) / (Math.PI / 2);
    const quarter = Math.round(angle);
    const chars = item.str.replace(/\s/g, "");
    total += chars.length;
    unreadable += (chars.match(/[\u0000-\u001f\u007f-\u009f\ue000-\uf8ff\ufffd]/g) || []).length;
    // Slanted text is a watermark or a stamp, not a cell.
    if (Math.abs(angle - quarter) > 0.03) continue;
    pieces.push({
      str: item.str, x: m[4], y: m[5], w: item.width * scale, h, q: ((quarter % 4) + 4) % 4, n: chars.length,
      rtl: item.dir === "rtl", font: item.fontName, mono: textContent.styles?.[item.fontName]?.fontFamily === "monospace",
    });
  }
  // A landscape table is often drawn sideways on a portrait page: turn the page
  // so that the direction most of the text runs in is left to right.
  const votes = [0, 0, 0, 0];
  for (const p of pieces) votes[p.q] += p.n;
  const q = votes.indexOf(Math.max(...votes));
  const seen = [];
  const frags = [];
  const typed = [];
  for (const p of pieces) {
    if (p.q !== q) continue;
    const [x, y] = turn(q, p.x, p.y);
    // Fake bold draws the same text twice, a hair apart.
    if (seen.some((s) => s.str === p.str && Math.abs(s.x - x) < p.h * 0.1 && Math.abs(s.y - y) < p.h * 0.1)) continue;
    // A row of dashes in a plain text report is a ruling line, not text.
    if (/^[-_=─━\s]{6,}$/.test(p.str)) {
      typed.push({ p: y - p.h * 0.3, a: x, b: x + p.w });
      continue;
    }
    seen.push({ str: p.str, x, y });
    if (seen.length > 40) seen.shift();
    frags.push({ str: p.str, x0: x, x1: x + p.w, y, h: p.h, rtl: p.rtl, mono: p.mono, font: p.font, id: frags.length });
  }
  const fonts = new Map();
  for (const f of frags) fonts.set(f.font, [...(fonts.get(f.font) || []), (f.x1 - f.x0) / (natural(f.str, f.mono) * f.h || 1)]);
  for (const [font, ratios] of fonts) fonts.set(font, median(ratios) || 1);
  for (const f of frags) f.scale = fonts.get(f.font);
  const rules = ops ? readRules(ops, OPS, transform, q) : { h: [], v: [] };
  rules.h.push(...typed);
  return { number, frags, rules, chars: total, garbled: total > 0 && unreadable / total > 0.2 };
}

// Straight horizontal and vertical lines, whether stroked or drawn as thin boxes.
function readRules(ops, OPS, transform, q) {
  const h = [];
  const v = [];
  const stack = [];
  let ctm = transform;
  const add = (ax, ay, bx, by) => {
    const [x0, y0] = turn(q, ...at(ctm, ax, ay));
    const [x1, y1] = turn(q, ...at(ctm, bx, by));
    if (Math.abs(y1 - y0) < 0.8 && Math.abs(x1 - x0) > 2) h.push({ p: (y0 + y1) / 2, a: Math.min(x0, x1), b: Math.max(x0, x1) });
    else if (Math.abs(x1 - x0) < 0.8 && Math.abs(y1 - y0) > 2) v.push({ p: (x0 + x1) / 2, a: Math.min(y0, y1), b: Math.max(y0, y1) });
  };
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const fills = new Set([OPS.fill, OPS.eoFill]);
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (args?.[0]) ctm = mul(ctm, args[0]);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === OPS.constructPath) {
      const [op, data, box] = args;
      if (strokes.has(op) && data?.[0]) {
        // Path data: 0 move, 1 line, 2 and 3 curves, 4 close.
        const d = data[0];
        let x = 0, y = 0, sx = 0, sy = 0;
        for (let k = 0; k < d.length; ) {
          const code = d[k++];
          if (code === 0) { x = sx = d[k++]; y = sy = d[k++]; }
          else if (code === 1) { add(x, y, d[k], d[k + 1]); x = d[k++]; y = d[k++]; }
          else if (code === 2) { x = d[k + 4]; y = d[k + 5]; k += 6; }
          else if (code === 3) { x = d[k + 2]; y = d[k + 3]; k += 4; }
          else if (code === 4) { add(x, y, sx, sy); x = sx; y = sy; }
          else break;
        }
      } else if (fills.has(op) && box) {
        const w = Math.abs(box[2] - box[0]), t = Math.abs(box[3] - box[1]);
        const midX = (box[0] + box[2]) / 2, midY = (box[1] + box[3]) / 2;
        if (t <= 2.5 && w > 6) add(box[0], midY, box[2], midY);
        else if (w <= 2.5 && t > 6) add(midX, box[1], midX, box[3]);
      }
    }
  }
  return { h: joinRules(h), v: joinRules(v) };
}

// Borders are usually drawn cell by cell, so join the pieces that line up.
function joinRules(list) {
  const groups = [];
  for (const r of [...list].sort((a, b) => a.p - b.p)) {
    const g = groups[groups.length - 1];
    if (g && r.p - g.p < 1.6) g.parts.push([r.a, r.b]);
    else groups.push({ p: r.p, parts: [[r.a, r.b]] });
  }
  return groups.flatMap((g) => {
    const out = [];
    for (const [a, b] of g.parts.sort((x, y) => x[0] - y[0])) {
      const last = out[out.length - 1];
      if (last && a - last.b < 4) last.b = Math.max(last.b, b);
      else out.push({ p: g.p, a, b });
    }
    return out;
  });
}

// ── Text lines ──────────────────────────────────────────────────────────────

const cellText = (words) => {
  if (words.length > 1 && words.filter((w) => w.rtl).length > words.length / 2) words = [...words].reverse();
  let out = "";
  let last = null;
  for (const w of words) {
    if (last && (last.id === w.id || Math.abs(w.x0 - last.x1) > w.h * 0.12)) out += " ";
    out += w.s;
    last = w;
  }
  return out;
};
const segment = (words) => ({ words, x0: words[0].x0, x1: Math.max(...words.map((w) => w.x1)), text: cellText(words) });

// Pieces whose baselines are within the tolerance form one line. Each line is
// cut into segments wherever there is a clear gap.
function textLines(page, rowTol) {
  const h = median(page.frags.map((f) => f.h)) || 10;
  const tol = rowTol || Math.max(1.2, h * 0.3);
  const lines = [];
  for (const f of [...page.frags].sort((a, b) => a.y - b.y || a.x0 - b.x0)) {
    const line = lines[lines.length - 1];
    if (line && f.y - line.y <= tol) line.frags.push(f);
    else lines.push({ y: f.y, frags: [f] });
  }
  return lines.map((line) => {
    const words = line.frags.flatMap(splitWords).sort((a, b) => a.x0 - b.x0);
    const segs = [];
    let cur = [words[0]];
    for (const w of words.slice(1)) {
      const prev = cur[cur.length - 1];
      if (w.id !== prev.id && w.x0 - prev.x1 > Math.max(w.h, prev.h) * 0.75) {
        segs.push(segment(cur));
        cur = [w];
      } else cur.push(w);
    }
    segs.push(segment(cur));
    return { y: median(line.frags.map((f) => f.y)), h: Math.max(...line.frags.map((f) => f.h)), segs, words, page: page.number };
  });
}

// ── Columns ─────────────────────────────────────────────────────────────────

const STEP = 0.5;

// A column gap is a strip that (almost) no full line writes in and that text
// sits on both sides of. Looking for the empty strip, rather than for lined-up
// left edges, treats left-aligned, centred and right-aligned columns alike.
function findGutters(lines, { slack = 0.06, minWidth = 0.35, support = 2 } = {}) {
  const multi = lines.filter((l) => l.segs.length > 1);
  if (!multi.length) return [];
  const counts = multi.map((l) => l.segs.length).sort((a, b) => a - b);
  const typical = counts[Math.floor((counts.length - 1) * 0.8)];
  const full = multi.filter((l) => l.segs.length >= Math.max(2, Math.ceil(typical * 0.5)));
  const h = median(full.map((l) => l.h));
  const x0 = Math.min(...full.map((l) => l.segs[0].x0));
  const x1 = Math.max(...full.map((l) => l.segs[l.segs.length - 1].x1));
  const bins = new Uint16Array(Math.max(1, Math.ceil((x1 - x0) / STEP)));
  for (const line of full) {
    let done = -1;
    for (const w of line.words) {
      const from = Math.max(done + 1, Math.floor((w.x0 - x0) / STEP));
      const to = Math.min(bins.length - 1, Math.ceil((w.x1 - x0) / STEP) - 1);
      for (let i = Math.max(0, from); i <= to; i++) bins[i]++;
      done = Math.max(done, to);
    }
  }
  const strips = (allowed) => {
    const list = [];
    for (let i = 0; i < bins.length; i++) {
      if (bins[i] > allowed) continue;
      let j = i;
      while (j + 1 < bins.length && bins[j + 1] <= allowed) j++;
      const [a, b] = [x0 + i * STEP, x0 + (j + 1) * STEP];
      if (b - a >= h * minWidth) list.push({ a, b, mid: (a + b) / 2 });
      i = j;
    }
    return list;
  };
  // Quite empty strips first. Then, in a long table, strips that only the odd
  // overflowing row writes in.
  const empty = strips(0);
  const allowed = Math.floor(full.length * slack);
  const nearly = allowed ? strips(allowed).filter((g) => !empty.some((e) => g.a < e.b && g.b > e.a)) : [];
  const out = [];
  for (const g of [...empty, ...nearly].sort((a, b) => a.mid - b.mid)) {
    const width = g.b - g.a;
    const signs = multi.map((l) => (l.segs.some((s, k) => k && l.segs[k - 1].x1 <= g.mid && s.x0 >= g.mid) ? 1 : numberGap(l, g.mid)));
    const hints = signs.filter(Boolean).length;
    const backers = hints >= 4 && hints >= multi.length * 0.6 ? hints : signs.filter((s) => s === 1).length;
    if (backers < Math.min(support, full.length) && !(backers && width > h * 1.5)) continue;
    g.score = (backers + 0.1) * Math.min(width, h * 2);
    out.push(g);
  }
  // Two text columns can sit so close that some row fills the gap completely.
  // If most rows still start a new piece of text at the same x, it is a column.
  const pieces = lines.flatMap((l) => l.segs.map((s, k) => ({ x0: s.x0, x1: s.x1, after: k > 0 }))).sort((a, b) => a.x0 - b.x0);
  for (let i = 0; i < pieces.length; ) {
    let j = i;
    while (j + 1 < pieces.length && pieces[j + 1].x0 - pieces[i].x0 < 1) j++;
    const group = pieces.slice(i, j + 1);
    const x = pieces[i].x0;
    i = j + 1;
    if (group.length < Math.max(4, full.length * 0.5) || group.filter((s) => s.after).length < 2) continue;
    if (x < x0 + h || out.some((g) => x > g.a && x < g.b + h * 0.6)) continue;
    // Right-aligned numbers of the same length share a left edge by chance.
    const ends = Math.max(...group.map((s) => pieces.filter((o) => Math.abs(o.x1 - s.x1) < 0.5).length));
    if (ends > group.length) continue;
    if (full.filter((l) => l.words.some((w) => w.x0 < x - h * 0.2 && w.x1 > x + h * 0.2)).length > full.length * 0.06) continue;
    out.push({ a: x - 0.6, b: x, mid: x - 0.3, hair: true, score: group.length * h * 0.1 });
  }
  return out.sort((a, b) => a.mid - b.mid);
}

// Tight tables leave less than a clear gap between a number and its neighbour.
// Returns 1 for a sure sign of a gap at x, 0.5 for a hint, 0 for none.
function numberGap(line, x) {
  const i = line.words.findIndex((w) => w.x0 >= x);
  if (i < 1) return 0;
  const a = line.words[i - 1], b = line.words[i];
  if (a.x1 > x) return 0;
  const [m, n] = [looksNumeric(a.s), looksNumeric(b.s)];
  if ((m && n) || ((m || n) && a.id !== b.id && b.x0 - a.x1 > b.h * 0.4)) return 1;
  return m || n ? 0.5 : 0;
}

const columnOf = (gutters, x) => {
  let c = 0;
  while (c < gutters.length && x > gutters[c].mid) c++;
  return c;
};

// Drop gaps that do not really separate two columns: nothing starts after them,
// they are only ever a normal space between two words (in a fixed-width font the
// spaces of repeated text line up), or a left-aligned heading merely sits beside
// its own right-aligned numbers.
function pruneGutters(gutters, lines) {
  let list = [...gutters];
  for (let changed = true; changed && list.length; ) {
    changed = false;
    const cells = lines.map((l) => placeLine(l, list));
    const firstData = cells.findIndex((row) => [...row.values()].some((c) => looksNumeric(c.text)));
    for (let c = 0; c < list.length && !changed; c++) {
      const has = (k) => cells.map((row, i) => (row.has(k) ? i : -1)).filter((i) => i >= 0);
      const left = has(c), right = has(c + 1);
      const headerOnly = (rows, k) => rows.length <= 3 && rows.every((i) => i < firstData || firstData < 0) && rows.every((i) => !looksNumeric(cells[i].get(k).text));
      const shared = left.filter((i) => right.includes(i));
      const both = shared.length > 0;
      const spaces = both && shared.every((i) => {
        const a = cells[i].get(c), b = cells[i].get(c + 1);
        return b.x0 - a.x1 < lines[i].h * 0.75 && !looksNumeric(a.text) && !looksNumeric(b.text);
      });
      if (!left.length || !right.length || spaces || (!both && firstData > 0 && headerOnly(left, c) !== headerOnly(right, c + 1))) {
        list.splice(c, 1);
        changed = true;
      }
    }
  }
  return list;
}

function columnsFor(lines, want = 0) {
  const auto = pruneGutters(findGutters(lines), lines);
  if (!want || want === auto.length + 1) return auto;
  // Fewer: keep the clearest gaps. More: add the next best places to cut, judged
  // by how many lines have a space there and how few would lose a word to it.
  if (want < auto.length + 1) return [...auto].sort((a, b) => b.score - a.score).slice(0, want - 1).sort((a, b) => a.mid - b.mid);
  const value = (g) =>
    lines.reduce((sum, l) => {
      const i = l.words.findIndex((w) => w.x1 > g.mid);
      return sum + (i < 0 ? 0 : l.words[i].x0 < g.mid ? -2 : i > 0 ? 1 : 0);
    }, 0);
  const extra = [0.06, 0.15, 0.34].flatMap((slack) => findGutters(lines, { slack, minWidth: 0.1, support: 0 }));
  const pool = [...auto];
  for (const g of extra.map((e) => ({ ...e, asked: true, worth: value(e) })).sort((a, b) => b.worth - a.worth)) {
    if (pool.length >= want - 1) break;
    if (pool.some((p) => g.a < p.b && g.b > p.a)) continue;
    const next = [...pool, g].sort((a, b) => a.mid - b.mid);
    const at = next.indexOf(g);
    const cells = lines.map((l) => placeLine(l, next));
    if ([at, at + 1].every((c) => cells.some((row) => row.has(c)))) pool.splice(0, pool.length, ...next);
  }
  return pool;
}

// Put the segments of one line into columns: Map(column -> { text, x0, x1, wide }).
// ruled(x, y) says whether a vertical line really passes at this height.
function placeLine(line, gutters, ruled = null) {
  const cells = new Map();
  const put = (c, words, wide) => {
    const cell = cells.get(c);
    if (cell) {
      cell.words.push(...words);
      cell.wide ||= wide;
    } else cells.set(c, { words: [...words], wide });
  };
  for (const seg of line.segs) {
    let run = [seg.words[0]];
    for (const w of [...seg.words.slice(1), null]) {
      if (w) {
        const prev = run[run.length - 1];
        const cut = gutters.find((g) => prev.x0 + prev.x1 < 2 * g.mid && w.x0 + w.x1 > 2 * g.mid);
        // Inside one piece of text a space that happens to fall on a column gap
        // is only a cut if a number starts or ends there.
        const real = cut && (ruled ? ruled(cut.mid, line.y - line.h * 0.3) : cut.asked ? w.x0 >= cut.mid - w.h * 0.3 : cut.hair ? Math.abs(w.x0 - cut.b) < w.h * 0.3 : prev.id !== w.id ? w.x0 - prev.x1 > w.h * 0.2 : looksNumeric(w.s) || looksNumeric(prev.s));
        if (!real) {
          run.push(w);
          continue;
        }
      }
      const first = columnOf(gutters, (run[0].x0 + run[0].x1) / 2);
      const last = columnOf(gutters, (run[run.length - 1].x0 + run[run.length - 1].x1) / 2);
      put(first, run, last > first);
      if (w) run = [w];
    }
  }
  for (const cell of cells.values()) {
    cell.words.sort((a, b) => a.x0 - b.x0);
    cell.text = cellText(cell.words);
    cell.x0 = cell.words[0].x0;
    cell.x1 = Math.max(...cell.words.map((w) => w.x1));
  }
  return cells;
}

// ── Finding tables on a page ────────────────────────────────────────────────

const cover = (parts, a, b) => parts.reduce((sum, r) => sum + Math.max(0, Math.min(r.b, b) - Math.max(r.a, a)), 0);

// Sets of crossing horizontal and vertical lines with at least two columns.
function ruledGrids({ h, v }) {
  const all = [...h.map((r) => ({ ...r, dir: "h" })), ...v.map((r) => ({ ...r, dir: "v" }))];
  if (h.length * v.length > 4e6) return [];
  const parent = all.map((_, i) => i);
  const root = (i) => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < h.length; i++)
    for (let j = 0; j < v.length; j++) {
      const a = h[i], b = v[j];
      if (b.p > a.a - 3 && b.p < a.b + 3 && a.p > b.a - 3 && a.p < b.b + 3) parent[root(i)] = root(h.length + j);
    }
  const sets = new Map();
  all.forEach((r, i) => {
    const key = root(i);
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(r);
  });
  const grids = [];
  for (const set of sets.values()) {
    const hs = set.filter((r) => r.dir === "h"), vs = set.filter((r) => r.dir === "v");
    if (hs.length < 2 || vs.length < 2) continue;
    const box = {
      x0: Math.min(...vs.map((r) => r.p), ...hs.map((r) => r.a)), x1: Math.max(...vs.map((r) => r.p), ...hs.map((r) => r.b)),
      y0: Math.min(...hs.map((r) => r.p), ...vs.map((r) => r.a)), y1: Math.max(...hs.map((r) => r.p), ...vs.map((r) => r.b)),
    };
    const spots = (list, a, b, share) => {
      const by = new Map();
      for (const r of list) by.set(r.p, [...(by.get(r.p) || []), r]);
      return [...by].filter(([, parts]) => cover(parts, a, b) >= (b - a) * share).map(([p]) => p).sort((p, r) => p - r);
    };
    const xs = spots(vs, box.y0, box.y1, 0.4).filter((x) => x > box.x0 + 4 && x < box.x1 - 4);
    if (!xs.length) continue;
    grids.push({ box, xs, ys: spots(hs, box.x0, box.x1, 0.45), vs });
  }
  return grids.sort((a, b) => a.box.y0 - b.box.y0);
}

function crossings(line, gutters) {
  return Math.max(...line.segs.map((s) => gutters.filter((g) => s.x0 < g.a && s.x1 > g.b).length));
}

function openRegions(lines, rules) {
  const regions = [];
  let cur = null;
  let pending = [];
  let above = [];
  const close = () => {
    if (!cur) return;
    // Wrapped text under the last row still belongs to it.
    let last = cur.lines[cur.lines.length - 1];
    for (const line of pending) {
      if (!cur.gutters.length || crossings(line, cur.gutters)) break;
      const loose = line.y - last.y > line.h * 1.6;
      if (loose && columnOf(cur.gutters, line.segs[0].x0) !== 0) break;
      if (columnOf(cur.gutters, line.segs[0].x0) === 0) {
        // In the first column it could also be a footnote, so it must be text
        // that did not fit on the line above.
        const first = (l) => l.segs[0].x1 < cur.gutters[0].mid && l.segs[0];
        const above = first(cur.lines.slice(-3).reverse().find(first) || last);
        const edge = Math.max(...cur.lines.map((l) => first(l)?.x1 || 0));
        const word = line.words[0];
        const steps = cur.lines.slice(1).map((l, i) => l.y - cur.lines[i].y);
        const entry = looksNumeric(line.segs[0].text) && above && looksNumeric(above.text) && line.y - last.y <= median(steps) * 1.1;
        if (!entry && (loose || !above || above.x1 + line.h * 0.25 + word.x1 - word.x0 < edge - line.h * 0.5)) break;
      }
      cur.lines.push(line);
      last = line;
    }
    above = pending.filter((l) => !cur.lines.includes(l));
    regions.push(cur);
    cur = null;
    pending = [];
  };
  const open = (line) => {
    cur = { page: line.page, lines: [line], gutters: findGutters([line]) };
  };
  for (const line of lines) {
    const multi = line.segs.length > 1;
    if (!cur) {
      if (multi) {
        open(line);
        cur.above = above;
        above = [];
      } else above.push(line);
      continue;
    }
    const prev = pending[pending.length - 1] || cur.lines[cur.lines.length - 1];
    const gaps = cur.lines.slice(1).map((l, i) => l.y - cur.lines[i].y);
    const limit = Math.max(line.h * 2.7, median(gaps) * 2.2);
    const wide = pending.filter((l) => crossings(l, cur.gutters)).length;
    if (line.y - prev.y > limit || wide > 1 || pending.length > 16) {
      close();
      if (multi) {
        open(line);
        cur.above = above;
        above = [];
      } else above.push(line);
      continue;
    }
    if (!multi) {
      pending.push(line);
      continue;
    }
    const cols = cur.gutters.length + 1;
    const segs = line.segs.length;
    let gutters = cur.gutters;
    let fits;
    if (segs < cols * 0.5) fits = crossings(line, cur.gutters) <= 1;
    else {
      gutters = findGutters([...cur.lines, line]);
      fits = cols >= segs * 0.5 && gutters.length + 1 >= Math.max(cols, segs) * 0.7;
      // A body row with blank cells may still be shorter than the heading.
      if (!fits && segs < cols) fits = crossings(line, cur.gutters) === 0;
    }
    if (fits) {
      cur.lines.push(...pending, line);
      cur.gutters = gutters;
      pending = [];
    } else {
      close();
      open(line);
      cur.above = above;
      above = [];
    }
  }
  close();
  for (const r of regions) {
    r.gutters = columnsFor(r.lines);
    // Wrapped cells can start above the first full line: a two-line heading, or
    // a row whose numbers are centred beside three lines of text.
    if (r.gutters.length) {
      const edge = Math.max(...r.lines.filter((l) => l.segs.length > 1 && l.segs[0].x1 < r.gutters[0].mid).map((l) => l.segs[0].x1));
      for (const line of [...(r.above || [])].reverse()) {
        const next = r.lines[0];
        if (next.y - line.y > line.h * 1.45 || crossings(line, r.gutters)) break;
        if (columnOf(r.gutters, line.segs[0].x0) === 0) {
          const below = r.lines.slice(0, 2).find((l) => l.segs[0].x1 < r.gutters[0].mid);
          const word = below?.words[0];
          if (!word || line.segs[0].x1 + line.h * 0.25 + word.x1 - word.x0 < edge - line.h * 0.5) break;
        }
        r.lines.unshift(line);
      }
    }
    const x0 = Math.min(...r.lines.map((l) => l.segs[0].x0)), x1 = Math.max(...r.lines.map((l) => l.segs[l.segs.length - 1].x1));
    const by = new Map();
    for (const rule of rules.h) by.set(rule.p, [...(by.get(rule.p) || []), rule]);
    r.ys = [...by].filter(([p, parts]) => p > r.lines[0].y && cover(parts, x0, x1) > (x1 - x0) * 0.7).map(([p]) => p).sort((a, b) => a - b);
  }
  return regions;
}

function findRegions(page, rowTol) {
  if (!page.frags.length || page.garbled) return [];
  const grids = ruledGrids(page.rules);
  const inside = (f, { box }) => (f.x0 + f.x1) / 2 > box.x0 - 1 && (f.x0 + f.x1) / 2 < box.x1 + 1 && f.y - f.h * 0.3 > box.y0 && f.y - f.h * 0.3 < box.y1;
  const regions = [];
  let rest = page.frags;
  for (const grid of grids) {
    const mine = rest.filter((f) => inside(f, grid));
    if (!mine.length) continue;
    rest = rest.filter((f) => !inside(f, grid));
    const lines = textLines({ ...page, frags: mine }, rowTol);
    const gutters = grid.xs.map((x) => ({ a: x, b: x, mid: x }));
    const ruled = (x, y) => grid.vs.some((r) => Math.abs(r.p - x) < 2 && y > r.a - 1 && y < r.b + 1);
    regions.push({ page: page.number, lines, gutters, ys: grid.ys, ruled, top: grid.box.y0 });
  }
  if (rest.length) {
    const open = openRegions(textLines({ ...page, frags: rest }, rowTol), page.rules);
    // Text beside or between ruled tables must not join up across them.
    regions.push(...open.map((r) => ({ ...r, ruled: null, top: r.lines[0].y - r.lines[0].h })));
  }
  return regions.sort((a, b) => a.top - b.top);
}

// ── Numbers and dates ───────────────────────────────────────────────────────

const MONEY = "(?:₹|\\$|€|£|¥|Rs\\.?|INR|USD|EUR|GBP)";
const LOOSE = new RegExp(`^[-−+(]?\\s*${MONEY}?\\s*[-−+(]?\\s*\\d[\\d.,'\\u00a0\\u202f]*\\s*\\)?\\s*(?:%|-|−|Cr\\.?|Dr\\.?)?\\)?$`, "i");
const DATE = /^(\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[- /.]?[A-Za-z]{3,9}[- /.,]*\d{2,4}|[A-Za-z]{3,9}\.? \d{1,2},? \d{2,4})$/;
export const looksNumeric = (text) => LOOSE.test(text.trim()) || DATE.test(text.trim());

// Reads an amount only when the grouping is right, so that nothing else (a date,
// a phone number, "1,2,3") ever turns into a number by accident.
// Returns { value, format } where format is an Excel number format, or null.
export function parseAmount(text, decimal = ".") {
  let s = String(text).trim().replace(/[\u00a0\u202f]/g, " ").replace(/−/g, "-");
  if (!/\d/.test(s) || s.length > 40) return null;
  let negative = false;
  let brackets = false;
  let match = s.match(/^\((.+)\)$/);
  if (match) {
    negative = brackets = true;
    s = match[1].trim();
  }
  const sign = () => {
    const m = s.match(/^-\s?(.+)$/);
    if (!m) return true;
    if (negative) return false;
    negative = true;
    s = m[1];
    return true;
  };
  if (!sign()) return null;
  let symbol = "";
  match = s.match(new RegExp(`^(${MONEY})\\s?(.+)$`, "i"));
  if (match) {
    symbol = match[1];
    s = match[2];
    if (!sign()) return null;
  }
  match = s.match(/^(.*\d)-$/);
  if (match) {
    if (negative) return null;
    negative = true;
    s = match[1];
  }
  let percent = false;
  match = s.match(/^(.*\d)\s?%$/);
  if (match) {
    if (symbol) return null;
    percent = true;
    s = match[1];
  }
  const [group, point] = decimal === "," ? ["\\.", ","] : [",", "\\."];
  const western = `\\d{1,3}(?:${group}\\d{3})+`;
  const indian = `\\d{1,2}(?:${group}\\d{2})+${group}\\d{3}`;
  match = s.match(new RegExp(`^(\\d+|${western}|${indian})(?:${point}(\\d+))?$`));
  if (!match) return null;
  const whole = match[1];
  const fraction = match[2] || "";
  const digits = whole.replace(/\D/g, "");
  // 007 is a code, not seven. Beyond 15 digits Excel would change the number.
  if (/^0\d/.test(digits) || (digits + fraction).replace(/^0+/, "").length > 15) return null;
  let value = Number(`${digits}${fraction ? "." + fraction : ""}`);
  if (percent) value = Number(`${digits}${fraction ? "." + fraction : ""}e-2`);
  let format = "0";
  if (/\D/.test(whole)) {
    const parts = whole.split(/\D/);
    format = parts.slice(1, -1).some((p) => p.length === 2) || (parts.length > 2 && parts[1].length === 2) ? "##\\,".repeat(parts.length - 1) + "##0" : "#,##0";
  }
  if (fraction) format += "." + "0".repeat(fraction.length);
  if (percent) format += "%";
  if (symbol) format = `"${symbol} "`.replace(/([₹$€£¥]) "/, '$1"') + format;
  if (brackets) format = `${format};(${format})`;
  return { value: negative && value ? -value : value, format };
}

// Which decimal mark the table uses. Only an unmistakable "1.234,56" or "12,50" says comma.
export function guessDecimal(rows) {
  let comma = 0;
  let point = 0;
  for (const cell of rows.flat()) {
    if (/^\D{0,4}\d{1,3}(\.\d{3})*,\d{1,2}\D{0,3}$/.test(cell)) comma++;
    else if (/^\D{0,4}\d[\d,]*\.\d{1,2}\D{0,3}$/.test(cell)) point++;
  }
  return comma > point ? "," : ".";
}

// Digits that a spreadsheet would damage: leading zeros or more than 15 digits.
const fragile = (text) => /^\d+$/.test(text) && (/^0\d/.test(text) || text.length > 15);
const longId = (text) => fragile(text) || /^\d{11,}$/.test(text);
export const fragileCells = (rows) => rows.flat().filter((cell) => fragile(cell.replace(/[ -]/g, ""))).length;

// ── Rows ────────────────────────────────────────────────────────────────────

function rowBuilder(lines, gutters, ruled, hint = 0) {
  const width = gutters.length + 1;
  const placed = lines.map((line) => ({ line, cells: placeLine(line, gutters, ruled) }));
  const column = Array.from({ length: width }, (_, c) => placed.map((p) => p.cells.get(c)).filter((x) => x && !x.wide));
  const right = column.map((list) => Math.max(-Infinity, ...list.map((x) => x.x1)));
  const numeric = column.map((list) => list.length > 0 && list.filter((x) => looksNumeric(x.text)).length >= list.length * 0.5);
  // Text only wraps when the next word would not have fitted on the line.
  const wraps = (c, above, below) => {
    const a = above.cells.get(c), b = below.cells.get(c);
    if (!a || !b || (numeric[c] && looksNumeric(b.text))) return false;
    const first = b.words[0];
    return a.x1 + above.line.h * 0.25 + (first.x1 - first.x0) >= right[c] - above.line.h * 0.5;
  };
  // Two lines cannot be one row if both hold their own value in shared columns.
  // byRules: horizontal lines already say that this is one row.
  const clash = (group, byRules = false) => {
    for (let i = 0; i < group.length; i++)
      for (let j = i + 1; j < group.length; j++) {
        const shared = [...group[i].cells.keys()].filter((c) => group[j].cells.has(c));
        if (shared.some((c) => numeric[c] && looksNumeric(group[i].cells.get(c).text) && looksNumeric(group[j].cells.get(c).text))) return true;
        // A heading and the number under it are not one cell either.
        const mixed = shared.filter((c) => numeric[c] && looksNumeric(group[i].cells.get(c).text) !== looksNumeric(group[j].cells.get(c).text)).length;
        if (mixed && (group[i] === placed[0] || (shared.length > 1 && mixed > (byRules ? 1 : 0)))) return true;
        if (group.slice(i + 1, j).some((p) => shared.some((c) => p.cells.has(c)))) continue;
        if (!byRules && shared.length > 1 && shared.includes(0) && !shared.every((c) => wraps(c, group[i], group[j]))) return true;
      }
    return false;
  };
  // No lines to go by: use the spacing if it has a clear tight and loose size,
  // otherwise decide line by line.
  let spacing = hint;
  const group = (list) => {
    if (list.length < 2) return list.length ? [list] : [];
    const h = median(list.map((p) => p.line.h));
    const gaps = list.slice(1).map((p, i) => p.line.y - list[i].line.y);
    const sizes = [...new Set(gaps.map((g) => Math.round(g * 4) / 4))].sort((a, b) => a - b);
    const limits = sizes.slice(1).map((b, i) => ({ ratio: b / sizes[i], limit: (b + sizes[i]) / 2, a: sizes[i] }))
      .filter((x) => x.ratio >= 1.15 && x.a <= h * 1.6);
    // A page with two or three rows says little; go by the longest page.
    if (hint) limits.push({ ratio: Infinity, limit: hint });
    // Of the splits that make sense, take the one that leaves the fewest rows
    // with nothing but a stray line of text, then the clearest one.
    let best = null;
    for (const { limit, ratio } of limits) {
      const out = [[list[0]]];
      gaps.forEach((g, i) => (g > limit ? out.push([list[i + 1]]) : out[out.length - 1].push(list[i + 1])));
      if (out.some(clash)) continue;
      const stray = out.filter((g) => !g.some((p) => p.cells.has(0)) || new Set(g.flatMap((p) => [...p.cells.keys()])).size < 2).length;
      if (!best || stray < best.stray || (stray === best.stray && ratio > best.ratio)) best = { out, stray, ratio, limit };
    }
    if (best) spacing = best.limit;
    return best ? best.out : byLine(list);
  };
  const byLine = (list) => {
    const out = [[list[0]]];
    for (let i = 1; i < list.length; i++) {
      const row = out[out.length - 1];
      const line = list[i];
      const prev = row[row.length - 1];
      const keys = [...line.cells.keys()];
      const has = (c) => row.some((p) => p.cells.has(c));
      const holdsNumber = keys.some((c) => numeric[c] && looksNumeric(line.cells.get(c).text));
      const close = line.line.y - prev.line.y <= line.line.h * 1.8;
      const text = !holdsNumber && keys.every(has) && ![...line.cells.values()].some((x) => x.wide);
      const alone = keys.length === 1 && keys[0] !== 0;
      const wrapped = keys.every((c) => {
        const above = [...row].reverse().find((p) => p.cells.has(c));
        return above && wraps(c, above, line);
      });
      if (close && text && (alone || wrapped)) row.push(line);
      else out.push([line]);
    }
    return out;
  };
  const toRow = (g) => {
    const row = Array(width).fill("");
    for (const p of g) for (const [c, cell] of p.cells) row[c] += (row[c] ? " " : "") + cell.text;
    return row;
  };
  return { placed, numeric, clash, group, toRow, spacing: () => spacing };
}

const headingLike = (row, numeric) => row.filter(Boolean).length > 1 && row.every((cell, c) => !cell || !looksNumeric(cell)) && row.some((cell, c) => cell && numeric[c]);

// Said instead of a spacing when lines are drawn between the rows.
const RULES = -1;

// One region of a table to rows of text.
function regionRows(region, gutters, own, hint = 0, head = null) {
  const ruled = own ? region.ruled : null;
  const build = rowBuilder(region.lines, gutters, ruled, hint === RULES ? 0 : hint);
  const bands = [];
  for (const p of build.placed) {
    const middle = p.line.y - p.line.h * 0.3;
    // A heading repeated at the top of a page is always a row of its own.
    const title = head && p === build.placed[0] && same(head, build.toRow([p]));
    const band = title ? -1 : region.ys.filter((y) => y < middle).length;
    if (bands.length && bands[bands.length - 1].band === band) bands[bands.length - 1].list.push(p);
    else bands.push({ band, list: [p] });
  }
  // Lines under every row decide the rows. A few lines (under the heading, above
  // the total) only stop rows from joining across them.
  const many = bands.filter((b) => b.list.length > 1);
  const clashes = many.filter((b) => build.clash(b.list, own && !!region.ruled)).length;
  const perRow = hint === RULES || (bands.length - clashes > 2 && clashes <= Math.max(1, many.length * 0.25));
  const groups = bands.flatMap((b) => (perRow && !build.clash(b.list, own && !!region.ruled) ? [b.list] : build.group(b.list)));
  const rows = groups.map(build.toRow);
  // "Cheque" printed above "Date   No.   Amount": one heading on two lines.
  if (groups.length > 2 && !rows[0][0] && rows[1][0] && !perRow) {
    const [a, b] = groups;
    const tight = b[0].line.y - a[a.length - 1].line.y <= a[0].line.h * 1.5;
    const flat = a.every((p) => [...p.cells.values()].every((c) => !c.wide));
    if (tight && flat && !rows[0].some(looksNumeric) && !rows[1].some(looksNumeric) && rows[0].filter(Boolean).length < rows[1].filter(Boolean).length) {
      rows.splice(0, 2, build.toRow([...a, ...b]));
    }
  }
  return { rows, numeric: build.numeric, spacing: perRow ? RULES : build.spacing() };
}

const same = (a, b) => a.length === b.length && a.every((cell, i) => cell.replace(/\s/g, "") === b[i].replace(/\s/g, ""));

// ── Public: find tables, then build one ─────────────────────────────────────

// Returns tables as { pages, regions, ruled, gutters }. Build each with buildTable().
export function findTables(pages, { rowTol = 0, join = true } = {}) {
  const chains = [];
  for (const page of pages) {
    const found = findRegions(page, rowTol).filter((r) => r.lines.length && r.gutters.length);
    // Page headers and footers can look like tiny tables, so of all the pairs that
    // fit together take the longest one.
    const size = (c) => c.regions.reduce((n, r) => n + r.lines.length, 0);
    const before = join ? chains.filter((c) => c.regions[c.regions.length - 1].page === page.number - 1).sort((a, b) => size(b) - size(a)) : [];
    let tail = null;
    let carry = null;
    for (const c of before) {
      carry = found.filter((r) => continues(c, r)).sort((a, b) => b.lines.length - a.lines.length)[0];
      if (carry) {
        tail = c;
        break;
      }
    }
    for (const r of found) {
      const last = chains[chains.length - 1];
      if (r === carry) tail.regions.push(r);
      // A ruled heading drawn as its own box, right above the ruled body.
      else if (r.ruled && last?.ruled && last.regions[last.regions.length - 1].page === r.page && alike(last.gutters, r.gutters) && r.top - Math.max(...last.regions[last.regions.length - 1].ys) < 6) {
        const into = last.regions[last.regions.length - 1];
        into.ys = [...into.ys, ...r.ys].sort((a, b) => a - b);
        into.lines.push(...r.lines);
        const [first, second] = [into.ruled, r.ruled];
        into.ruled = (x, y) => first(x, y) || second(x, y);
      } else chains.push({ regions: [r], ruled: !!r.ruled, gutters: r.gutters });
    }
    if (carry && !tail.ruled) tail.gutters = columnsFor(sample(tail));
  }
  for (const c of chains) if (!c.ruled && c.regions.length > 1) c.gutters = columnsFor(c.regions.flatMap((r) => r.lines));
  return chains.filter(isTable).map((c) => ({ ...c, pages: [...new Set(c.regions.map((r) => r.page))] }));
}

// The start and the end of a long table are enough to judge the next page by.
const sample = (chain) => {
  const lines = chain.regions.flatMap((r) => r.lines);
  return lines.length > 400 ? [...lines.slice(0, 200), ...lines.slice(-200)] : lines;
};
const alike = (a, b) => a.length === b.length && a.every((g, i) => Math.abs(g.mid - b[i].mid) < 4);

function continues(chain, region) {
  if (chain.ruled !== !!region.ruled) return false;
  const last = chain.regions[chain.regions.length - 1];
  const a = regionRows(last, chain.gutters, true);
  if (chain.ruled) {
    if (!alike(chain.gutters, region.gutters)) return false;
  } else {
    const cols = Math.max(chain.gutters.length, region.gutters.length);
    if (Math.min(chain.gutters.length, region.gutters.length) + 1 < (cols + 1) * 0.6) return false;
    if (columnsFor([...sample(chain), ...region.lines]).length < cols) return false;
  }
  // A different heading means a different table.
  const head = regionRows(chain.regions[0], chain.gutters, true).rows[0];
  const b = regionRows(region, chain.ruled ? region.gutters : chain.gutters, true, 0, head);
  const isHead = headingLike(b.rows[0], a.numeric) && headingLike(head, a.numeric);
  return !isHead || same(head, b.rows[0]);
}

function isTable(chain) {
  const { rows } = buildTable(chain, { dropHeads: false });
  const cols = chain.gutters.length + 1;
  const filled = rows.flat().filter(Boolean);
  if (rows.length < 2 || filled.length < 4) return false;
  if (chain.ruled) return true;
  if (rows.length < 3 && cols < 3) return false;
  // Two columns of prose also line up. Tables have short cells or numbers.
  const long = filled.filter((cell) => cell.length > 32 && /\s/.test(cell)).length / filled.length;
  const numbers = filled.filter(looksNumeric).length / filled.length;
  return !(long > 0.5 && numbers < 0.15);
}

// columns: 0 for automatic. Returns { rows, columns, heads } where heads is how
// many repeated heading rows were left out.
export function buildTable(table, { columns = 0, dropHeads = true } = {}) {
  const own = !columns || columns === table.gutters.length + 1;
  const all = table.regions.flatMap((r) => r.lines);
  const gutters = own ? table.gutters : columnsFor(all, columns);
  let rows = [];
  let heads = 0;
  let head = null;
  let numeric = null;
  const gaps = (region) => (own && table.ruled ? region.gutters : gutters);
  const longest = table.regions.reduce((a, b) => (b.lines.length > a.lines.length ? b : a));
  const hint = table.regions.length > 1 ? regionRows(longest, gaps(longest), own).spacing : 0;
  table.regions.forEach((region, i) => {
    const part = regionRows(region, gaps(region), own, region === longest ? 0 : hint, head?.[0]);
    if (!i) {
      rows = part.rows;
      numeric = part.numeric;
      // The heading block: everything above the first row that holds a number.
      const data = rows.findIndex((row) => row.some(looksNumeric));
      head = rows.slice(0, Math.max(1, Math.min(3, data)));
      return;
    }
    let next = part.rows;
    if (dropHeads) {
      let k = 0;
      while (k < head.length && next[k] && same(head[k], next[k])) k++;
      next = next.slice(k);
      heads += k;
    }
    // A cell that wrapped over the page break: text only, nothing in column one.
    const first = next[0];
    const prev = rows[rows.length - 1];
    if (first && prev && !first[0] && first.filter(Boolean).length === 1 && first.every((cell, c) => !cell || (prev[c] && !numeric[c] && !looksNumeric(cell)))) {
      rows[rows.length - 1] = prev.map((cell, c) => (first[c] ? `${cell} ${first[c]}` : cell));
      next = next.slice(1);
    }
    rows = rows.concat(next);
  });
  return { rows, columns: gutters.length + 1, heads };
}

// ── Fixing the grid by hand ─────────────────────────────────────────────────

const glue = (a, b) => [a, b].filter(Boolean).join(" ");
export const edit = {
  // Make the first n rows into one heading row.
  heading: (rows, n) => (n < 2 || rows.length < 2 ? rows : [rows.slice(0, n).reduce((a, b) => a.map((cell, c) => glue(cell, b[c]))), ...rows.slice(n)]),
  mergeColumn: (rows, c) => rows.map((row) => [...row.slice(0, c), glue(row[c], row[c + 1]), ...row.slice(c + 2)]),
  splitColumn: (rows, c, last = false) =>
    rows.map((row) => {
      const cut = last ? row[c].lastIndexOf(" ") : row[c].indexOf(" ");
      const parts = cut < 0 ? [row[c], ""] : [row[c].slice(0, cut), row[c].slice(cut + 1)];
      return [...row.slice(0, c), ...parts, ...row.slice(c + 1)];
    }),
  deleteColumn: (rows, c) => rows.map((row) => row.filter((_, i) => i !== c)),
  mergeRow: (rows, r) => rows.flatMap((row, i) => (i === r - 1 ? [row.map((cell, c) => glue(cell, rows[r][c]))] : i === r ? [] : [row])),
  deleteRow: (rows, r) => rows.filter((_, i) => i !== r),
  addRow: (rows, r) => [...rows.slice(0, r + 1), rows[0].map(() => ""), ...rows.slice(r + 1)],
};

// Which columns hold numbers, and which cells in them do not fit in. The page
// marks those, because that is where a wrong column shows first.
export function reviewColumns(rows, head = 1) {
  const width = rows[0]?.length || 0;
  const body = rows.slice(head);
  const numeric = [];
  const odd = [];
  for (let c = 0; c < width; c++) {
    const cells = body.map((row) => row[c]).filter((cell) => cell && !/^[-–—]+$/.test(cell) && !/^(nil|n\/?a)$/i.test(cell));
    const good = cells.filter(looksNumeric).length;
    numeric[c] = cells.length > 0 && good >= cells.length * 0.75;
    if (!numeric[c]) continue;
    body.forEach((row, r) => {
      const cell = row[c];
      if (cell && !looksNumeric(cell) && !/^[-–—]+$/.test(cell) && !/^(nil|n\/?a)$/i.test(cell)) odd.push([r + head, c]);
    });
  }
  return { numeric, odd };
}

// ── Writing files ───────────────────────────────────────────────────────────

// A cell that starts with = + - or @ can run as a formula when a CSV is opened.
// Negative amounts, a lone dash and phone numbers cannot, so they stay as they are.
export function safeCell(text, decimal = ".") {
  if (!/^\s*[=+\-@＝＋－＠\t\r]/.test(text)) return text;
  const s = text.trim();
  if (/^-+$/.test(s) || /^\+\d[\d ]*$/.test(s) || parseAmount(s, decimal) || (s[0] === "+" && parseAmount(s.slice(1), decimal))) return text;
  return "'" + text;
}
const delimited = (rows, sep, eol, decimal) =>
  rows
    .map((row) =>
      row
        .map((cell) => {
          const s = safeCell(cell, decimal);
          return s.includes(sep) || /["\r\n]/.test(s) || (sep === "," && /^\s|\s$/.test(s)) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(sep),
    )
    .join(eol);
// The byte order mark is what makes Excel read the file as UTF-8.
export const toCsv = (rows, decimal = ".") => "\ufeff" + delimited(rows, ",", "\r\n", decimal) + "\r\n";
export const toTsv = (rows, decimal = ".") => delimited(rows, "\t", "\n", decimal);

const xml = (s) =>
  s
    // XML 1.0 cannot hold control characters or lone surrogates at all.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    // Excel reads _x0041_ as an escaped letter, so escape the underscore itself.
    .replace(/_x(?=[0-9a-f]{4}_)/gi, "_x005F_x")
    .replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const columnName = (c) => (c < 26 ? "" : columnName(Math.floor(c / 26) - 1)) + String.fromCharCode(65 + (c % 26));

// Text stays text and is never a formula. Amounts become real numbers that keep
// their own look, unless the column holds codes such as 00123 or 16-digit ids.
export function sheetCells(rows, { numbers = true, decimal = ".", head = 1 } = {}) {
  const width = Math.max(0, ...rows.map((row) => row.length));
  const ids = Array.from({ length: width }, (_, c) => rows.slice(head).some((row) => longId(row[c] || "")));
  return rows.map((row, r) =>
    row.map((text, c) => {
      if (!numbers || r < head || !text || (ids[c] && /^\d+$/.test(text))) return { text };
      const amount = parseAmount(text, decimal);
      return amount ? { ...amount, text } : { text };
    }),
  );
}

// sheets: [{ name, rows, head, decimal }]. Returns [{ name, text }] for the zip writer.
export function xlsxParts(sheets, options = {}) {
  const formats = [];
  const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const top = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const used = new Set();
  const pages = sheets.map(({ name, rows, head = 1, decimal = "." }, i) => {
    let title = name.replace(/[\\/?*[\]:]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 28) || `Table ${i + 1}`;
    while (used.has(title.toLowerCase())) title = `${title.slice(0, 25)} ${i + 1}`;
    used.add(title.toLowerCase());
    const width = Math.max(1, ...rows.map((row) => row.length));
    const cols = Array.from({ length: width }, (_, c) => Math.min(60, Math.max(8, ...rows.slice(0, 500).map((row) => (row[c] || "").length + 2))));
    const body = sheetCells(rows, { numbers: true, ...options, head, decimal })
      .map((row, r) => {
        const cells = row.map((cell, c) => {
          const ref = columnName(c) + (r + 1);
          if (!cell.text) return "";
          if (cell.format) {
            let style = formats.indexOf(cell.format);
            if (style < 0) style = formats.push(cell.format) - 1;
            return `<c r="${ref}" s="${style + 3}"><v>${cell.value}</v></c>`;
          }
          return `<c r="${ref}" s="${r < head ? 2 : 1}" t="inlineStr"><is><t xml:space="preserve">${xml(cell.text)}</t></is></c>`;
        });
        return `<row r="${r + 1}">${cells.join("")}</row>`;
      })
      .join("");
    const pane = head && rows.length > head ? `<pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/>` : "";
    return {
      title,
      text: `${top}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"${i ? "" : ' tabSelected="1"'}>${pane}</sheetView></sheetViews><cols>${cols.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${body}</sheetData></worksheet>`,
    };
  });
  // Style 1 is text (format 49, "@"), 2 is a bold heading, 3 and up are the number formats.
  const styles = `${top}<styleSheet xmlns="${NS}">${formats.length ? `<numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join("")}</numFmts>` : ""}<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${formats.length + 3}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>${formats.map((_, i) => `<xf numFmtId="${164 + i}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return [
    { name: "[Content_Types].xml", text: `${top}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${pages.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}.worksheet+xml"/>`).join("")}</Types>` },
    { name: "_rels/.rels", text: `${top}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", text: `${top}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${pages.map((p, i) => `<sheet name="${xml(p.title)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", text: `${top}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${pages.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${pages.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", text: styles },
    ...pages.map((p, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, text: p.text })),
  ];
}
