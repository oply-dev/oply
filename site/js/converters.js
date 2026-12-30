import { $, $$, esc, copyButton, download, fmt, io, pane, toast } from "./common.js";
const categories = {
  Length: [
    ["Millimeter", 0.001],
    ["Centimeter", 0.01],
    ["Meter", 1],
    ["Kilometer", 1000],
    ["Inch", 0.0254],
    ["Foot", 0.3048],
    ["Yard", 0.9144],
    ["Mile", 1609.344],
  ],
  Mass: [
    ["Milligram", 0.000001],
    ["Gram", 0.001],
    ["Kilogram", 1],
    ["Metric tonne", 1000],
    ["Ounce", 0.028349523125],
    ["Pound", 0.45359237],
  ],
  Temperature: [
    ["Celsius", 1],
    ["Fahrenheit", 1],
    ["Kelvin", 1],
  ],
  Volume: [
    ["Milliliter", 0.001],
    ["Liter", 1],
    ["Cubic meter", 1000],
    ["US teaspoon", 0.00492892159375],
    ["US tablespoon", 0.01478676478125],
    ["US fluid ounce", 0.0295735295625],
    ["US cup", 0.2365882365],
    ["US pint", 0.473176473],
    ["US gallon", 3.785411784],
  ],
  Area: [
    ["Square millimeter", 0.000001],
    ["Square centimeter", 0.0001],
    ["Square meter", 1],
    ["Square kilometer", 1e6],
    ["Hectare", 10000],
    ["Square inch", 0.00064516],
    ["Square foot", 0.09290304],
    ["Acre", 4046.8564224],
    ["Square mile", 2589988.110336],
  ],
  Speed: [
    ["Meters / second", 1],
    ["Kilometers / hour", 1 / 3.6],
    ["Miles / hour", 0.44704],
    ["Feet / second", 0.3048],
    ["Knot", 0.514444444444],
  ],
  "Data size": [
    ["Bit", 0.125],
    ["Byte", 1],
    ["Kilobyte", 1000],
    ["Megabyte", 1e6],
    ["Gigabyte", 1e9],
    ["Terabyte", 1e12],
    ["Kibibyte", 1024],
    ["Mebibyte", 1048576],
    ["Gibibyte", 1073741824],
    ["Tebibyte", 1099511627776],
  ],
  Time: [
    ["Millisecond", 0.001],
    ["Second", 1],
    ["Minute", 60],
    ["Hour", 3600],
    ["Day", 86400],
    ["Week", 604800],
    ["Year (365 days)", 31536000],
  ],
};
const units = {
  id: "units",
  name: "Unit converter",
  desc: "Convert everyday measurements in a few clicks.",
  category: "Converters",
  icon: "⇄",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="unit-category">Measurement</label><select id="unit-category">${Object.keys(
      categories,
    )
      .map((k) => `<option>${esc(k)}</option>`)
      .join(
        "",
      )}</select></div><div class="grid-three"><div class="field"><label for="unit-value">Value</label><input id="unit-value" type="number" value="1" step="any"></div><div class="field"><label for="unit-from">From</label><select id="unit-from"></select></div><div class="field"><label for="unit-to">To</label><select id="unit-to"></select></div></div><div><button id="unit-swap" class="button">⇄ Swap units</button></div><div class="output-head"><strong>Result</strong>${copyButton("unit-result")}</div><div class="metric"><span>Converted value</span><strong id="unit-result">—</strong></div></div>`;
    let from = $(root, "#unit-from"),
      to = $(root, "#unit-to");
    function options() {
      let arr = categories[$(root, "#unit-category").value];
      from.innerHTML = to.innerHTML = arr
        .map(([n], i) => `<option value="${i}">${esc(n)}</option>`)
        .join("");
      from.value = arr.length > 2 ? "2" : "0";
      to.value = arr.length > 1 ? "1" : "0";
      run();
    }
    function run() {
      let str = $(root, "#unit-value").value,
        arr = categories[$(root, "#unit-category").value],
        a = Number(from.value),
        b = Number(to.value),
        v = Number(str);
      if (str === "" || !Number.isFinite(v)) {
        $(root, "#unit-result").textContent = "—";
        return;
      }
      let result;
      if ($(root, "#unit-category").value === "Temperature") {
        let c = a === 0 ? v : a === 1 ? ((v - 32) * 5) / 9 : v - 273.15;
        result = b === 0 ? c : b === 1 ? (c * 9) / 5 + 32 : c + 273.15;
      } else result = (v * arr[a][1]) / arr[b][1];
      $(root, "#unit-result").textContent =
        `${Number(result.toPrecision(12))} ${arr[b][0]}`;
    }
    $(root, "#unit-category").onchange = options;
    [from, to, $(root, "#unit-value")].forEach((el) =>
      el.addEventListener("input", run),
    );
    $(root, "#unit-swap").onclick = () => {
      [from.value, to.value] = [to.value, from.value];
      run();
    };
    options();
  },
};
const numbase = {
  id: "numbase",
  name: "Number base converter",
  desc: "Convert large integers between binary, octal, decimal, and hex.",
  category: "Converters",
  icon: "101",
  render(root) {
    root.innerHTML = `<div class="stack">${[
      ["binary", 2],
      ["octal", 8],
      ["decimal", 10],
      ["hex", 16],
    ]
      .map(
        ([name, base]) =>
          `<div class="field"><div class="output-head"><label for="numbase-${name}">${name[0].toUpperCase() + name.slice(1)} (base ${base})</label>${copyButton("numbase-" + name)}</div><input id="numbase-${name}" class="mono" spellcheck="false" placeholder="0"></div>`,
      )
      .join(
        "",
      )}<div id="numbase-error" class="error" role="status"></div><p class="hint">Integers are handled with arbitrary precision.</p></div>`;
    let sets = [
      ["binary", 2],
      ["octal", 8],
      ["decimal", 10],
      ["hex", 16],
    ];
    sets.forEach(
      ([name, base]) =>
        ($(root, "#numbase-" + name).oninput = (e) => {
          let s = e.target.value.trim().toLowerCase(),
            neg = s.startsWith("-");
          if (neg) s = s.slice(1);
          if (!s) {
            sets
              .filter((x) => x[0] !== name)
              .forEach(([n]) => ($(root, "#numbase-" + n).value = ""));
            $(root, "#numbase-error").textContent = "";
            return;
          }
          try {
            let n = 0n;
            for (let ch of s) {
              let d = parseInt(ch, 36);
              if (!Number.isInteger(d) || d >= base) throw Error();
              n = n * BigInt(base) + BigInt(d);
            }
            if (neg) n = -n;
            sets
              .filter((x) => x[0] !== name)
              .forEach(
                ([k, b]) => ($(root, "#numbase-" + k).value = n.toString(b)),
              );
            $(root, "#numbase-error").textContent = "";
          } catch (err) {
            $(root, "#numbase-error").textContent =
              `Enter valid base-${base} digits.`;
          }
        }),
    );
  },
};
const VC_COLUMNS = [
  ["fn", "Full Name"],
  ["first", "First Name"],
  ["last", "Last Name"],
  ["org", "Organization"],
  ["title", "Title"],
  ["email", "Email"],
  ["tel", "Phone"],
  ["adr", "Address"],
  ["bday", "Birthday"],
  ["url", "URL"],
  ["note", "Note"],
];
const VC_MAX_FILES_BYTES = 50 * 1048576;
const VC_PREVIEW_LIMIT = 500;
const VC_SAMPLE = `BEGIN:VCARD
VERSION:2.1
N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=C3=B6rg;;;
FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:J=C3=B6rg M=C3=BCller
ORG:Acme Labs;Platform
TITLE:Principal Engineer
TEL;CELL:+1-555-0101
TEL;WORK;VOICE:+1-555-0102
EMAIL;INTERNET;WORK:jorg@example.com
ADR;HOME;ENCODING=QUOTED-PRINTABLE;CHARSET=UTF-8:;;123 Pine=20=
 Street;Berlin;;10115;Germany
BDAY:1988-03-15
URL:https://example.com/jorg
NOTE:Line one
  continued on folded line\\; with comma\\, and\\nnewline
END:VCARD
BEGIN:VCARD
VERSION:3.0
N:Rivera;Alex;;;
FN:Alex Rivera
ORG:Northwind Studio
TITLE:Product Designer
item1.EMAIL;type=INTERNET;type=WORK:alex@example.org
item1.X-ABLabel:Work
EMAIL;TYPE=HOME:alex.personal@example.org
TEL;TYPE=CELL,VOICE:+1-555-0199
ADR;TYPE=WORK:;;450 Market St\\, Suite 400;San Francisco;CA;94105;USA
BDAY:1992-11-04
PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQ==
NOTE:Prefers email over phone.
END:VCARD
BEGIN:VCARD
VERSION:4.0
FN:Alex R. (Work Copy)
N:Rivera;Alex;;;
EMAIL:alex@example.org
TEL;VALUE=uri;TYPE="work,voice":tel:+1-555-0188
URL:https://example.org/alex
END:VCARD`;

let crcTable = null;
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflateEntry(bytes) {
  if (typeof CompressionStream !== "undefined") {
    try {
      const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer();
      const compressed = new Uint8Array(buf);
      if (compressed.length < bytes.length) return { method: 8, data: compressed };
    } catch {}
  }
  return { method: 0, data: bytes };
}

export async function buildZip(entries) {
  if (entries.length > 0xffff) throw new Error("Too many files for a standard ZIP archive.");
  const enc = new TextEncoder();
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
  const parts = [];
  const cdParts = [];
  let offset = 0;
  let cdSize = 0;
  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const raw = entry.data;
    const crc = crc32(raw);
    const { method, data } = await deflateEntry(raw);
    if (offset + 30 + nameBytes.length + data.length > 0xffffffff) throw new Error("Archive exceeds 4 GB ZIP limit.");
    const lh = new Uint8Array(30);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    parts.push(lh, nameBytes, data);

    const cd = new Uint8Array(46);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cdParts.push(cd, nameBytes);

    offset += 30 + nameBytes.length + data.length;
    cdSize += 46 + nameBytes.length;
  }
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...cdParts, eocd], { type: "application/zip" });
}

function decodeVcfBytes(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes).replace(/^\uFEFF/, "");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes).replace(/^\uFEFF/, "");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes).replace(/^\uFEFF/, "");
  }
}

function indexOfUnquoted(str, target) {
  let inQuotes = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === target) return i;
  }
  return -1;
}

function splitUnquoted(str, sep) {
  const out = [];
  let inQuotes = false;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === sep) {
      out.push(str.slice(start, i));
      start = i + 1;
    }
  }
  out.push(str.slice(start));
  return out;
}

function unquoteParam(value) {
  const s = value.trim();
  const inner = s.length >= 2 && s[0] === '"' && s.at(-1) === '"' ? s.slice(1, -1) : s;
  return inner.replace(/\^([nN'^])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c === "'" ? '"' : "^"));
}

function isQuotedPrintableLine(line) {
  const colon = indexOfUnquoted(line, ":");
  const header = colon >= 0 ? line.slice(0, colon) : line;
  return splitUnquoted(header, ";")
    .slice(1)
    .some((p) => {
      const s = unquoteParam(p).toUpperCase();
      return s === "QUOTED-PRINTABLE" || s.replace(/\s+/g, "") === "ENCODING=QUOTED-PRINTABLE";
    });
}

function decodeQuotedPrintable(str, charset = "utf-8") {
  let decoder;
  try {
    decoder = new TextDecoder(charset || "utf-8");
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  const bytes = [];
  let out = "";
  const flush = () => {
    if (!bytes.length) return;
    out += decoder.decode(new Uint8Array(bytes));
    bytes.length = 0;
  };
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "=" && i + 2 < str.length && /^[0-9a-f]{2}$/i.test(str.slice(i + 1, i + 3))) {
      bytes.push(parseInt(str.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = str.charCodeAt(i);
      if (code < 0x80) bytes.push(code);
      else {
        flush();
        out += ch;
      }
    }
  }
  flush();
  return out.replace(/\r\n?/g, "\n");
}

const unescapeVCard = (str) => str.replace(/\\([\\,;:nN])/g, (_, ch) => (ch === "n" || ch === "N" ? "\n" : ch));

function splitStructuredValue(str) {
  const parts = [];
  let cur = "";
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "\\" && i + 1 < str.length) {
      cur += ch + str[i + 1];
      i++;
    } else if (ch === ";") {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  return parts;
}

function parsePropLine(line, rawLines) {
  const colon = indexOfUnquoted(line, ":");
  if (colon < 0) return null;
  const header = line.slice(0, colon);
  const rawValue = line.slice(colon + 1);
  const [rawName, ...rawParams] = splitUnquoted(header, ";");
  const dot = rawName.indexOf(".");
  const group = dot >= 0 ? rawName.slice(0, dot).trim().toLowerCase() : "";
  const prop = (dot >= 0 ? rawName.slice(dot + 1) : rawName).trim().toUpperCase();
  if (!prop) return null;
  const types = [];
  let encoding = "";
  let charset = "utf-8";
  let valueType = "";
  let labelParam = "";
  for (const rawParam of rawParams) {
    const trimmed = rawParam.trim();
    if (!trimmed) continue;
    const eq = indexOfUnquoted(trimmed, "=");
    if (eq >= 0) {
      const k = trimmed.slice(0, eq).trim().toUpperCase();
      const v = trimmed.slice(eq + 1).trim();
      if (k === "TYPE") {
        for (const item of splitUnquoted(v, ",")) {
          const tok = unquoteParam(item).trim().toUpperCase();
          if (tok) types.push(tok);
        }
      } else if (k === "ENCODING") encoding = unquoteParam(v).toUpperCase();
      else if (k === "CHARSET") charset = unquoteParam(v).toLowerCase();
      else if (k === "VALUE") valueType = unquoteParam(v).toLowerCase();
      else if (k === "LABEL") labelParam = unquoteParam(v);
    } else {
      const tok = unquoteParam(trimmed).toUpperCase();
      if (tok === "QUOTED-PRINTABLE") encoding = "QUOTED-PRINTABLE";
      else if (tok === "BASE64" || tok === "B") encoding = "BASE64";
      else if (/^(UTF-?8|UTF-?16(?:LE|BE)?|ISO-?8859-\d+|WINDOWS-\d+|US-ASCII|ASCII|LATIN1)$/i.test(tok)) charset = tok.toLowerCase();
      else if (!["8BIT", "7BIT", "BINARY"].includes(tok)) types.push(tok);
    }
  }
  return { group, prop, types, encoding, charset, valueType, labelParam, rawValue, rawLines };
}

function formatTypeLabel(prop, types, groupLabel) {
  const drop = new Set(["PREF", "INTERNET", "MSG"]);
  const filtered = types.filter((t) => !drop.has(t));
  let chosen = filtered;
  if (prop === "TEL") {
    const specific = filtered.filter((t) => t !== "VOICE");
    if (specific.length) chosen = specific;
  } else if (prop === "ADR") {
    const specific = filtered.filter((t) => !["POSTAL", "PARCEL", "DOM", "INTL"].includes(t));
    if (specific.length) chosen = specific;
  }
  const unique = [...new Set(chosen)];
  if (unique.length) return unique.join("/");
  return groupLabel || "";
}

function decodeField(rawValue, entry, structured = false) {
  const isQp = entry.encoding === "QUOTED-PRINTABLE";
  const decodePart = (part) => unescapeVCard(isQp ? decodeQuotedPrintable(part, entry.charset) : part);
  return structured ? splitStructuredValue(rawValue).map(decodePart) : decodePart(rawValue);
}

function parseVCards(text) {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let current = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^BEGIN:VCARD$/i.test(trimmed)) {
      if (current) blocks.push(current);
      current = [];
      continue;
    }
    if (/^END:VCARD$/i.test(trimmed)) {
      if (current) blocks.push(current);
      current = null;
      continue;
    }
    if (!current) continue;
    if (/^[ \t]/.test(line) && current.length) {
      const prev = current[current.length - 1];
      prev.rawLines.push(line);
      prev.unfolded = (prev.qp && /=$/.test(prev.unfolded) ? prev.unfolded.slice(0, -1) : prev.unfolded) + line.slice(1);
      prev.qp = isQuotedPrintableLine(prev.unfolded);
    } else if (current.length && current[current.length - 1].qp && /=$/.test(current[current.length - 1].unfolded)) {
      const prev = current[current.length - 1];
      prev.rawLines.push(line);
      prev.unfolded = prev.unfolded.slice(0, -1) + line;
      prev.qp = isQuotedPrintableLine(prev.unfolded);
    } else if (trimmed) {
      current.push({ rawLines: [line], unfolded: line, qp: isQuotedPrintableLine(line) });
    }
  }
  if (current) blocks.push(current);

  const cards = [];
  for (const block of blocks) {
    const entries = block.map((item) => parsePropLine(item.unfolded, item.rawLines)).filter(Boolean);
    if (!entries.some((e) => !["VERSION", "PRODID"].includes(e.prop))) continue;
    const groupLabels = new Map();
    for (const e of entries) {
      if (e.prop === "X-ABLABEL" && e.group) {
        const rawLabel = decodeField(e.rawValue, e).trim();
        const clean = rawLabel.startsWith("_$!<") && rawLabel.endsWith(">!$_") ? rawLabel.slice(4, -4) : rawLabel;
        if (clean) groupLabels.set(e.group, clean);
      }
    }
    let fn = "";
    let first = "";
    let last = "";
    let nDisplay = "";
    const orgs = [];
    const titles = [];
    const emails = [];
    const tels = [];
    const adrs = [];
    const labels = [];
    const urls = [];
    const notes = [];
    let bday = "";

    for (const e of entries) {
      const gl = e.group ? groupLabels.get(e.group) || "" : "";
      if (e.prop === "FN" && !fn) fn = decodeField(e.rawValue, e).trim();
      else if (e.prop === "N" && !nDisplay) {
        const [fam = "", giv = "", mid = "", pre = "", suf = ""] = decodeField(e.rawValue, e, true).map((s) => s.trim());
        last = fam;
        first = giv;
        nDisplay = [pre, giv, mid, fam, suf].filter(Boolean).join(" ");
      } else if (e.prop === "ORG") {
        const joined = decodeField(e.rawValue, e, true).map((s) => s.trim()).filter(Boolean).join(", ");
        if (joined) orgs.push(joined);
      } else if (e.prop === "TITLE") {
        const val = decodeField(e.rawValue, e).trim();
        if (val) titles.push(val);
      } else if (e.prop === "EMAIL") {
        const val = decodeField(e.rawValue, e).trim().replace(/^mailto:/i, "");
        if (val) emails.push({ type: formatTypeLabel("EMAIL", e.types, gl), value: val });
      } else if (e.prop === "TEL") {
        const val = decodeField(e.rawValue, e).trim().replace(/^tel:/i, "");
        if (val) tels.push({ type: formatTypeLabel("TEL", e.types, gl), value: val });
      } else if (e.prop === "ADR") {
        const parts = decodeField(e.rawValue, e, true).map((s) => s.replace(/\r?\n+/g, ", ").trim()).filter(Boolean);
        const textVal = parts.join(", ") || (e.labelParam ? unescapeVCard(e.labelParam).replace(/\r?\n+/g, ", ").trim() : "");
        if (textVal) adrs.push({ type: formatTypeLabel("ADR", e.types, gl), value: textVal });
      } else if (e.prop === "LABEL") {
        const textVal = decodeField(e.rawValue, e).replace(/\r?\n+/g, ", ").trim();
        if (textVal) labels.push({ type: formatTypeLabel("ADR", e.types, gl), value: textVal });
      } else if (e.prop === "BDAY" && !bday) {
        const raw = decodeField(e.rawValue, e).trim();
        bday = /^\d{8}$/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : raw;
      } else if (e.prop === "URL") {
        const val = decodeField(e.rawValue, e).trim();
        if (val) urls.push({ type: formatTypeLabel("URL", e.types, gl), value: val });
      } else if (e.prop === "NOTE") {
        const val = decodeField(e.rawValue, e).trim();
        if (val) notes.push(val);
      }
    }

    const finalAdrs = adrs.length ? adrs : labels;
    const formatTyped = (list) => list.map((item) => (item.type ? `${item.type}: ${item.value}` : item.value)).join("; ");
    const fields = {
      fn: fn || nDisplay,
      first,
      last,
      org: orgs.join("; "),
      title: titles.join("; "),
      email: formatTyped(emails),
      tel: formatTyped(tels),
      adr: formatTyped(finalAdrs),
      bday,
      url: formatTyped(urls),
      note: notes.join("\n"),
    };
    const searchText = Object.values(fields).join("\n").toLowerCase();
    cards.push({ fields, emails, tels, entries, searchText, isDuplicate: false, hasDuplicate: false, dupReason: "" });
  }
  return cards;
}

function markDuplicates(cards) {
  const seenEmails = new Map();
  const seenPhones = new Map();
  let duplicateCount = 0;
  for (const c of cards) {
    c.isDuplicate = false;
    c.hasDuplicate = false;
    c.dupReason = "";
  }
  for (const card of cards) {
    const reasons = [];
    for (const e of card.emails) {
      const key = e.value.trim().toLowerCase();
      if (!key) continue;
      const first = seenEmails.get(key);
      if (first && first !== card) {
        first.hasDuplicate = true;
        if (!reasons.includes("email")) reasons.push("email");
      } else if (!first) seenEmails.set(key, card);
    }
    for (const t of card.tels) {
      const digits = t.value.replace(/\D/g, "");
      if (digits.length < 4) continue;
      const first = seenPhones.get(digits);
      if (first && first !== card) {
        first.hasDuplicate = true;
        if (!reasons.includes("phone")) reasons.push("phone");
      } else if (!first) seenPhones.set(digits, card);
    }
    if (reasons.length) {
      card.isDuplicate = true;
      card.dupReason = `Duplicate ${reasons.join(" & ")}`;
      duplicateCount++;
    }
  }
  return duplicateCount;
}

function serializeCard(card, stripSet) {
  const strippedGroups = new Set();
  const activeGroups = new Set();
  for (const entry of card.entries) {
    if (stripSet.has(entry.prop)) {
      if (entry.group) strippedGroups.add(entry.group);
    } else if (entry.group && entry.prop !== "X-ABLABEL") {
      activeGroups.add(entry.group);
    }
  }
  const lines = [];
  for (const entry of card.entries) {
    if (stripSet.has(entry.prop)) continue;
    if (entry.prop === "X-ABLABEL" && entry.group && strippedGroups.has(entry.group) && !activeGroups.has(entry.group)) continue;
    lines.push(...entry.rawLines);
  }
  return `BEGIN:VCARD\r\n${lines.join("\r\n")}\r\nEND:VCARD\r\n`;
}

export function csvCell(value, formulaSafe, separator = ",") {
  let s = String(value ?? "");
  if (formulaSafe && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return s.includes(separator) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildVCardCsv(cards, columns, formulaSafe) {
  const header = columns.map(([, label]) => csvCell(label, formulaSafe)).join(",");
  const rows = cards.map((card) => columns.map(([key]) => csvCell(card.fields[key], formulaSafe)).join(","));
  return `\uFEFF${[header, ...rows].join("\r\n")}\r\n`;
}

function splitCardFilename(card, index, used) {
  const rawBase = (card.fields.fn || [card.fields.first, card.fields.last].filter(Boolean).join(" ") || card.fields.org || `contact-${index + 1}`).slice(0, 200);
  const clean = rawBase
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 64) || `contact-${index + 1}`;
  let candidate = clean;
  let n = 2;
  while (used.has(`${candidate}.vcf`.toLowerCase())) {
    candidate = `${clean}-${n++}`;
  }
  const filename = `${candidate}.vcf`;
  used.add(filename.toLowerCase());
  return filename;
}

const vcard = {
  id: "vcard",
  name: "vCard (.vcf) to CSV & splitter",
  desc: "Convert, merge, and split .vcf contact files into CSV or individual cards.",
  category: "Converters",
  icon: "vcf",
  render(root) {
    const colChecks = VC_COLUMNS.map(
      ([key, label]) => `<label class="check"><input type="checkbox" data-col="${key}" checked> ${esc(label)}</label>`,
    ).join("");
    root.innerHTML = io(
      pane("in", {
        title: "vCard input",
        tools: `<button type="button" class="button small quiet" id="vcard-sample">Try a sample</button><button type="button" class="button small quiet" id="vcard-clear">Clear</button>`,
        body: `<div class="field"><label for="vcard-file">Open .vcf / .vcard files</label><input id="vcard-file" type="file" multiple accept=".vcf,.vcard,text/vcard,text/x-vcard"><span class="hint">Select or drop one or many .vcf files. Processed in your browser only — nothing leaves your device.</span></div><ul id="vcard-files" class="vc-files" aria-label="Loaded vCard files" hidden></ul><div class="field"><label for="vcard-input">Or paste vCard text</label><textarea id="vcard-input" class="mono code" spellcheck="false" autocapitalize="off" placeholder="BEGIN:VCARD&#10;VERSION:3.0&#10;FN:Alex Rivera&#10;EMAIL:alex@example.org&#10;END:VCARD"></textarea></div><fieldset class="har-opts"><legend>Duplicate detection &amp; CSV options</legend><div class="vc-checks"><label class="check"><input id="vcard-find-dups" type="checkbox"> Detect duplicates by email / phone</label><label class="check"><input id="vcard-only-dups" type="checkbox" disabled> Show duplicates only</label><label class="check"><input id="vcard-skip-dups" type="checkbox" disabled> Exclude duplicates from exports</label><label class="check"><input id="vcard-csv-safe" type="checkbox"> Guard CSV formulas (prefix leading =, +, -, @)</label></div></fieldset><fieldset class="har-opts"><legend>Privacy strip for merged / split .vcf</legend><div class="checks"><label class="check"><input type="checkbox" id="vcard-strip-photo" data-strip="PHOTO"> PHOTO</label><label class="check"><input type="checkbox" id="vcard-strip-note" data-strip="NOTE"> NOTE</label><label class="check"><input type="checkbox" id="vcard-strip-bday" data-strip="BDAY"> BDAY</label><label class="check"><input type="checkbox" id="vcard-strip-adr" data-strip="ADR"> ADR</label></div></fieldset>`,
        foot: `<p id="vcard-summary" class="status" role="status" aria-live="polite"></p>`,
      }),
      pane("out", {
        title: "Contacts & exports",
        tools: `<button type="button" class="button small primary" id="vcard-csv" disabled>Download CSV</button><button type="button" class="button small" id="vcard-merge" disabled>Merge .vcf</button><button type="button" class="button small" id="vcard-split" disabled>Split .zip</button>`,
        body: `<div class="field"><label for="vcard-search">Filter contacts</label><input id="vcard-search" type="search" placeholder="Filter by name, email, phone, org, note…" autocomplete="off" spellcheck="false"></div><fieldset class="har-opts"><legend>Columns (preview &amp; CSV)</legend><div class="checks" id="vcard-columns">${colChecks}</div></fieldset><p id="vcard-count" class="hint" aria-live="polite">No contacts loaded yet.</p><div class="table-scroll vc-scroll" tabindex="0" role="region" aria-label="Parsed contacts preview"><table class="data-table vc-table"><caption class="sr-only">Parsed contacts preview</caption><thead id="vcard-thead"></thead><tbody id="vcard-tbody"><tr><td>Load or paste a .vcf file to preview contacts.</td></tr></tbody></table></div>`,
        foot: `<p class="hint">CSV exports use UTF-8 with BOM (Excel-ready) and RFC 4180 quoting. Split creates individual .vcf cards inside a local .zip.</p>`,
      }),
    );

    const fileInput = $(root, "#vcard-file");
    const fileList = $(root, "#vcard-files");
    const input = $(root, "#vcard-input");
    const search = $(root, "#vcard-search");
    const findDups = $(root, "#vcard-find-dups");
    const onlyDups = $(root, "#vcard-only-dups");
    const skipDups = $(root, "#vcard-skip-dups");
    const csvSafe = $(root, "#vcard-csv-safe");
    const summary = $(root, "#vcard-summary");
    const countEl = $(root, "#vcard-count");
    const thead = $(root, "#vcard-thead");
    const tbody = $(root, "#vcard-tbody");
    const csvBtn = $(root, "#vcard-csv");
    const mergeBtn = $(root, "#vcard-merge");
    const splitBtn = $(root, "#vcard-split");
    const controller = new AbortController();
    const on = (el, type, fn) => el.addEventListener(type, fn, { signal: controller.signal });

    let fileSources = [];
    let pastedCards = [];
    let allCards = [];
    let duplicateCount = 0;
    let fileErrors = [];
    let timer = 0;

    const selectedColumns = () => {
      const checked = new Set($$(root, "#vcard-columns input:checked").map((el) => el.dataset.col));
      return VC_COLUMNS.filter(([key]) => checked.has(key));
    };
    const stripSet = () => new Set($$(root, "[data-strip]:checked").map((el) => el.dataset.strip));

    function renderFileList() {
      fileList.hidden = fileSources.length === 0;
      fileList.innerHTML = fileSources
        .map(
          (f, i) =>
            `<li><span class="mono">${esc(f.name)}</span> <span class="hint">(${f.cards.length})</span> <button type="button" class="button small quiet" data-remove-file="${i}" aria-label="Remove ${esc(f.name)}">×</button></li>`,
        )
        .join("");
    }

    function recompute() {
      allCards = [...fileSources.flatMap((f) => f.cards), ...pastedCards];
      duplicateCount = findDups.checked ? markDuplicates(allCards) : 0;
      if (!findDups.checked) {
        for (const c of allCards) {
          c.isDuplicate = false;
          c.hasDuplicate = false;
          c.dupReason = "";
        }
        onlyDups.checked = false;
        skipDups.checked = false;
      }
      onlyDups.disabled = !findDups.checked;
      skipDups.disabled = !findDups.checked;
      renderView();
    }

    function getVisibleCards() {
      const q = search.value.trim().toLowerCase();
      return allCards.filter((card) => {
        if (findDups.checked && onlyDups.checked && !card.isDuplicate && !card.hasDuplicate) return false;
        return !q || card.searchText.includes(q);
      });
    }

    function getExportCards() {
      const visible = getVisibleCards();
      return findDups.checked && skipDups.checked ? visible.filter((c) => !c.isDuplicate) : visible;
    }

    function renderView() {
      const cols = selectedColumns();
      const visible = getVisibleCards();
      const exportCards = getExportCards();
      const hasAnyInput = allCards.length > 0 || fileSources.length > 0 || input.value.trim() !== "";

      if (!allCards.length) {
        if (fileErrors.length) {
          summary.dataset.state = "error";
          summary.textContent = fileErrors.join(" ");
        } else if (input.value.trim()) {
          summary.dataset.state = "error";
          summary.textContent = "No vCard blocks (BEGIN:VCARD … END:VCARD) found.";
        } else {
          summary.textContent = "";
          delete summary.dataset.state;
        }
        countEl.textContent = "No contacts loaded yet.";
        thead.innerHTML = "";
        tbody.innerHTML = `<tr><td>${hasAnyInput ? esc(summary.textContent || "No contacts found.") : "Load or paste a .vcf file to preview contacts."}</td></tr>`;
        csvBtn.disabled = true;
        mergeBtn.disabled = true;
        splitBtn.disabled = true;
        return;
      }

      const dupNote = findDups.checked ? `, ${duplicateCount} duplicate${duplicateCount === 1 ? "" : "s"}` : "";
      const errNote = fileErrors.length ? ` ${fileErrors.join(" ")}` : "";
      summary.dataset.state = fileErrors.length ? "error" : "ok";
      summary.textContent = `Parsed ${allCards.length} contact${allCards.length === 1 ? "" : "s"}${dupNote}.${errNote}`;

      const exportNote = exportCards.length !== visible.length ? ` (${exportCards.length} in export after omitting duplicates)` : "";
      countEl.textContent =
        visible.length === allCards.length
          ? `Showing ${visible.length} contact${visible.length === 1 ? "" : "s"}${exportNote}.`
          : `Showing ${visible.length} of ${allCards.length} contact${allCards.length === 1 ? "" : "s"}${exportNote}.`;

      const showDupCol = findDups.checked;
      csvBtn.disabled = !exportCards.length || !cols.length;
      mergeBtn.disabled = !exportCards.length;
      splitBtn.disabled = !exportCards.length;

      if (!cols.length) {
        thead.innerHTML = "";
        tbody.innerHTML = '<tr><td>Select at least one column above to preview and export CSV.</td></tr>';
        return;
      }
      if (!visible.length) {
        thead.innerHTML = "";
        tbody.innerHTML = '<tr><td>No contacts match the current filter.</td></tr>';
        return;
      }

      thead.innerHTML = `<tr>${showDupCol ? '<th scope="col">Status</th>' : ""}${cols.map(([, label]) => `<th scope="col">${esc(label)}</th>`).join("")}</tr>`;
      const shown = visible.slice(0, VC_PREVIEW_LIMIT);
      tbody.innerHTML =
        shown
          .map((card) => {
            const dupCell = showDupCol
              ? `<td>${card.isDuplicate ? `<span class="hc-sev" data-sev="medium">${esc(card.dupReason)}</span>` : card.hasDuplicate ? '<span class="hc-sev" data-sev="info">Has duplicate</span>' : ""}</td>`
              : "";
            const cells = cols.map(([key]) => `<td>${esc(card.fields[key])}</td>`).join("");
            return `<tr>${dupCell}${cells}</tr>`;
          })
          .join("") +
        (visible.length > shown.length
          ? `<tr><td colspan="${cols.length + (showDupCol ? 1 : 0)}">${visible.length - shown.length} more contacts are included in exports.</td></tr>`
          : "");
    }

    function runText() {
      fileErrors = [];
      pastedCards = input.value.trim() ? parseVCards(input.value) : [];
      recompute();
    }

    function clearAll() {
      clearTimeout(timer);
      fileSources = [];
      pastedCards = [];
      allCards = [];
      duplicateCount = 0;
      fileErrors = [];
      fileInput.value = "";
      input.value = "";
      search.value = "";
      findDups.checked = false;
      onlyDups.checked = false;
      onlyDups.disabled = true;
      skipDups.checked = false;
      skipDups.disabled = true;
      renderFileList();
      renderView();
    }

    on(input, "input", () => {
      clearTimeout(timer);
      timer = setTimeout(runText, 150);
    });
    on(search, "input", renderView);
    on(findDups, "change", recompute);
    on(onlyDups, "change", renderView);
    on(skipDups, "change", renderView);
    on($(root, "#vcard-columns"), "change", renderView);

    on(fileList, "click", (e) => {
      const btn = e.target.closest("[data-remove-file]");
      if (!btn) return;
      fileSources.splice(Number(btn.dataset.removeFile), 1);
      renderFileList();
      recompute();
    });

    on(fileInput, "change", async (e) => {
      const files = [...e.target.files];
      e.target.value = "";
      if (!files.length) return;
      fileErrors = [];
      let totalSize = fileSources.reduce((n, f) => n + f.size, 0);
      for (const file of files) {
        if (totalSize + file.size > VC_MAX_FILES_BYTES) {
          fileErrors.push(`${file.name} skipped (total limit is ${fmt(VC_MAX_FILES_BYTES)}).`);
          continue;
        }
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const cards = parseVCards(decodeVcfBytes(bytes));
          if (!cards.length) {
            fileErrors.push(`${file.name} had no vCard entries.`);
            continue;
          }
          totalSize += file.size;
          fileSources.push({ name: file.name, size: file.size, cards });
        } catch {
          fileErrors.push(`${file.name} could not be read.`);
        }
      }
      renderFileList();
      recompute();
    });

    on($(root, "#vcard-sample"), "click", () => {
      clearAll();
      input.value = VC_SAMPLE;
      runText();
    });

    on($(root, "#vcard-clear"), "click", () => {
      clearAll();
      input.focus();
      toast("Cleared contacts");
    });

    on(csvBtn, "click", () => {
      const cards = getExportCards();
      const cols = selectedColumns();
      if (!cards.length || !cols.length) return;
      download(buildVCardCsv(cards, cols, csvSafe.checked), "contacts.csv", "text/csv;charset=utf-8");
    });

    on(mergeBtn, "click", () => {
      const cards = getExportCards();
      if (!cards.length) return;
      const strip = stripSet();
      const merged = cards.map((card) => serializeCard(card, strip)).join("");
      download(merged, "contacts-merged.vcf", "text/vcard;charset=utf-8");
    });

    on(splitBtn, "click", async () => {
      const cards = getExportCards();
      if (!cards.length) return;
      splitBtn.disabled = true;
      try {
        const enc = new TextEncoder();
        const strip = stripSet();
        const used = new Set();
        const entries = cards.map((card, i) => ({
          name: splitCardFilename(card, i, used),
          data: enc.encode(serializeCard(card, strip)),
        }));
        const zip = await buildZip(entries);
        if (controller.signal.aborted) return;
        download(zip, "contacts-split.zip", "application/zip");
      } catch (err) {
        if (controller.signal.aborted) return;
        summary.dataset.state = "error";
        summary.textContent = err.message || "Could not create ZIP archive.";
      } finally {
        if (!controller.signal.aborted) splitBtn.disabled = !getExportCards().length;
      }
    });

    return () => {
      controller.abort();
      clearTimeout(timer);
      fileSources = [];
      pastedCards = [];
      allCards = [];
    };
  },
};

const xlsxcsv = {
  id: "xlsxcsv",
  name: "Excel (XLSX) to CSV",
  desc: "Preview a workbook and save one sheet or all sheets as CSV or TSV.",
  category: "Converters",
  icon: "x→c",
  render(root) {
    root.innerHTML = io(
      pane("in", {
        title: "Workbook",
        tools: `<button type="button" class="button small quiet" id="xlsx-clear">Clear</button>`,
        body: `<div class="field"><label for="xlsx-file">Open an Excel workbook (.xlsx)</label>
          <input id="xlsx-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
          <span class="hint">The file stays in this tab. Formulas use their last saved results and are never run.</span></div>
          <div class="field"><label for="xlsx-sheet">Worksheet</label><select id="xlsx-sheet" disabled></select></div>
          <div class="field"><label for="xlsx-separator">Column separator</label>
          <select id="xlsx-separator"><option value=",">Comma (CSV)</option><option value=";">Semicolon (CSV)</option><option value="tab">Tab (TSV)</option></select></div>
          <div class="vc-checks">
          <label class="check"><input type="checkbox" id="xlsx-expand"> Repeat values across merged cells</label>
          <label class="check"><input type="checkbox" id="xlsx-bom" checked> Include UTF-8 BOM for Excel</label>
          <label class="check"><input type="checkbox" id="xlsx-guard" checked> Guard formula-like text in downloads</label>
          </div>`,
        foot: `<p id="xlsx-status" class="status" role="status">Choose a workbook to preview its sheets.</p>`,
      }),
      pane("out", {
        title: "Preview",
        tools: `<button type="button" class="button small primary" id="xlsx-save" disabled>Download CSV</button>
          <button type="button" class="button small" id="xlsx-all" disabled>All sheets (.zip)</button>`,
        body: `<p class="hint" id="xlsx-count">Up to 100 rows and 50 columns. Downloads include the full sheet.</p>
          <div class="table-scroll vc-scroll" tabindex="0" role="region" aria-label="Worksheet preview" hidden>
          <table class="data-table vc-table"><caption class="sr-only">Worksheet preview</caption>
          <thead id="xlsx-head"></thead><tbody id="xlsx-body"></tbody></table></div>
          <p class="hint" id="xlsx-notes"></p>`,
        foot: `<p class="hint">The guard adds an apostrophe before text starting with =, +, - or @. Negative numbers stay numeric.</p>`,
      }),
    );

    const el = (name) => $(root, "#xlsx-" + name);
    const picker = el("sheet"), status = el("status"), table = $(root, ".table-scroll");
    const hint = el("count").textContent;
    let worker, lastFocus;

    function busy(working) {
      if (working && root.contains(document.activeElement)) lastFocus = document.activeElement;
      const disabled = working || !picker.options.length;
      picker.disabled = el("save").disabled = el("all").disabled = disabled;
      for (const id of ["file", "expand", "separator", "guard", "bom"]) el(id).disabled = working;
      if (!working && document.activeElement === document.body) lastFocus?.focus({ preventScroll: true });
    }

    function reset(message) {
      picker.replaceChildren();
      el("body").replaceChildren();
      el("head").replaceChildren();
      table.hidden = true;
      el("count").textContent = hint;
      el("notes").textContent = "";
      status.textContent = message;
      busy(false);
    }

    function preview() {
      if (!picker.options.length) return;
      busy(true);
      worker.postMessage({ preview: true, index: picker.selectedIndex, expand: el("expand").checked });
    }

    function show({ rows, width, height, missing }) {
      const letters = (n) => (n >= 26 ? String.fromCharCode(64 + Math.floor(n / 26)) : "") + String.fromCharCode(65 + n % 26);
      const header = (rows[0] || []).map((_, i) => `<th scope="col">${letters(i)}</th>`).join("");
      el("head").innerHTML = `<tr><th scope="col">#</th>${header}</tr>`;
      el("body").innerHTML = rows.map((row, i) =>
        `<tr><th scope="row">${i + 1}</th>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`,
      ).join("");
      table.hidden = !rows.length;
      table.scrollTop = table.scrollLeft = 0;
      el("count").textContent = height
        ? `Showing ${rows.length} of ${height.toLocaleString()} rows and ${rows[0].length} of ${width} columns. Only the preview shortens long text.`
        : "This worksheet is empty.";
      status.textContent = missing
        ? `${missing} ${missing === 1 ? "formula has" : "formulas have"} no saved result. Those cells export as blanks.`
        : "Ready to download.";
      busy(false);
    }

    function start() {
      worker = new Worker(new URL("./xlsx-worker.js", import.meta.url), { type: "module" });
      worker.onerror = () => {
        worker.terminate();
        worker = null;
        reset("Could not start the workbook reader. Reload this page and try again.");
      };
      worker.onmessage = ({ data }) => {
        if (data.status) status.textContent = data.status;
        else if (data.error) {
          status.textContent = data.error;
          busy(false);
        } else if (data.sheets) {
          for (const s of data.sheets) picker.add(new Option(s.name + (s.hidden ? " (hidden)" : "")));
          picker.selectedIndex = Math.max(0, data.sheets.findIndex((s) => !s.hidden));
          if (data.sheets.some((s) => s.hidden)) el("notes").textContent = "The ZIP also includes hidden worksheets.";
          preview();
        } else if (data.rows) show(data);
        else if (data.file) {
          download(data.file, data.name);
          status.textContent = `Prepared ${data.name}.`;
          busy(false);
        }
      };
    }

    function save(all) {
      busy(true);
      worker.postMessage({
        all, index: picker.selectedIndex, expand: el("expand").checked,
        separator: el("separator").value === "tab" ? "\t" : el("separator").value,
        guard: el("guard").checked, bom: el("bom").checked,
      });
    }

    // Load the local worker scripts before a workbook is selected.
    start();
    el("file").onchange = () => {
      const file = el("file").files[0];
      if (!file) return;
      reset("Reading workbook…");
      if (!/\.xlsx$/i.test(file.name)) {
        worker?.terminate();
        worker = null;
        status.textContent = "Choose an .xlsx workbook. Save older .xls files as .xlsx first.";
        return;
      }
      if (!worker) start();
      busy(true);
      worker.postMessage({ file });
    };
    el("clear").onclick = () => {
      worker?.terminate();
      worker = null;
      reset("Workbook cleared.");
      el("file").value = "";
      el("file").focus();
    };
    picker.onchange = el("expand").onchange = preview;
    el("separator").onchange = () => {
      el("save").textContent = el("separator").value === "tab" ? "Download TSV" : "Download CSV";
    };
    el("save").onclick = () => save(false);
    el("all").onclick = () => save(true);
    return () => worker?.terminate();
  },
};

export const converterTools = [units, numbase, vcard, xlsxcsv];
