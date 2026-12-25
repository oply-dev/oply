// PDF table to CSV / Excel: the tool page. PDF.js reads the file, and
// pdftable-core.js works out the rows and columns and writes the exports.
import { $, $$, esc, download, copyText, io, pane, toast } from "./common.js";
import { pdfjs, parseRanges } from "./pdf.js";
import {
  readPage, findTables, buildTable, edit, reviewColumns, guessDecimal, fragileCells, looksNumeric,
  parseAmount, safeCell, toCsv, toTsv, xlsxParts,
} from "./pdftable-core.js";

const PREVIEW = 200;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const letter = (c) => (c < 26 ? "" : letter(Math.floor(c / 26) - 1)) + String.fromCharCode(65 + (c % 26));
// 1, 2, 3, 5 reads better as 1-3, 5.
function pageList(list) {
  const runs = [];
  for (const n of list) {
    const last = runs[runs.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  return `page${list.length === 1 ? "" : "s"} ${runs.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(", ")}`;
}

// The first row is a heading if it names a number column, or is all words.
function guessHead(rows) {
  if (rows.length < 2) return 0;
  const words = rows[0].map((cell) => !!cell && !looksNumeric(cell));
  return words.every(Boolean) || reviewColumns(rows, 1).numeric.some((n, c) => n && words[c]) ? 1 : 0;
}

const pdftable = {
  id: "pdftable",
  name: "PDF table to CSV / Excel",
  desc: "Turn the tables in a PDF into rows and columns, fix them, and save as Excel or CSV.",
  category: "PDF",
  icon: "▦",
  render(root) {
    const tool = (act, label) => `<button type="button" class="button small" data-act="${act}" disabled>${label}</button>`;
    root.innerHTML = io(
      pane("in", {
        title: "PDF file",
        body: `<div class="field"><label for="pdftable-file">Choose a PDF</label><input id="pdftable-file" type="file" accept="application/pdf,.pdf"></div><div class="field" id="pdftable-lock" hidden><label for="pdftable-password">Password for this PDF</label><input id="pdftable-password" type="password" autocomplete="off"><span class="hint">Used once on this device to open the file. It is not saved.</span></div><div class="field"><label for="pdftable-ranges">Pages</label><input id="pdftable-ranges" placeholder="e.g. 1-3,7 (blank means all)"></div>`,
        foot: `<button type="button" id="pdftable-run" class="button primary" data-primary>Find tables</button><p id="pdftable-status" class="status" role="status">Choose a PDF to get started.</p>`,
      }),
      pane("out", {
        title: "Table",
        tools: `<button type="button" class="button small" id="pdftable-copy" disabled>Copy for Sheets</button><button type="button" class="button small" id="pdftable-csv" disabled>Download CSV</button><button type="button" class="button small primary" id="pdftable-xlsx" disabled>Download Excel</button>`,
        body: `<div id="pdftable-error" class="error" role="alert"></div><div id="pdftable-notes" class="notice warning" hidden></div><div id="pdftable-empty" class="empty-state"><strong>No table yet</strong><span>The table shows up here, where you can correct it before you save it.</span></div><div id="pdftable-work" class="stack" hidden><div class="pt-options"><div class="field pt-pick"><label for="pdftable-pick">Table</label><select id="pdftable-pick"></select></div><div class="field"><label for="pdftable-columns">Columns</label><input id="pdftable-columns" type="number" min="1" max="40" step="1"></div><div class="field"><label for="pdftable-tol">Row tolerance (pt)</label><input id="pdftable-tol" type="number" min="0.5" max="20" step="0.5" placeholder="Auto"></div><div class="field"><label for="pdftable-head">Heading rows</label><input id="pdftable-head" type="number" min="0" max="5" step="1" value="1"></div><div class="field"><label for="pdftable-decimal">Decimal mark</label><select id="pdftable-decimal"><option value=".">1,234.56</option><option value=",">1.234,56</option></select></div></div><div class="checks"><label class="check"><input type="checkbox" id="pdftable-join" checked> Join a table that runs over several pages</label><label class="check"><input type="checkbox" id="pdftable-heads" checked> Leave out repeated headings</label><label class="check"><input type="checkbox" id="pdftable-numbers" checked> Save amounts as numbers in Excel</label><label class="check" id="pdftable-all-row"><input type="checkbox" id="pdftable-all"> Put all tables in one Excel file</label></div><p id="pdftable-summary" class="hint" role="status"></p><div class="pt-tools" role="group" aria-label="Fix the table"><span id="pdftable-where" class="hint">Select a cell to fix its row or column.</span><div class="button-group">${tool("undo", "Undo")}${tool("mergeColumn", "Join with next column")}${tool("splitFirst", "Split at first space")}${tool("splitLast", "Split at last space")}${tool("deleteColumn", "Delete column")}${tool("mergeRow", "Join with row above")}${tool("addRow", "Add row below")}${tool("deleteRow", "Delete row")}</div></div><div class="table-scroll pt-scroll" role="region" aria-label="Table preview, editable" tabindex="0"><table class="pt-grid"><thead id="pdftable-cols"></thead><tbody id="pdftable-rows"></tbody></table></div><button type="button" class="button small" id="pdftable-more" hidden></button></div>`,
        foot: `<p class="hint">Everything happens in this browser tab. Check the totals against the PDF before you rely on them.</p>`,
      }),
    );
    const el = (id) => $(root, "#pdftable-" + id);
    const run = el("run"), status = el("status"), error = el("error"), notes = el("notes");
    let sequence = 0; // goes up whenever a newer file or run replaces the old one
    let task = null;
    let name = "table";
    let pages = [];
    let skipped = { empty: [], garbled: [] };
    let tables = []; // { source, rows, head, decimal, columns, heads, undo, edited }
    let index = 0;
    let spot = null; // the cell the row and column buttons work on
    let shown = PREVIEW;
    const table = () => tables[index];

    const say = (text, state = "") => {
      status.textContent = text;
      status.dataset.state = state;
    };

    // ── From pages to tables ──
    function make(source, options = {}) {
      const built = buildTable(source, { columns: options.columns || 0, dropHeads: el("heads").checked });
      const head = options.head ?? guessHead(built.rows);
      return { source, rows: edit.heading(built.rows, head), head: Math.min(head, 1), merged: head, heads: built.heads, asked: options.columns || 0, columns: built.columns, decimal: options.decimal || guessDecimal(built.rows), undo: options.undo || [], edited: false };
    }
    function detect() {
      const tol = Number(el("tol").value) || 0;
      tables = findTables(pages, { rowTol: tol, join: el("join").checked }).map((source) => make(source));
      // Start on the biggest table: small ones are often an address block.
      const size = (t) => t.rows.length * t.columns;
      index = Math.max(0, tables.findIndex((t) => size(t) === Math.max(...tables.map(size))));
      spot = null;
      shown = PREVIEW;
      show();
    }
    // Rebuild one table with new settings. Hand edits go on the undo list first.
    function rebuild(options) {
      const old = table();
      if (!old) return;
      const undo = old.edited ? [...old.undo, snapshot(old)] : old.undo;
      tables[index] = make(old.source, { columns: old.asked, head: old.merged, decimal: old.decimal, ...options, undo });
      if (old.edited) toast("Your edits were replaced. Undo brings them back.");
      spot = null;
      show();
    }
    const snapshot = ({ rows, head, merged, asked, columns, heads, decimal }) => ({ rows: rows.map((row) => [...row]), head, merged, asked, columns, heads, decimal });
    function keep() {
      const t = table();
      t.undo.push(snapshot(t));
      if (t.undo.length > 50) t.undo.shift();
      t.edited = true;
    }

    // ── Drawing ──
    function show() {
      const t = table();
      el("work").hidden = !pages.length || (!t && !el("tol").value && el("join").checked);
      el("empty").hidden = !!t;
      for (const id of ["copy", "csv", "xlsx"]) el(id).disabled = !t;
      el("all-row").hidden = tables.length < 2;
      el("pick").innerHTML = tables.map((x, i) => `<option value="${i}"${i === index ? " selected" : ""}>${esc(`${i + 1}: ${pageList(x.source.pages)}, ${plural(x.rows.length, "row")}`)}</option>`).join("");
      drawNotes();
      if (!t) {
        el("cols").innerHTML = el("rows").innerHTML = "";
        el("summary").textContent = "";
        el("more").hidden = true;
        return;
      }
      el("columns").value = t.rows[0]?.length ?? 0;
      el("head").value = t.merged;
      el("decimal").value = t.decimal;
      draw();
    }
    function draw(focus = false) {
      const t = table();
      const width = t.rows[0]?.length || 0;
      const chars = Array.from({ length: width }, (_, c) => Math.min(30, Math.max(4, ...t.rows.slice(0, 400).map((row) => Math.ceil(row[c].length * 0.85)))));
      el("cols").innerHTML = `<tr><th scope="col"><span class="sr-only">Row</span></th>${chars.map((_, c) => `<th scope="col">${letter(c)}</th>`).join("")}</tr>`;
      el("rows").innerHTML = t.rows
        .slice(0, shown)
        .map((row, r) => `<tr${r < t.head ? ' class="pt-head"' : ""}><th scope="row">${r + 1}</th>${row.map((cell, c) => `<td><input type="text" data-r="${r}" data-c="${c}" size="${chars[c]}" value="${esc(cell)}" autocomplete="off" spellcheck="false"></td>`).join("")}</tr>`)
        .join("");
      const rest = t.rows.length - shown;
      el("more").hidden = rest <= 0;
      el("more").textContent = `Show ${Math.min(rest, PREVIEW)} more of ${plural(rest, "hidden row")}`;
      review();
      if (focus && spot) cellAt(spot)?.focus();
      drawSpot();
    }
    const cellAt = ({ r, c }) => $(root, `.pt-grid input[data-r="${r}"][data-c="${c}"]`);
    // Labels, right-aligned number columns, and the cells worth a second look.
    function review() {
      const t = table();
      const { numeric, odd } = reviewColumns(t.rows, t.head);
      const amounts = numeric.map((yes, c) => yes && t.rows.some((row, r) => r >= t.head && parseAmount(row[c], t.decimal)));
      const marks = new Set(odd.map(([r, c]) => `${r}:${c}`));
      for (const input of $$(root, ".pt-grid input")) {
        const { r, c } = input.dataset;
        const check = marks.has(`${r}:${c}`);
        const title = t.head && Number(r) ? t.rows[0][c] : "";
        input.setAttribute("aria-label", `Row ${Number(r) + 1}, column ${letter(Number(c))}${title ? ` ${title}` : ""}${check ? ", check this cell" : ""}`);
        input.classList.toggle("is-number", amounts[c]);
        input.classList.toggle("is-odd", check);
      }
      const cells = t.rows.flat();
      const guarded = cells.filter((cell) => safeCell(cell, t.decimal) !== cell).length;
      const ids = fragileCells(t.rows);
      el("summary").innerHTML = [
        `${plural(t.rows.length, "row")}, ${plural(t.rows[0]?.length || 0, "column")}, from ${pageList(t.source.pages)}.`,
        t.heads ? `Left out ${plural(t.heads, "repeated heading row")}.` : "",
        t.asked && t.columns !== t.asked ? `Only ${plural(t.columns, "column")} could be told apart. Use the split buttons for the rest.` : "",
        odd.length ? `<strong>${plural(odd.length, "cell")} to check:</strong> text in a number column, marked with a dashed outline${odd.some(([r]) => r >= shown) ? " (some are in rows not shown yet)" : ""}.` : "",
        ids ? `${plural(ids, "cell")} with leading zeros or more than 15 digits: the Excel file keeps them exact. A CSV holds them exactly too, but Excel changes them when it opens one.` : "",
        guarded ? `${plural(guarded, "cell")} could run as a formula, so the CSV and the copy put an apostrophe in front.` : "",
      ].filter(Boolean).join(" ");
    }
    function drawSpot() {
      const t = table();
      for (const input of $$(root, ".pt-grid input.is-spot")) input.classList.remove("is-spot");
      if (spot) cellAt(spot)?.classList.add("is-spot");
      el("where").textContent = spot ? `Row ${spot.r + 1}, column ${letter(spot.c)}` : "Select a cell to fix its row or column.";
      const width = t?.rows[0]?.length || 0;
      const can = {
        undo: !!t?.undo.length, mergeColumn: spot && spot.c < width - 1, splitFirst: spot, splitLast: spot, deleteColumn: spot && width > 1,
        mergeRow: spot && spot.r > 0, addRow: spot, deleteRow: spot && t.rows.length > 1,
      };
      for (const button of $$(root, "[data-act]")) button.disabled = !can[button.dataset.act];
    }
    function drawNotes() {
      const parts = [];
      if (skipped.empty.length)
        parts.push(`<span id="pdftable-scanned">No text on ${pageList(skipped.empty)}. ${skipped.empty.length === 1 ? "It is" : "They are"} probably scanned, which means a picture of a table and nothing this tool can read. Save the page as an image and try <a href="#/tool/ocr">Image to text OCR</a>.</span>`);
      if (skipped.garbled.length)
        parts.push(`<span id="pdftable-garbled">The text on ${pageList(skipped.garbled)} is stored in a way that cannot be turned back into letters, so it was left out.</span>`);
      notes.innerHTML = parts.join(" ");
      notes.hidden = !parts.length;
    }

    // ── Reading the file ──
    async function read() {
      const file = el("file").files[0];
      const password = el("password").value;
      el("password").value = "";
      error.textContent = "";
      if (!file) {
        error.textContent = "Choose a PDF first.";
        return;
      }
      const mine = ++sequence;
      task?.destroy();
      pages = [];
      tables = [];
      skipped = { empty: [], garbled: [] };
      show();
      run.disabled = true;
      say("Reading PDF…", "busy");
      try {
        const { getDocument, OPS } = await pdfjs();
        const data = new Uint8Array(await file.arrayBuffer());
        if (mine !== sequence) return;
        task = getDocument({ data, isEvalSupported: false, verbosity: 0, ...(password ? { password } : {}) });
        const doc = await task.promise;
        if (mine !== sequence) return;
        const wanted = parseRanges(el("ranges").value, doc.numPages);
        for (const i of wanted.sort((a, b) => a - b)) {
          say(`Reading page ${i + 1} of ${doc.numPages}…`, "busy");
          const page = await doc.getPage(i + 1);
          const textContent = await page.getTextContent();
          const { transform } = page.getViewport({ scale: 1 });
          const hasText = textContent.items.some((item) => item.str?.trim());
          // The drawing commands hold the ruling lines. Skip them on a page with
          // no text, where they only hold a scan. Without them, text still works.
          const ops = hasText ? await page.getOperatorList().catch(() => null) : null;
          if (mine !== sequence) return;
          const result = readPage({ number: i + 1, textContent, transform, ops, OPS });
          page.cleanup();
          if (!result.chars) skipped.empty.push(i + 1);
          else if (result.garbled) skipped.garbled.push(i + 1);
          pages.push(result);
        }
        name = file.name.replace(/\.pdf$/i, "") || "table";
        el("lock").hidden = true;
        el("tol").value = "";
        detect();
        if (tables.length) say(`Found ${plural(tables.length, "table")} in ${plural(pages.length, "page")}.`, "ok");
        else say(skipped.empty.length === pages.length ? "No text in this PDF." : "No table found.", "error");
        if (!tables.length && skipped.empty.length + skipped.garbled.length < pages.length)
          error.textContent = `No table found on ${pageList(pages.filter((p) => p.chars && !p.garbled).map((p) => p.number))}: the text there does not line up in columns.`;
      } catch (e) {
        if (mine !== sequence) return;
        say("No table read.", "error");
        if (e?.name === "PasswordException") {
          el("lock").hidden = false;
          error.innerHTML = password
            ? "That password did not open the PDF. Please try again."
            : `This PDF is password-protected. Type its password and press Find tables, or remove it first with <a href="#/tool/pdfunlock">Unlock PDF</a>.`;
          el("password").focus();
        } else
          error.textContent = /^(Use ranges|Pages must)/.test(e?.message || "") ? e.message : "Could not read this PDF. Check that the file is valid and try again.";
      } finally {
        if (mine === sequence) {
          task?.destroy();
          task = null;
          run.disabled = false;
        }
      }
    }

    // ── Events ──
    el("file").onchange = () => {
      el("lock").hidden = true;
      el("password").value = "";
      if (el("file").files[0]) read();
    };
    run.onclick = read;
    for (const id of ["password", "ranges"]) el(id).onkeydown = (e) => e.key === "Enter" && !run.disabled && read();
    el("pick").onchange = () => {
      index = Number(el("pick").value);
      spot = null;
      shown = PREVIEW;
      show();
    };
    const whole = (id, min, max) => {
      const n = Math.round(Number(el(id).value));
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
    };
    el("columns").onchange = () => rebuild({ columns: whole("columns", 1, 40) });
    el("head").onchange = () => rebuild({ head: whole("head", 0, 5) });
    el("heads").onchange = () => {
      const at = index;
      tables.forEach((_, i) => {
        index = i;
        rebuild({});
      });
      index = Math.min(at, Math.max(0, tables.length - 1));
      show();
    };
    el("decimal").onchange = () => {
      table().decimal = el("decimal").value;
      review();
    };
    for (const id of ["tol", "join"])
      el(id).onchange = () => {
        const lost = tables.some((t) => t.edited);
        detect();
        if (lost) toast("The tables were read again, so your edits are gone.");
        if (!tables.length) error.textContent = "No table found with these settings. Clear the row tolerance to go back.";
        else error.textContent = "";
      };
    el("more").onclick = () => {
      const first = shown;
      shown += PREVIEW;
      draw();
      cellAt({ r: first, c: 0 })?.focus();
    };
    const grid = el("rows");
    let before = null;
    grid.addEventListener("focusin", (e) => {
      if (!e.target.matches("input")) return;
      spot = { r: Number(e.target.dataset.r), c: Number(e.target.dataset.c) };
      before = e.target.value;
      drawSpot();
    });
    grid.addEventListener("change", (e) => {
      const { r, c } = e.target.dataset;
      if (e.target.value === before) return;
      keep();
      before = table().rows[r][c] = e.target.value;
      review();
      drawSpot();
    });
    grid.addEventListener("keydown", (e) => {
      const step = e.ctrlKey || e.metaKey || e.altKey ? 0 : { ArrowUp: -1, ArrowDown: 1, Enter: e.shiftKey ? -1 : 1 }[e.key];
      if (!step || !spot) return;
      const next = cellAt({ r: spot.r + step, c: spot.c });
      e.preventDefault();
      if (next) {
        next.focus();
        next.select();
      } else e.target.dispatchEvent(new Event("change", { bubbles: true }));
    });
    root.querySelector(".pt-tools").onclick = (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      const t = table();
      if (!act || !t) return;
      if (act === "undo") {
        const last = t.undo.pop();
        if (last) Object.assign(t, last, { edited: t.undo.length > 0 });
        if (spot) spot = { r: Math.min(spot.r, t.rows.length - 1), c: Math.min(spot.c, t.rows[0].length - 1) };
        show();
        if (spot) cellAt(spot)?.focus();
        return;
      }
      const { r, c } = spot;
      keep();
      if (act === "splitFirst" || act === "splitLast") t.rows = edit.splitColumn(t.rows, c, act === "splitLast");
      else if (act === "mergeRow" || act === "deleteRow" || act === "addRow") t.rows = edit[act](t.rows, r);
      else t.rows = edit[act](t.rows, c);
      if (act === "mergeRow") spot.r--;
      if (act === "addRow") spot.r++;
      if (act === "deleteRow" && r < t.head) t.head = 0;
      spot = { r: Math.min(spot.r, t.rows.length - 1), c: Math.min(c, t.rows[0].length - 1) };
      if (spot.r >= shown) shown += PREVIEW;
      el("columns").value = t.rows[0].length;
      draw(true);
    };

    // ── Saving ──
    const fileName = (extension, many) => `${name}${tables.length > 1 && !many ? `-table-${index + 1}` : ""}.${extension}`;
    el("csv").onclick = () => download(toCsv(table().rows, table().decimal), fileName("csv"), "text/csv;charset=utf-8");
    el("copy").onclick = () => copyText(toTsv(table().rows, table().decimal), el("copy"));
    el("xlsx").onclick = async () => {
      const many = el("all").checked && tables.length > 1;
      const list = many ? tables : [table()];
      const sheets = list.map((t, i) => ({ name: many ? `Table ${i + 1}` : "Table", rows: t.rows, head: t.head, decimal: t.decimal }));
      try {
        const { buildZip } = await import("./converters.js");
        const encoder = new TextEncoder();
        const zip = await buildZip(xlsxParts(sheets, { numbers: el("numbers").checked }).map((part) => ({ name: part.name, data: encoder.encode(part.text) })));
        download(new Blob([zip], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName("xlsx", many));
        error.textContent = "";
      } catch {
        error.textContent = "Could not create the Excel file. The CSV download still works.";
      }
    };
    return () => {
      sequence++;
      task?.destroy();
    };
  },
};

export const pdfTableTools = [pdftable];
