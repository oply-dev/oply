import { $, esc, io, pane } from "./common.js";
import { pageText, pdfjs } from "./pdf.js";
import { diffSeq } from "./text.js";

const CONTEXT = 2; // unchanged lines shown above and below each change
const MAX_CELLS = 1000000; // the most diffSeq compares before it gives up
const SIDES = { a: "original", b: "changed" };
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const pageList = (pages) => (pages.length > 10 ? plural(pages.length, "page") : `page${pages.length === 1 ? "" : "s"} ${pages.join(", ")}`);
// Two exports of one document can differ only in ligatures: "ﬁ" and "fi" are the same text.
const plain = (text) => text.replace(/[\uFB00-\uFB06]/g, (c) => c.normalize("NFKC"));

// Pairs [i, j] of equal entries, in order. diffSeq does the work. Lists that are too
// long for it are first cut at the entries that appear exactly once on both sides.
function align(a, b) {
  const pairs = [];
  const walk = (i, iEnd, j, jEnd) => {
    while (i < iEnd && j < jEnd && a[i] === b[j]) pairs.push([i++, j++]);
    let tail = 0;
    while (i < iEnd - tail && j < jEnd - tail && a[iEnd - tail - 1] === b[jEnd - tail - 1]) tail++;
    iEnd -= tail;
    jEnd -= tail;
    if (i < iEnd && j < jEnd) {
      if ((iEnd - i) * (jEnd - j) <= MAX_CELLS) {
        let x = i, y = j;
        for (const { type } of diffSeq(a.slice(i, iEnd), b.slice(j, jEnd))) {
          if (type === "same") pairs.push([x++, y++]);
          else if (type === "remove") x++;
          else y++;
        }
      } else {
        const cuts = anchors(i, iEnd, j, jEnd);
        let x = i, y = j;
        for (const [ci, cj] of cuts) {
          walk(x, ci, y, cj);
          pairs.push([ci, cj]);
          x = ci + 1;
          y = cj + 1;
        }
        if (cuts.length) walk(x, iEnd, y, jEnd);
      }
    }
    for (let k = 0; k < tail; k++) pairs.push([iEnd + k, jEnd + k]);
  };
  // The longest run of once-only entries that keeps the same order on both sides.
  const anchors = (i, iEnd, j, jEnd) => {
    const once = (list, from, to) => {
      const at = new Map();
      for (let k = from; k < to; k++) at.set(list[k], at.has(list[k]) ? -1 : k);
      return at;
    };
    const right = once(b, j, jEnd);
    const piles = [];
    for (const [value, ai] of once(a, i, iEnd)) {
      const bj = right.get(value) ?? -1;
      if (ai < 0 || bj < 0) continue;
      let low = 0, high = piles.length;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (piles[mid].bj < bj) low = mid + 1;
        else high = mid;
      }
      piles[low] = { ai, bj, before: piles[low - 1] };
    }
    const out = [];
    for (let at = piles.at(-1); at; at = at.before) out.push([at.ai, at.bj]);
    return out.reverse();
  };
  walk(0, a.length, 0, b.length);
  return pairs;
}

// Mark the words of a changed block that have no partner on the other side. The block
// is compared as one run of words, so text that only moved to another line stays unmarked.
function markWords(removed, added) {
  const split = (lines) => lines.flatMap((line) => (line.words = line.text.split(" ").map((text) => ({ text, key: plain(text), changed: true }))));
  const a = split(removed), b = split(added);
  for (const [i, j] of align(a.map((w) => w.key), b.map((w) => w.key))) a[i].changed = b[j].changed = false;
  const count = (words) => words.filter((w) => w.changed).length;
  return { removed, added, minus: count(a), plus: count(b) };
}

// Lines are { text, page }. Returns blocks in reading order: { same } or a change from markWords.
export function compareLines(a, b) {
  const blocks = [];
  let rewrapped = false;
  const same = (lines) => {
    if (!lines.length) return;
    const last = blocks.at(-1);
    if (last?.same) last.same.push(...lines);
    else blocks.push({ same: [...lines] });
  };
  let i = 0, j = 0;
  for (const [x, y] of [...align(a.map((l) => plain(l.text)), b.map((l) => plain(l.text))), [a.length, b.length]]) {
    if (x > i || y > j) {
      const change = markWords(a.slice(i, x), b.slice(j, y));
      if (change.minus || change.plus) blocks.push(change);
      else {
        rewrapped = true;
        same(change.added);
      }
    }
    if (y < b.length) same([b[y]]);
    i = x + 1;
    j = y + 1;
  }
  return { blocks, rewrapped };
}

const pdfcompare = {
  id: "pdfcompare",
  name: "Compare PDFs",
  desc: "See which words changed between two versions of a PDF, page by page.",
  category: "PDF",
  icon: "≠",
  render(root) {
    const picker = (side, label) => `<div class="field"><label for="pdfcompare-${side}">${label}</label><input id="pdfcompare-${side}" type="file" accept="application/pdf,.pdf"></div>`;
    root.innerHTML = io(
      pane("in", {
        title: "PDF files",
        body: `<div class="grid-two">${picker("a", "Original PDF")}${picker("b", "Changed PDF")}</div>`,
        foot: `<button type="button" id="pdfcompare-run" class="button primary" data-primary>Compare</button><p id="pdfcompare-status" class="status" role="status">Choose two PDFs to get started.</p>`,
      }),
      pane("out", {
        title: "Changes",
        tools: `<button type="button" class="button small" id="pdfcompare-prev" disabled>Previous change</button><button type="button" class="button small" id="pdfcompare-next" disabled>Next change</button>`,
        body: `<div id="pdfcompare-error" class="error" role="alert"></div><div id="pdfcompare-notes" class="notice warning" role="status" hidden></div><p id="pdfcompare-summary" role="status"></p><p id="pdfcompare-where" class="hint" role="status"></p><div id="pdfcompare-empty" class="empty-state"><strong>Nothing compared yet</strong><span>Removed and added words show up here with their page numbers.</span></div><div id="pdfcompare-output" class="pc-output" role="region" aria-label="Changes" tabindex="0" hidden></div>`,
        foot: `<p class="hint">Both files stay in this browser tab. Only text is compared, not images, fonts or layout.</p>`,
      }),
    );
    const el = (id) => $(root, "#pdfcompare-" + id);
    const run = el("run"), error = el("error"), notes = el("notes"), output = el("output");
    let sequence = 0; // goes up whenever a new file or run replaces the old one
    let task = null;
    let changes = [];
    let current = -1;
    const say = (text, state = "") => {
      el("status").textContent = text;
      el("status").dataset.state = state;
    };
    function reset() {
      sequence++;
      task?.destroy();
      task = null;
      changes = [];
      current = -1;
      error.textContent = notes.textContent = output.innerHTML = el("summary").textContent = el("where").textContent = "";
      notes.hidden = output.hidden = true;
      el("empty").hidden = false;
      el("prev").disabled = el("next").disabled = true;
      run.disabled = false;
    }

    // ── Reading ──
    async function read(side, mine) {
      const { getDocument } = await pdfjs();
      const data = new Uint8Array(await el(side).files[0].arrayBuffer());
      if (mine !== sequence) return null;
      const own = (task = getDocument({ data, isEvalSupported: false, verbosity: 0 }));
      try {
        const doc = await own.promise;
        const lines = [], empty = [];
        for (let n = 1; n <= doc.numPages; n++) {
          if (mine !== sequence) return null;
          say(`Reading page ${n} of ${doc.numPages} in the ${SIDES[side]} PDF…`, "busy");
          const page = await doc.getPage(n);
          const text = pageText((await page.getTextContent()).items);
          page.cleanup();
          if (!text) empty.push(n);
          for (const line of text.split("\n")) if (line.trim()) lines.push({ text: line.trim().replace(/\s+/g, " "), page: n });
        }
        return { lines, empty, pages: doc.numPages };
      } finally {
        own.destroy();
      }
    }

    // ── Drawing ──
    const pagesOf = (lines) => [...new Set(lines.map((line) => line.page))];
    function pageLabel({ removed, added }) {
      const from = pageList(pagesOf(removed)), to = pageList(pagesOf(added));
      if (!removed.length) return `${to} of the changed PDF`;
      if (!added.length) return `${from} of the original PDF`;
      return from === to ? from : `${from} of the original, ${to} of the changed PDF`;
    }
    function lineHtml(line, kind) {
      if (!kind) return `<div class="diff-line">  ${esc(line.text)}</div>`;
      let html = "";
      line.words.forEach(({ text, changed }, i) => {
        const before = line.words[i - 1]?.changed, after = line.words[i + 1]?.changed;
        html += (changed && !before ? "<mark>" : "") + esc(text) + (changed && !after ? "</mark>" : "") + (i < line.words.length - 1 ? " " : "");
      });
      const [sign, label] = kind === "remove" ? ["−", "Removed: "] : ["+", "Added: "];
      return `<div class="diff-line diff-${kind}"><span aria-hidden="true">${sign} </span><span class="sr-only">${label}</span>${html}</div>`;
    }
    function draw(blocks) {
      const html = [];
      blocks.forEach((block, i) => {
        if (block.same) return;
        // Lines between two changes go to the change above first, so none shows twice.
        const above = blocks[i - 1]?.same || [], below = blocks[i + 1]?.same || [];
        const spare = i > 1 ? above.slice(CONTEXT) : above;
        const label = pageLabel(block);
        html.push(
          `<section class="pc-change" data-change="${changes.length}" aria-label="Change ${changes.length + 1}, ${esc(label)}"><h3>${esc(label[0].toUpperCase() + label.slice(1))}</h3>` +
            spare.slice(-CONTEXT).map((line) => lineHtml(line)).join("") +
            block.removed.map((line) => lineHtml(line, "remove")).join("") +
            block.added.map((line) => lineHtml(line, "add")).join("") +
            below.slice(0, CONTEXT).map((line) => lineHtml(line)).join("") +
            "</section>",
        );
        changes.push({ ...block, label });
      });
      output.innerHTML = html.join("");
    }
    // Focus stays on the button, so the words of the change are read out from here.
    function go(step) {
      current = current < 0 ? (step > 0 ? 0 : changes.length - 1) : (current + step + changes.length) % changes.length;
      const { removed, added, label } = changes[current];
      const words = (lines) => {
        const text = lines.flatMap((line) => line.words).filter((w) => w.changed).map((w) => w.text).join(" ");
        return text.length > 200 ? text.slice(0, 200) + "…" : text;
      };
      const minus = words(removed), plus = words(added);
      el("where").innerHTML = `Change ${current + 1} of ${changes.length}, ${esc(label)}.<span class="sr-only">${minus ? ` Removed: ${esc(minus)}.` : ""}${plus ? ` Added: ${esc(plus)}.` : ""}</span>`;
      $(output, "[aria-current]")?.removeAttribute("aria-current");
      const section = $(output, `[data-change="${current}"]`);
      section.setAttribute("aria-current", "true");
      output.scrollTop += section.getBoundingClientRect().top - output.getBoundingClientRect().top - 12;
    }
    function drawNotes(files) {
      const parts = Object.entries(SIDES).filter(([side]) => files[side].empty.length).map(([side, name]) => `No text found on ${pageList(files[side].empty)} of the ${name} PDF.`);
      if (!parts.length) return;
      notes.innerHTML = `${parts.join(" ")} Pages like this are probably scanned images, so they were not compared. Save them as images and try <a href="#/tool/ocr">Image to text OCR</a>.`;
      notes.hidden = false;
    }

    // ── Events ──
    async function compare() {
      const missing = ["a", "b"].find((side) => !el(side).files[0]);
      reset();
      if (missing) {
        error.textContent = `Choose the ${SIDES[missing]} PDF first.`;
        el(missing).focus();
        return;
      }
      const mine = sequence;
      run.disabled = true;
      say("Reading PDFs…", "busy");
      let side = "a";
      try {
        const a = await read("a", mine);
        side = "b";
        const b = a && (await read("b", mine));
        if (mine !== sequence) return;
        drawNotes({ a, b });
        if (!a.lines.length || !b.lines.length) {
          say("Nothing to compare.", "error");
          error.textContent = a.lines.length ? "The changed PDF has no text to compare." : b.lines.length ? "The original PDF has no text to compare." : "Neither PDF has text to compare.";
          return;
        }
        const { blocks, rewrapped } = compareLines(a.lines, b.lines);
        draw(blocks);
        const total = (key) => changes.reduce((sum, change) => sum + change[key], 0);
        const touched = (key) => pagesOf(changes.flatMap((c) => c[key].filter((line) => line.words.some((w) => w.changed))));
        const from = touched("removed"), to = touched("added");
        const where = [from.length && `${pageList(from)} of the original`, to.length && `${pageList(to)} of the changed PDF`].filter(Boolean).join(", ");
        el("summary").textContent = changes.length
          ? `${plural(changes.length, "change")}: ${plural(total("plus"), "word")} added, ${plural(total("minus"), "word")} removed. Affected: ${where}.`
          : `No text differences${notes.hidden ? "" : " on the pages that have text"}.${rewrapped ? " Some lines break in different places." : ""}`;
        el("empty").hidden = true;
        output.hidden = !changes.length;
        el("prev").disabled = el("next").disabled = !changes.length;
        say(`Compared ${plural(a.pages, "page")} with ${plural(b.pages, "page")}.`, "ok");
      } catch (e) {
        if (mine !== sequence) return;
        say("Nothing compared.", "error");
        if (e?.name === "PasswordException") error.innerHTML = `The ${SIDES[side]} PDF is password-protected. Remove the password with <a href="#/tool/pdfunlock">Unlock PDF</a>, then try again.`;
        else error.textContent = `Could not read the ${SIDES[side]} PDF. Check that the file is valid and try again.`;
      } finally {
        if (mine === sequence) run.disabled = false;
      }
    }
    for (const side of ["a", "b"])
      el(side).onchange = () => {
        reset();
        say(el("a").files[0] && el("b").files[0] ? "Ready to compare." : "Choose two PDFs to get started.");
      };
    run.onclick = compare;
    el("prev").onclick = () => go(-1);
    el("next").onclick = () => go(1);
    return () => {
      sequence++;
      task?.destroy();
    };
  },
};

export const pdfCompareTools = [pdfcompare];
