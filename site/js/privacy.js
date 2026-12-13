import {
  $,
  $$,
  esc,
  copyButton,
  download,
  fmt,
  get,
  save,
  uid,
  io,
  pane,
} from "./common.js";
const password = {
  id: "password",
  name: "Password generator",
  desc: "Create a strong, random password in a few clicks.",
  category: "Privacy",
  icon: "🔑",
  render(root) {
    root.innerHTML = io(
      pane("in", {
        title: "Recipe",
        body: `<div class="field"><div class="output-head"><label for="password-length">Length</label><input id="password-length-number" type="number" min="4" max="128" value="20" aria-label="Password length number" style="width:84px"></div><input id="password-length" type="range" min="4" max="128" value="20"></div><div class="field"><span class="field-label" id="password-sets">Characters</span><div class="checks" role="group" aria-labelledby="password-sets"><label class="toggle"><input id="password-lower" type="checkbox" checked><span>lowercase</span></label><label class="toggle"><input id="password-upper" type="checkbox" checked><span>UPPERCASE</span></label><label class="toggle"><input id="password-digits" type="checkbox" checked><span>Numbers</span></label><label class="toggle"><input id="password-symbols" type="checkbox" checked><span>Symbols</span></label></div></div>`,
        foot: `<button class="button primary" id="password-generate" data-primary>Generate password</button><div id="password-error" class="error" role="status"></div>`,
      }),
      pane("out", {
        title: "Your password",
        tools: copyButton("password-output"),
        body: `<label class="sr-only" for="password-output">Your password</label><textarea id="password-output" class="mono password-out" readonly rows="3" autocomplete="off" spellcheck="false"></textarea><div><div class="output-head"><span class="field-label">Estimated strength</span><span id="password-strength" class="hint"></span></div><div class="bar"><span id="password-meter"></span></div></div>`,
        foot: `<p class="status" data-state="ok">Made with your browser’s secure random source. Never sent, never stored.</p>`,
      }),
    );
    const r = $(root, "#password-length"),
      n = $(root, "#password-length-number");
    const sets = [
      ["#password-lower", "abcdefghijklmnopqrstuvwxyz"],
      ["#password-upper", "ABCDEFGHIJKLMNOPQRSTUVWXYZ"],
      ["#password-digits", "0123456789"],
      ["#password-symbols", "!@#$%^&*()-_=+[]{}?"],
    ];
    function rand(max) {
      const limit = Math.floor(4294967296 / max) * max;
      let x;
      do {
        x = crypto.getRandomValues(new Uint32Array(1))[0];
      } while (x >= limit);
      return x % max;
    }
    function generate() {
      let chosen = sets.filter(([id]) => $(root, id).checked).map((x) => x[1]);
      if (!chosen.length) {
        $(root, "#password-error").textContent =
          "Choose at least one character type.";
        $(root, "#password-output").value = "";
        $(root, "#password-strength").textContent = "";
        $(root, "#password-meter").style.width = "0";
        return;
      }
      $(root, "#password-error").textContent = "";
      const len = Math.max(4, Math.min(128, Number(n.value) || 20));
      n.value = r.value = len;
      const all = chosen.join("");
      let chars = chosen.map((s) => s[rand(s.length)]);
      while (chars.length < len) chars.push(all[rand(all.length)]);
      for (let i = chars.length - 1; i > 0; i--) {
        const j = rand(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
      }
      $(root, "#password-output").value = chars.join("");
      let bits = Math.floor(len * Math.log2(all.length));
      const level = bits >= 80 ? "Strong" : bits >= 50 ? "Good" : "Weak";
      $(root, "#password-strength").textContent =
        `${level}, about ${bits} bits`;
      $(root, "#password-meter").dataset.level = level.toLowerCase();
      $(root, "#password-meter").style.width =
        Math.min(100, (bits / 100) * 100) + "%";
    }
    r.addEventListener("input", () => {
      n.value = r.value;
      generate();
    });
    n.addEventListener("input", () => {
      const v = Number(n.value);
      if (n.value !== "" && v >= 4 && v <= 128) {
        r.value = v;
        generate();
      }
    });
    n.addEventListener("change", generate);
    sets.forEach(([id]) => $(root, id).addEventListener("change", generate));
    $(root, "#password-generate").onclick = generate;
    generate();
  },
};
// MD5 works on bytes so text and files use the same implementation.
export function md5(bytes) {
  const n = bytes.length,
    total = ((n + 9 + 63) >> 6) << 6,
    b = new Uint8Array(total);
  b.set(bytes);
  b[n] = 128;
  let bitLen = BigInt(n) * 8n;
  for (let i = 0; i < 8; i++)
    b[total - 8 + i] = Number((bitLen >> BigInt(8 * i)) & 255n);
  let a0 = 0x67452301,
    b0 = 0xefcdab89,
    c0 = 0x98badcfe,
    d0 = 0x10325476;
  const s = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4,
      11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6,
      10, 15, 21,
    ],
    k = Array.from(
      { length: 64 },
      (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0,
    );
  for (let off = 0; off < total; off += 64) {
    const m = new Uint32Array(16);
    for (let j = 0; j < 16; j++)
      m[j] =
        (b[off + j * 4] |
          (b[off + j * 4 + 1] << 8) |
          (b[off + j * 4 + 2] << 16) |
          (b[off + j * 4 + 3] << 24)) >>>
        0;
    let a = a0,
      bb = b0,
      c = c0,
      d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) {
        f = (bb & c) | (~bb & d);
        g = i;
      } else if (i < 32) {
        f = (d & bb) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = bb ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (bb | ~d);
        g = (7 * i) % 16;
      }
      let x = (a + f + k[i] + m[g]) >>> 0;
      a = d;
      d = c;
      c = bb;
      bb = (bb + ((x << s[i]) | (x >>> (32 - s[i])))) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + bb) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0]
    .map((x) =>
      [0, 8, 16, 24]
        .map((j) => ((x >>> j) & 255).toString(16).padStart(2, "0"))
        .join(""),
    )
    .join("");
}
const hash = {
  id: "hash",
  name: "Hash generator",
  desc: "Calculate common hashes for text or a local file.",
  category: "Privacy",
  icon: "#",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="hash-input">Text to hash</label><textarea id="hash-input" placeholder="Type or paste text here"></textarea></div><div class="field"><label for="hash-file">Or choose a file</label><input type="file" id="hash-file"><span class="hint">A selected file takes priority.</span><div><button type="button" id="hash-clear" class="button small">Clear file</button></div></div><div id="hash-error" class="error" role="status"></div>${["md5", "sha1", "sha256", "sha384", "sha512"].map((a) => `<div class="field"><div class="output-head"><label for="hash-out-${a}">${a.toUpperCase().replace("SHA", "SHA-")}</label>${copyButton("hash-out-" + a)}</div><input class="mono" id="hash-out-${a}" readonly></div>`).join("")}</div>`;
    let turn = 0;
    async function run() {
      const own = ++turn;
      try {
        const f = $(root, "#hash-file").files[0];
        const bytes = f
          ? new Uint8Array(await f.arrayBuffer())
          : new TextEncoder().encode($(root, "#hash-input").value);
        const sums = await Promise.all(
          ["SHA-1", "SHA-256", "SHA-384", "SHA-512"].map((a) =>
            crypto.subtle
              .digest(a, bytes)
              .then((b) =>
                Array.from(new Uint8Array(b), (x) =>
                  x.toString(16).padStart(2, "0"),
                ).join(""),
              ),
          ),
        );
        if (own !== turn) return;
        $(root, "#hash-out-md5").value = md5(bytes);
        ["sha1", "sha256", "sha384", "sha512"].forEach(
          (a, i) => ($(root, "#hash-out-" + a).value = sums[i]),
        );
        $(root, "#hash-error").textContent = "";
      } catch (e) {
        $(root, "#hash-error").textContent =
          "Unable to hash this input in this browser.";
      }
    }
    $(root, "#hash-input").oninput = run;
    $(root, "#hash-file").onchange = run;
    $(root, "#hash-clear").onclick = () => {
      $(root, "#hash-file").value = "";
      run();
    };
    run();
  },
};
const fingerprint = {
  id: "fingerprint",
  name: "What my browser reveals",
  desc: "See the small details your browser shares with websites.",
  category: "Privacy",
  icon: "◉",
  render(root) {
    root.innerHTML = `<div class="stack"><p>Many ordinary browser details can be combined into a fingerprint. Uniqueness depends on who else is being compared; this page cannot measure that. Everything shown here is collected and displayed locally.</p><div class="output-head"><strong>Browser details</strong>${copyButton("fingerprint-output")}</div><div class="table-scroll"><table class="data-table"><tbody id="fingerprint-output"></tbody></table></div></div>`;
    const nav = navigator;
    let canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 60;
    let ctx = canvas.getContext("2d");
    ctx.fillStyle = "#f2b342";
    ctx.fillRect(0, 0, 240, 60);
    ctx.font = "17px serif";
    ctx.fillStyle = "#264d7a";
    ctx.fillText("Oply ◉ fingerprint", 5, 30);
    let raw = canvas.toDataURL();
    let gl = document.createElement("canvas").getContext("webgl");
    let renderer = "Not available";
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      renderer = ext
        ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER);
    }
    let available = 0;
    try {
      localStorage.setItem("oply-storage-check", "1");
      localStorage.removeItem("oply-storage-check");
      available = "Available";
    } catch (e) {
      available = "Unavailable";
    }
    const names = [
      "Arial",
      "Verdana",
      "Georgia",
      "Times New Roman",
      "Courier New",
      "Trebuchet MS",
      "Tahoma",
      "Comic Sans MS",
      "Impact",
      "Palatino",
      "Monaco",
      "Consolas",
    ];
    ctx.font = "20px monospace";
    let base = ctx.measureText("mmmmmmmmlli").width;
    let count = names.filter((name) => {
      ctx.font = `20px "${name}", monospace`;
      return ctx.measureText("mmmmmmmmlli").width !== base;
    }).length;
    let rows = [
      ["User agent", nav.userAgent],
      ["Platform", nav.platform || "Not available"],
      ["Languages", (nav.languages || []).join(", ")],
      ["Timezone", Intl.DateTimeFormat().resolvedOptions().timeZone],
      ["Screen", `${screen.width} × ${screen.height}`],
      ["Device pixel ratio", window.devicePixelRatio],
      ["Color depth", `${screen.colorDepth} bits`],
      ["Logical cores", nav.hardwareConcurrency || "Not available"],
      [
        "Device memory",
        nav.deviceMemory ? `${nav.deviceMemory} GB (approx.)` : "Not available",
      ],
      ["Touch points", nav.maxTouchPoints || 0],
      ["Cookies enabled", nav.cookieEnabled ? "Yes" : "No"],
      ["Do Not Track", nav.doNotTrack || "Not set"],
      ["Canvas fingerprint hash", "Calculating…"],
      ["WebGL renderer", renderer],
      ["Fonts detected (rough guess)", `${count} of ${names.length} checked`],
      [
        "Plugins",
        [...(nav.plugins || [])].map((x) => x.name).join(", ") ||
          "None reported",
      ],
      [
        "Connection",
        nav.connection
          ? `${nav.connection.effectiveType || "Unknown"}${nav.connection.downlink ? `, ${nav.connection.downlink} Mbps` : ""}`
          : "Not available",
      ],
      ["Local storage", available],
    ];
    function paint() {
      $(root, "#fingerprint-output").innerHTML = rows
        .map(
          ([k, v]) =>
            `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`,
        )
        .join("");
    }
    paint();
    crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(raw))
      .then((b) => {
        rows[12][1] = Array.from(new Uint8Array(b), (x) =>
          x.toString(16).padStart(2, "0"),
        ).join("");
        paint();
      })
      .catch(() => {});
  },
};
const notes = {
  id: "notes",
  name: "Temporary / local notes",
  desc: "Jot things down and keep them on this device.",
  category: "Privacy",
  icon: "▤",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="row"><button id="notes-new" class="button primary">+ New note</button><label class="check"><input type="checkbox" id="notes-burn"> Burn after closing this tab</label></div><p class="hint">Notes save automatically. Burn mode keeps a separate set only for this tab's session.</p><div class="grid-two"><div class="stack"><div class="field"><label for="notes-search">Search notes</label><input id="notes-search" type="search" placeholder="Search your notes"></div><div id="notes-list" class="note-list" aria-label="Notes"></div></div><div class="field"><div class="output-head"><label for="notes-text">Note</label>${copyButton("notes-text")}</div><textarea id="notes-text" placeholder="Start writing…" style="min-height:280px"></textarea><span id="notes-status" class="hint">Saved on this device</span></div></div></div>`;
    let mode = get("oply-notes-mode", "local", sessionStorage),
      items = [],
      current = "";
    const burn = $(root, "#notes-burn");
    burn.checked = mode === "session";
    function store() {
      return mode === "session" ? sessionStorage : localStorage;
    }
    function persist() {
      save("oply-notes-v1", JSON.stringify(items), store());
    }
    function load() {
      try {
        items = JSON.parse(get("oply-notes-v1", "[]", store()));
        if (!Array.isArray(items)) items = [];
      } catch (e) {
        items = [];
      }
      if (!items.length) items = [{ id: uid(), text: "" }];
      current = items[0].id;
      persist();
      paint();
    }
    function paint() {
      let query = $(root, "#notes-search").value.toLowerCase();
      $(root, "#notes-list").innerHTML =
        items
          .filter((n) => n.text.toLowerCase().includes(query))
          .map(
            (n) =>
              `<div class="note-item ${n.id === current ? "selected" : ""}"><button type="button" data-note="${esc(n.id)}">${esc(n.text.trim().split("\n")[0] || "Untitled note")}</button><button type="button" class="delete-note" data-delete="${esc(n.id)}" aria-label="Delete note">✕</button></div>`,
          )
          .join("") || '<span class="hint">No notes found.</span>';
      let active = items.find((n) => n.id === current);
      if (document.activeElement !== $(root, "#notes-text"))
        $(root, "#notes-text").value = active?.text || "";
      $(root, "#notes-status").textContent =
        mode === "session"
          ? "Saved for this tab session"
          : "Saved on this device";
    }
    $(root, "#notes-new").onclick = () => {
      const n = { id: uid(), text: "" };
      items.unshift(n);
      current = n.id;
      persist();
      paint();
      $(root, "#notes-text").focus();
    };
    $(root, "#notes-text").oninput = (e) => {
      let item = items.find((n) => n.id === current);
      if (item) {
        item.text = e.target.value;
        persist();
        paint();
      }
    };
    $(root, "#notes-search").oninput = paint;
    $(root, "#notes-list").onclick = (e) => {
      let del = e.target.closest("[data-delete]"),
        sel = e.target.closest("[data-note]");
      if (del) {
        items = items.filter((n) => n.id !== del.dataset.delete);
        if (!items.length) items = [{ id: uid(), text: "" }];
        if (!items.some((n) => n.id === current)) current = items[0].id;
        persist();
        $(root, "#notes-text").value = items.find((n) => n.id === current).text;
        paint();
      } else if (sel) {
        current = sel.dataset.note;
        $(root, "#notes-text").value = items.find((n) => n.id === current).text;
        paint();
      }
    };
    burn.onchange = () => {
      mode = burn.checked ? "session" : "local";
      save("oply-notes-mode", mode, sessionStorage);
      load();
    };
    load();
  },
};
function readExif(buffer) {
  const v = new DataView(buffer),
    length = v.byteLength;
  if (length < 4 || v.getUint16(0) !== 0xffd8) return {};
  let off = 2,
    tiff = 0,
    end = 0;
  while (off + 4 <= length) {
    if (v.getUint8(off) !== 255) break;
    let marker = v.getUint8(off + 1);
    if (marker === 0xda || marker === 0xd9) break;
    let size = v.getUint16(off + 2);
    if (size < 2 || off + 2 + size > length) break;
    if (
      marker === 0xe1 &&
      size >= 8 &&
      v.getUint32(off + 4) === 0x45786966 &&
      v.getUint16(off + 8) === 0
    ) {
      tiff = off + 10;
      end = off + 2 + size;
      break;
    }
    off += 2 + size;
  }
  if (!tiff || tiff + 8 > end) return {};
  let le = v.getUint16(tiff) === 0x4949;
  if (!le && v.getUint16(tiff) !== 0x4d4d) return {};
  const u16 = (o) => v.getUint16(o, le),
    u32 = (o) => v.getUint32(o, le),
    i32 = (o) => v.getInt32(o, le);
  if (u16(tiff + 2) !== 42) return {};
  let data = {},
    gps = {};
  const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  function parse(pos, kind, depth = 0) {
    if (depth > 3 || pos < tiff || pos + 2 > end) return;
    let count = Math.min(u16(pos), 500);
    for (let i = 0; i < count; i++) {
      let p = pos + 2 + i * 12;
      if (p + 12 > end) break;
      let tag = u16(p),
        type = u16(p + 2),
        n = u32(p + 4),
        size = (sizes[type] || 0) * n;
      if (!size || size > 100000) continue;
      let at = size <= 4 ? p + 8 : tiff + u32(p + 8);
      if (at < tiff || at + size > end) continue;
      let vals = [];
      for (let j = 0; j < Math.min(n, 100); j++) {
        let q = at + j * sizes[type];
        if (type === 2 || type === 1 || type === 7) vals.push(v.getUint8(q));
        else if (type === 3) vals.push(u16(q));
        else if (type === 4) vals.push(u32(q));
        else if (type === 9) vals.push(i32(q));
        else if (type === 5 || type === 10) {
          let x = type === 5 ? u32(q) : i32(q),
            y = type === 5 ? u32(q + 4) : i32(q + 4);
          vals.push(y ? x / y : 0);
        }
      }
      let value =
        type === 2
          ? String.fromCharCode(...vals).replace(/\0+$/, "")
          : vals.length === 1
            ? vals[0]
            : vals;
      if (kind === "gps") {
        gps[tag] = value;
        continue;
      }
      let labels = {
        271: "Make",
        272: "Model",
        274: "Orientation",
        305: "Software",
        306: "Date and time",
        33434: "Exposure time",
        33437: "F-number",
        34855: "ISO",
        36867: "Date taken",
        37386: "Focal length",
        40962: "Image width",
        40963: "Image height",
        42036: "Lens model",
      };
      if (labels[tag])
        data[labels[tag]] = Array.isArray(value) ? value.join(", ") : value;
      if ((tag === 34665 || tag === 34853) && typeof value === "number")
        parse(tiff + value, tag === 34853 ? "gps" : "exif", depth + 1);
    }
  }
  try {
    parse(tiff + u32(tiff + 4), "main");
    if (gps[2] && gps[4]) {
      let coord = (v, ref) => {
        let a = Array.isArray(v) ? v : [v];
        return (
          (a[0] + (a[1] || 0) / 60 + (a[2] || 0) / 3600) *
          (/[SW]/i.test(ref) ? -1 : 1)
        );
      };
      data["GPS latitude"] = coord(gps[2], gps[1]).toFixed(6);
      data["GPS longitude"] = coord(gps[4], gps[3]).toFixed(6);
    }
  } catch (e) {}
  return data;
}
function stripJpeg(buffer) {
  let a = new Uint8Array(buffer),
    parts = [a.slice(0, 2)],
    p = 2;
  while (p + 4 <= a.length && a[p] === 255) {
    let marker = a[p + 1];
    if (marker === 0xda || marker === 0xd9) {
      parts.push(a.slice(p));
      p = a.length;
      break;
    }
    if (
      marker === 0x00 ||
      marker === 0xff ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      parts.push(a.slice(p, p + 2));
      p += 2;
      continue;
    }
    let len = (a[p + 2] << 8) | a[p + 3];
    if (len < 2 || p + 2 + len > a.length) throw Error("Invalid JPEG data");
    if (marker !== 0xe1 && marker !== 0xed) parts.push(a.slice(p, p + 2 + len));
    p += 2 + len;
  }
  if (p < a.length) parts.push(a.slice(p));
  return new Blob(parts, { type: "image/jpeg" });
}
const exif = {
  id: "exif",
  name: "Image EXIF viewer & stripper",
  desc: "Inspect image metadata and remove it before sharing.",
  category: "Privacy",
  icon: "▧",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="exif-file">Choose a JPEG or PNG image</label><input id="exif-file" type="file" accept="image/jpeg,image/png"></div><div id="exif-warning" class="notice" hidden></div><div class="output-head"><strong>Metadata</strong>${copyButton("exif-output")}</div><div class="table-scroll"><table class="data-table"><tbody id="exif-output"><tr><td>Choose an image to inspect its metadata.</td></tr></tbody></table></div><div><button id="exif-strip" class="button primary" disabled>Remove metadata &amp; download</button></div><p class="hint">JPEG metadata is removed without re-encoding. PNG images are re-encoded locally.</p><div id="exif-error" class="error" role="status"></div></div>`;
    let file, bytes;
    $(root, "#exif-file").onchange = async (e) => {
      file = e.target.files[0];
      bytes = null;
      $(root, "#exif-strip").disabled = true;
      $(root, "#exif-warning").hidden = true;
      if (!file) {
        $(root, "#exif-output").innerHTML =
          "<tr><td>Choose an image to inspect its metadata.</td></tr>";
        return;
      }
      try {
        bytes = await file.arrayBuffer();
        let data = readExif(bytes),
          keys = Object.keys(data);
        $(root, "#exif-output").innerHTML = keys.length
          ? keys
              .map(
                (k) =>
                  `<tr><th scope="row">${esc(k)}</th><td>${esc(data[k])}</td></tr>`,
              )
              .join("")
          : "<tr><td>No readable EXIF metadata found.</td></tr>";
        if (data["GPS latitude"]) {
          $(root, "#exif-warning").hidden = false;
          $(root, "#exif-warning").textContent =
            `Location metadata found: ${data["GPS latitude"]}, ${data["GPS longitude"]}. This can reveal where the photo was taken.`;
        }
        $(root, "#exif-strip").disabled = false;
        $(root, "#exif-error").textContent = "";
      } catch (err) {
        $(root, "#exif-error").textContent = "Could not read this image.";
      }
    };
    $(root, "#exif-strip").onclick = async () => {
      if (!file || !bytes) return;
      try {
        let arr = new Uint8Array(bytes),
          blob,
          extension;
        if (arr[0] === 255 && arr[1] === 216) {
          blob = stripJpeg(bytes);
          extension = "jpg";
        } else {
          let bitmap = await createImageBitmap(file);
          let c = document.createElement("canvas");
          c.width = bitmap.width;
          c.height = bitmap.height;
          c.getContext("2d").drawImage(bitmap, 0, 0);
          bitmap.close();
          blob = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
          extension = "png";
        }
        download(
          blob,
          `${file.name.replace(/\.[^.]+$/, "")}-clean.${extension}`,
        );
      } catch (err) {
        $(root, "#exif-error").textContent =
          "Could not remove metadata from this image.";
      }
    };
  },
};
export const privacyTools = [password, hash, fingerprint, notes, exif];
