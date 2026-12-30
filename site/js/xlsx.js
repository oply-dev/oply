// SpreadsheetML reader for the workbook worker. Keep cell strings and sparse
// coordinates here, not a DOM or a full rectangular array for every sheet.
import { unzip } from "./unzip.js";

const MAX_XML = 128 * 1024 * 1024;
const MAX_CELLS = 10000000;
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decode(s) {
  return s.replace(/&(amp|lt|gt|quot|apos|#x[\da-fA-F]+|#\d+);/g, (_, key) =>
    entities[key] ?? String.fromCodePoint(key[1] === "x" ? parseInt(key.slice(2), 16) : Number(key.slice(1))),
  );
}

// DOMParser is not available in a worker. Read just the elements, attributes
// and leaf text in the XML parts. Never resolve a DTD or external entities.
function scan(xml, open, close) {
  const stack = [];
  const tokens = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([\w:.-]+)((?:"[^"]*"|'[^']*'|[^'"<>])*)>|[^<]+/g;
  const invalid = () => { throw new Error("Could not read the workbook XML."); };
  let pos = 0, value = "";
  for (const m of xml.matchAll(tokens)) {
    if (m.index !== pos) invalid();
    pos += m[0].length;
    if (!m[2]) {
      if (m[0].startsWith("<![CDATA[")) value += m[0].slice(9, -3);
      else if (m[0][0] !== "<" && (stack.at(-1) === "v" || stack.at(-1) === "t")) value += decode(m[0]);
      continue;
    }
    const name = m[2].split(":").pop();
    if (m[1]) {
      if (stack.pop() !== name) invalid();
      close?.(name, value, stack.at(-1));
    } else {
      const attrs = Object.create(null);
      for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(["'])(.*?)\2/gs)) attrs[a[1].split(":").pop()] = decode(a[3]);
      open(name, attrs, stack.at(-1));
      value = "";
      if (m[3].endsWith("/")) close?.(name, "", stack.at(-1));
      else stack.push(name);
    }
  }
  if (pos !== xml.length || stack.length) invalid();
}

function dateFormat(id, code) {
  if (code) {
    // Ignore literal words, colour/locale annotations and escaped characters.
    const fmt = code.replace(/"[^"]*"|\\.|\[(?![hms]+\])[^\]]*\]|[_*]./gi, "").split(";")[0];
    if (/\[[hms]+\]/i.test(fmt)) return "duration";
    if (/[yd]/i.test(fmt) || (/m/i.test(fmt) && !/[hs]/i.test(fmt))) return "date";
    return /[hs]/i.test(fmt) ? "time" : "";
  }
  if (id === 46) return "duration";
  if ((id >= 18 && id <= 21) || [32, 33, 45, 47].includes(id)) return "time";
  return (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) ? "date" : "";
}

function isoDate(raw, kind, date1904) {
  const ms = Math.round(Number(raw) * 86400000);
  if (!Number.isFinite(ms) || ms < 0 || ms >= 2958466 * 86400000) return raw;
  const days = Math.floor(ms / 86400000);
  const time = new Date(ms).toISOString().slice(11, -1).replace(/\.000$/, "");
  if (kind === "time") return time;
  if (kind === "duration") return String(days * 24 + Number(time.slice(0, 2))).padStart(2, "0") + time.slice(2);
  // Excel includes the fictitious leap day in the 1900 system. Preserve it
  // separately so neither the earlier nor the later dates shift by one day.
  const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, days < 60 ? 31 : 30);
  const date = !date1904 && days === 60 ? "1900-02-29" : new Date(base + ms).toISOString().split("T")[0];
  return ms % 86400000 ? date + "T" + time : date;
}

function address(ref) {
  const m = /^([A-Z]{1,3})([1-9]\d*)$/.exec(ref);
  let col = 0;
  if (m) for (const letter of m[1]) col = col * 26 + letter.charCodeAt(0) - 64;
  if (!m || col > 16384 || +m[2] > 1048576) throw new Error("Invalid worksheet address.");
  return [+m[2] - 1, col - 1];
}

function textValue(text) {
  return text.replace(/_x([0-9a-fA-F]{4})_/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function cellText(cell, raw, book) {
  if (cell.t === "inlineStr" || cell.t === "str") return textValue(raw);
  if (raw === "") return "";
  if (cell.t === "s") {
    const value = book.strings[Number(raw)];
    if (value === undefined) throw new Error("A cell refers to a missing shared string.");
    return value;
  }
  if (cell.t === "b") return raw === "1" || raw === "true" ? "TRUE" : "FALSE";
  const kind = book.formats[cell.s || 0];
  if (kind && (!cell.t || cell.t === "n")) return isoDate(raw, kind, book.date1904);
  return raw; // Preserve numeric precision, literal errors and ISO dates.
}

function readSheet(xml, book, progress) {
  const rows = [], merges = [];
  let row = -1, col = -1, width = 0, missing = 0, merged = 0;
  let cell, raw, formula, sheet = false;
  scan(xml, (tag, a, parent) => {
    if (tag === "sheetData") sheet = true;
    if (tag === "row" && parent === "sheetData") {
      row = a.r ? Number(a.r) - 1 : row + 1;
      col = -1;
      if ((row + 1) % 5000 === 0) progress(row + 1);
    } else if (tag === "c" && parent === "row") {
      if (a.r) [row, col] = address(a.r);
      else col++;
      cell = a;
      raw = "";
      formula = false;
    } else if (tag === "f" && cell) formula = true;
    else if (tag === "mergeCell" && parent === "mergeCells") {
      const [from, to] = a.ref.split(":");
      const [r, c] = address(from), [endRow, endCol] = address(to || from);
      merged += (endRow - r + 1) * (endCol - c + 1);
      if (endRow < r || endCol < c || merged > MAX_CELLS) throw new Error("Invalid or oversized merged range.");
      merges.push({ r, c, endRow, endCol });
      width = Math.max(width, endCol + 1);
      rows.length = Math.max(rows.length, endRow + 1);
    }
  }, (tag, value, parent) => {
    if (!cell) return;
    if (tag === "v" && parent === "c") raw = value;
    if (tag === "t" && (parent === "is" || parent === "r")) raw += value;
    if (tag !== "c") return;
    if (formula && !raw) missing++;
    const text = cellText(cell, raw, book);
    if (text !== "" || formula) {
      if (!Number.isInteger(row) || row < 0 || row >= 1048576 || col >= 16384) throw new Error("Invalid worksheet address.");
      (rows[row] ??= [])[col] = text;
      width = Math.max(width, col + 1);
    }
    cell = null;
  });
  if (!sheet) throw new Error("Missing worksheet data.");
  if (width * rows.length > MAX_CELLS) throw new Error("This sheet spans more than 10 million cells, including blanks.");
  return { rows, width, merges, missing };
}

export async function readWorkbook(file, progress = () => {}) {
  if (file.size > MAX_XML) throw new Error("Open an .xlsx file up to 128 MB.");
  const files = await unzip(new Uint8Array(await file.arrayBuffer()), {
    left: MAX_XML, error: "The unpacked workbook exceeds 128 MB.",
  }, {
    maxEntries: 4096, maxSize: MAX_XML,
    include: (name) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|styles\.xml|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name),
  });
  const parts = new Map(files.map(({ name, bytes }) => [name, bytes]));
  function part(name) {
    const bytes = parts.get(name);
    if (!bytes) throw new Error("This file is missing part of the workbook. Open an unencrypted .xlsx file.");
    const encoding = bytes[0] === 255 ? "utf-16le" : bytes[0] === 254 ? "utf-16be" : "utf-8";
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  }

  const paths = new Map(), sheets = [];
  const book = { date1904: false, strings: [], formats: [] };
  scan(part("xl/_rels/workbook.xml.rels"), (tag, a) => {
    if (tag !== "Relationship" || a.TargetMode === "External" || !a.Type?.endsWith("/worksheet")) return;
    paths.set(a.Id, a.Target.startsWith("/") ? a.Target.slice(1) : "xl/" + a.Target.replace(/^\.\//, ""));
  });
  scan(part("xl/workbook.xml"), (tag, a) => {
    if (tag === "workbookPr") book.date1904 = /^(1|true)$/i.test(a.date1904);
    if (tag === "sheet" && paths.has(a.id)) sheets.push({
      name: a.name, path: paths.get(a.id), hidden: a.state === "hidden" || a.state === "veryHidden",
    });
  });
  if (!sheets.length) throw new Error("No worksheets found in this workbook.");
  if (parts.has("xl/styles.xml")) {
    const codes = new Map();
    scan(part("xl/styles.xml"), (tag, a, parent) => {
      if (tag === "numFmt" && parent === "numFmts") codes.set(a.numFmtId, a.formatCode);
      if (tag === "xf" && parent === "cellXfs") book.formats.push(dateFormat(+a.numFmtId, codes.get(a.numFmtId)));
    });
  }
  if (parts.has("xl/sharedStrings.xml")) {
    let text;
    scan(part("xl/sharedStrings.xml"), (tag) => { if (tag === "si") text = ""; }, (tag, value, parent) => {
      if (tag === "t" && (parent === "si" || parent === "r")) text += value;
      if (tag === "si") book.strings.push(textValue(text));
    });
  }
  for (const sheet of sheets) {
    progress(sheet.name, 0);
    Object.assign(sheet, readSheet(part(sheet.path), book, (n) => progress(sheet.name, n)));
    parts.delete(sheet.path);
  }
  return sheets;
}
