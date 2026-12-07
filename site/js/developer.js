import {
  $,
  esc,
  copyButton,
  download,
  loadScript,
  clamp,
  io,
  pane,
  clearButton,
  wrapButton,
} from "./common.js";
const json = {
  id: "json",
  name: "JSON formatter & validator",
  desc: "Format, validate, minify, and sort JSON.",
  category: "Developer",
  icon: "{}",
  render(root) {
    root.innerHTML = io(
      pane("in", {
        title: "Input",
        tools: `<button type="button" class="button small quiet" id="json-sample">Try a sample</button>${clearButton("json-input")}`,
        body: `<label class="sr-only" for="json-input">JSON input</label><textarea id="json-input" class="mono code" spellcheck="false" autocapitalize="off" placeholder='{"hello":"world"}'></textarea>`,
        foot: `<button id="json-format" class="button primary" data-primary>Format JSON</button><button id="json-minify" class="button">Minify</button><label class="toggle"><input id="json-sort" type="checkbox"><span>Sort keys</span></label>`,
      }),
      pane("out", {
        title: "Result",
        tools: `${wrapButton("json-output")}${copyButton("json-output")}<button type="button" class="button small" id="json-download">Download</button>`,
        body: `<label class="sr-only" for="json-output">Result</label><textarea id="json-output" class="mono code" readonly wrap="off" placeholder="Formatted JSON appears here."></textarea>`,
        foot: `<p id="json-error" class="status" role="status"></p>`,
      }),
    );
    const status = $(root, "#json-error");
    const say = (text, state) => {
      status.textContent = text;
      if (state) status.dataset.state = state;
      else delete status.dataset.state;
    };
    function sorted(v) {
      if (Array.isArray(v)) return v.map(sorted);
      if (v && typeof v === "object")
        return Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, sorted(v[k])]),
        );
      return v;
    }
    function run(pretty) {
      let input = $(root, "#json-input").value;
      if (!input.trim()) {
        $(root, "#json-output").value = "";
        say("");
        return;
      }
      try {
        let value = JSON.parse(input);
        if ($(root, "#json-sort").checked) value = sorted(value);
        $(root, "#json-output").value = JSON.stringify(
          value,
          null,
          pretty ? 2 : 0,
        );
        say("Valid JSON", "ok");
      } catch (e) {
        $(root, "#json-output").value = "";
        say(e.message, "error");
      }
    }
    $(root, "#json-format").onclick = () => run(true);
    $(root, "#json-minify").onclick = () => run(false);
    $(root, "#json-sample").onclick = () => {
      $(root, "#json-input").value =
        '{"name":"oply","tools":51,"runsLocally":true,"categories":["text","developer","privacy"]}';
      run(true);
    };
    $(root, "#json-download").onclick = () => {
      const value = $(root, "#json-output").value;
      if (value) download(value, "formatted.json", "application/json");
      else say("Nothing to download yet. Format some JSON first.");
    };
  },
};
function to64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function from64(text) {
  let s = text.trim().replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (s.length % 4 === 1) throw Error("Invalid Base64 length.");
  s += "=".repeat((4 - (s.length % 4)) % 4);
  let binary = atob(s);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
const base64 = {
  id: "base64",
  name: "Base64 encoder / decoder",
  desc: "Encode or decode text and files, safely in UTF-8.",
  category: "Developer",
  icon: "64",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="grid-two"><div class="field"><label for="b64-input">Input</label><textarea id="b64-input" class="mono" placeholder="Enter text or Base64"></textarea></div><div class="field"><div class="output-head"><label for="b64-output">Output</label>${copyButton("b64-output")}</div><textarea id="b64-output" class="mono" readonly></textarea></div></div><div class="row"><button id="b64-encode" class="button primary">Encode →</button><button id="b64-decode" class="button">Decode →</button><label class="check"><input id="b64-url" type="checkbox"> URL-safe</label></div><div class="field"><label for="b64-file">Or encode a file</label><input id="b64-file" type="file"></div><div id="b64-error" class="error" role="status"></div></div>`;
    function encode(bytes) {
      let s = to64(bytes);
      return $(root, "#b64-url").checked
        ? s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
        : s;
    }
    $(root, "#b64-encode").onclick = () => {
      try {
        $(root, "#b64-output").value = encode(
          new TextEncoder().encode($(root, "#b64-input").value),
        );
        $(root, "#b64-error").textContent = "";
      } catch (e) {
        $(root, "#b64-error").textContent = "Could not encode this input.";
      }
    };
    $(root, "#b64-decode").onclick = () => {
      try {
        $(root, "#b64-output").value = new TextDecoder("utf-8", {
          fatal: true,
        }).decode(from64($(root, "#b64-input").value));
        $(root, "#b64-error").textContent = "";
      } catch (e) {
        $(root, "#b64-error").textContent =
          "Enter valid Base64 containing UTF-8 text.";
      }
    };
    $(root, "#b64-file").onchange = async (e) => {
      let f = e.target.files[0];
      if (f)
        try {
          $(root, "#b64-output").value = encode(
            new Uint8Array(await f.arrayBuffer()),
          );
          $(root, "#b64-error").textContent = "";
        } catch (err) {
          $(root, "#b64-error").textContent = "Could not read this file.";
        }
    };
  },
};
const jwt = {
  id: "jwt",
  name: "JWT decoder",
  desc: "Inspect a token’s header and payload locally.",
  category: "Developer",
  icon: "◈",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="notice warning">Decode only: signatures are not verified. Do not trust a token based on this display.</div><div class="field"><label for="jwt-input">Token</label><textarea id="jwt-input" class="mono" placeholder="Paste a JWT"></textarea></div><div id="jwt-error" class="error" role="status"></div><div class="grid-two"><div class="field"><div class="output-head"><label for="jwt-header">Header</label>${copyButton("jwt-header")}</div><textarea id="jwt-header" class="mono" readonly></textarea></div><div class="field"><div class="output-head"><label for="jwt-payload">Payload</label>${copyButton("jwt-payload")}</div><textarea id="jwt-payload" class="mono" readonly></textarea></div></div><div id="jwt-dates" class="notice">Token dates will appear here.</div></div>`;
    $(root, "#jwt-input").oninput = (e) => {
      let text = e.target.value.trim();
      $(root, "#jwt-header").value = "";
      $(root, "#jwt-payload").value = "";
      $(root, "#jwt-error").textContent = "";
      $(root, "#jwt-dates").textContent = "Token dates will appear here.";
      if (!text) return;
      try {
        let parts = text.split(".");
        if (parts.length !== 3) throw Error("A JWT must have three sections.");
        let parse = (s) =>
            JSON.parse(
              new TextDecoder("utf-8", { fatal: true }).decode(from64(s)),
            ),
          head = parse(parts[0]),
          payload = parse(parts[1]);
        $(root, "#jwt-header").value = JSON.stringify(head, null, 2);
        $(root, "#jwt-payload").value = JSON.stringify(payload, null, 2);
        let dates = [];
        for (let [key, name] of [
          ["iat", "Issued"],
          ["exp", "Expires"],
        ])
          if (typeof payload[key] === "number") {
            let d = new Date(payload[key] * 1000);
            if (!isNaN(d))
              dates.push(
                `${name}: ${d.toLocaleString()}${key === "exp" ? (payload[key] * 1000 < Date.now() ? " (expired)" : " (not expired)") : ""}`,
              );
          }
        $(root, "#jwt-dates").textContent =
          dates.join(" · ") || "No issued or expiry date in this payload.";
      } catch (err) {
        $(root, "#jwt-error").textContent =
          "Could not decode this token. Check its three Base64URL sections.";
      }
    };
  },
};
const regex = {
  id: "regex",
  name: "Regex tester",
  desc: "Test expressions, inspect matches, and try replacements.",
  category: "Developer",
  icon: ".*",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="row"><div class="field grow"><label for="regex-pattern">Pattern</label><input id="regex-pattern" class="mono" placeholder="e.g. \\bword\\b"></div><div class="field" style="width:120px"><label for="regex-flags">Flags</label><input id="regex-flags" class="mono" value="g"></div></div><div class="field"><label for="regex-text">Test text</label><textarea id="regex-text" placeholder="Text to search"></textarea></div><div class="field"><label for="regex-replace">Replace with</label><input id="regex-replace" placeholder="Replacement text (optional)"></div><div id="regex-error" class="error" role="status"></div><div><h2 class="sub">Highlighted matches</h2><div id="regex-highlight" class="result-box" style="white-space:pre-wrap"></div></div><div><div class="output-head"><h2 class="sub">Matches &amp; groups</h2>${copyButton("regex-matches")}</div><div id="regex-matches" class="result-box">Enter a pattern and text.</div></div><div class="field"><div class="output-head"><label for="regex-output">Replacement result</label>${copyButton("regex-output")}</div><textarea id="regex-output" readonly></textarea></div></div>`;
    const workerSource = `
      self.onmessage = ({ data }) => {
        try {
          const re = new RegExp(data.pattern, data.flags);
          const items = [];
          let match;
          while ((match = re.exec(data.text)) !== null && items.length < 1000) {
            items.push({ values: Array.from(match), index: match.index });
            if (!re.global && !re.sticky) break;
            if (match[0] === "") re.lastIndex++;
          }
          const replacement = data.text.replace(new RegExp(data.pattern, data.flags), data.replacement);
          self.postMessage({ items, replacement });
        } catch (error) {
          self.postMessage({ error: error.message });
        }
      };
    `;
    const url = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
    let worker = null, timer = 0;
    function cancel() {
      clearTimeout(timer);
      if (worker) worker.terminate();
      worker = null;
    }
    function run() {
      cancel();
      const pattern = $(root, "#regex-pattern").value,
        flags = $(root, "#regex-flags").value,
        text = $(root, "#regex-text").value;
      function fail(message) {
        cancel();
        $(root, "#regex-error").textContent = message;
        $(root, "#regex-highlight").textContent = text;
        $(root, "#regex-matches").textContent = message;
        $(root, "#regex-output").value = message;
      }
      $(root, "#regex-error").textContent = "";
      if (!pattern) {
        $(root, "#regex-highlight").textContent = text;
        $(root, "#regex-matches").textContent = "Enter a pattern and text.";
        $(root, "#regex-output").value = text;
        return;
      }
      worker = new Worker(url);
      worker.onmessage = ({ data }) => {
        cancel();
        if (data.error) {
          $(root, "#regex-error").textContent = data.error;
          $(root, "#regex-highlight").textContent = text;
          $(root, "#regex-matches").textContent = "No matches.";
          $(root, "#regex-output").value = "";
          return;
        }
        let html = "", last = 0;
        data.items.forEach(({ values, index }) => {
          html += esc(text.slice(last, index)) + "<mark>" + esc(values[0] || "∅") + "</mark>";
          last = index + values[0].length;
        });
        $(root, "#regex-highlight").innerHTML = html + esc(text.slice(last));
        $(root, "#regex-matches").innerHTML = data.items.length
          ? data.items.map(({ values, index }, i) => `<div>${i + 1}. <strong>${esc(values[0] || "(empty)")}</strong> at ${index}${values.length > 1 ? ` · groups: ${esc(values.slice(1).map((x) => x ?? "undefined").join(", "))}` : ""}</div>`).join("")
          : "No matches.";
        $(root, "#regex-output").value = data.replacement;
      };
      worker.onerror = (event) => {
        event.preventDefault();
        fail("The pattern could not be processed.");
      };
      timer = setTimeout(() => {
        fail("Pattern took too long (possible catastrophic backtracking)");
      }, 1000);
      worker.postMessage({ pattern, flags, text, replacement: $(root, "#regex-replace").value });
    }
    const controller = new AbortController();
    ["#regex-pattern", "#regex-flags", "#regex-text", "#regex-replace"].forEach(
      (s) => $(root, s).addEventListener("input", run, { signal: controller.signal }),
    );
    return () => {
      controller.abort();
      cancel();
      URL.revokeObjectURL(url);
    };
  },
};
function uuid7() {
  let b = crypto.getRandomValues(new Uint8Array(16)),
    time = BigInt(Date.now());
  for (let i = 5; i >= 0; i--) {
    b[i] = Number(time & 255n);
    time >>= 8n;
  }
  b[6] = (b[6] & 15) | 0x70;
  b[8] = (b[8] & 63) | 0x80;
  let h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const uuid = {
  id: "uuid",
  name: "UUID generator",
  desc: "Generate one or many random v4 or time-ordered v7 IDs.",
  category: "Developer",
  icon: "✳",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="row"><div class="field"><label for="uuid-count">How many?</label><input id="uuid-count" type="number" min="1" max="1000" value="1"></div><div class="field"><label for="uuid-version">Version</label><select id="uuid-version"><option value="4">Version 4</option><option value="7">Version 7</option></select></div><label class="check"><input id="uuid-upper" type="checkbox"> Uppercase</label><label class="check"><input id="uuid-nodash" type="checkbox"> No dashes</label><button id="uuid-generate" class="button primary">Generate</button></div><div class="field"><div class="output-head"><label for="uuid-output">Generated IDs</label>${copyButton("uuid-output")}</div><textarea id="uuid-output" class="mono" readonly></textarea></div></div>`;
    function run() {
      let n = clamp(
        Math.floor(Number($(root, "#uuid-count").value) || 1),
        1,
        1000,
      );
      $(root, "#uuid-count").value = n;
      $(root, "#uuid-output").value = Array.from({ length: n }, () => {
        let s =
          $(root, "#uuid-version").value === "7"
            ? uuid7()
            : crypto.randomUUID();
        if ($(root, "#uuid-nodash").checked) s = s.replace(/-/g, "");
        return $(root, "#uuid-upper").checked ? s.toUpperCase() : s;
      }).join("\n");
    }
    $(root, "#uuid-generate").onclick = run;
    run();
  },
};
const urlcodec = {
  id: "urlcodec",
  name: "URL encoder & parser",
  desc: "Encode or decode text and inspect query parameters.",
  category: "Developer",
  icon: "↗",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="urlcodec-input">Text or URL</label><textarea id="urlcodec-input" class="mono" placeholder="Enter text, a URL, or a query string"></textarea></div><div class="button-group"><button id="urlcodec-encode" class="button primary">Encode</button><button id="urlcodec-decode" class="button">Decode</button><button id="urlcodec-parse" class="button">Parse query</button></div><div class="field"><div class="output-head"><label for="urlcodec-output">Result</label>${copyButton("urlcodec-output")}</div><textarea id="urlcodec-output" class="mono" readonly></textarea></div><div id="urlcodec-error" class="error" role="status"></div></div>`;
    function act(kind) {
      let s = $(root, "#urlcodec-input").value;
      try {
        let result;
        if (kind === "encode") result = encodeURIComponent(s);
        else if (kind === "decode")
          result = decodeURIComponent(s.replace(/\+/g, " "));
        else {
          let query = s.includes("?")
            ? s.split("?").slice(1).join("?").split("#")[0]
            : s.replace(/^\?/, "");
          result = [...new URLSearchParams(query)]
            .map(([k, v]) => `${k}: ${v}`)
            .join("\n");
        }
        $(root, "#urlcodec-output").value = result;
        $(root, "#urlcodec-error").textContent = "";
      } catch (e) {
        $(root, "#urlcodec-error").textContent =
          "Could not decode this input. Check percent escapes.";
      }
    }
    ["encode", "decode", "parse"].forEach(
      (k) => ($(root, "#urlcodec-" + k).onclick = () => act(k)),
    );
  },
};
const timestamp = {
  id: "timestamp",
  name: "Unix timestamp converter",
  desc: "Convert seconds, milliseconds, and readable dates.",
  category: "Developer",
  icon: "◷",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="notice">Current Unix time: <strong id="ts-now"></strong> <button id="ts-use-now" class="button small">Use now</button></div><div class="field"><label for="ts-input">Timestamp or date</label><input id="ts-input" placeholder="Seconds, milliseconds, or an ISO date"></div><div id="ts-output" class="result-box" aria-live="polite">Enter a timestamp or date.</div><div><button id="ts-copy" class="button small">Copy result</button></div></div>`;
    let clock = () =>
      ($(root, "#ts-now").textContent = Math.floor(Date.now() / 1000));
    clock();
    let timer = setInterval(clock, 1000);
    function run() {
      let text = $(root, "#ts-input").value.trim(),
        out = $(root, "#ts-output");
      if (!text) {
        out.textContent = "Enter a timestamp or date.";
        return;
      }
      let date;
      if (/^-?\d+(?:\.\d+)?$/.test(text)) {
        let n = Number(text);
        date = new Date(Math.abs(n) < 1e11 ? n * 1000 : n);
      } else date = new Date(text);
      if (isNaN(date)) {
        out.textContent = "Enter a valid timestamp or date.";
        return;
      }
      out.innerHTML = `<div><strong>Unix seconds:</strong> ${Math.floor(date.getTime() / 1000)}</div><div><strong>Unix milliseconds:</strong> ${date.getTime()}</div><div><strong>ISO:</strong> ${esc(date.toISOString())}</div><div><strong>UTC:</strong> ${esc(date.toUTCString())}</div><div><strong>Local:</strong> ${esc(date.toLocaleString())}</div>`;
    }
    $(root, "#ts-input").oninput = run;
    $(root, "#ts-use-now").onclick = () => {
      $(root, "#ts-input").value = Math.floor(Date.now() / 1000);
      run();
    };
    $(root, "#ts-copy").dataset.copy = "ts-output";
    return () => clearInterval(timer);
  },
};
const qr = {
  id: "qr",
  name: "QR code generator",
  desc: "Make a QR code for text or a link, with custom colors.",
  category: "Developer",
  icon: "▦",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="qr-input">Text or URL</label><textarea id="qr-input" placeholder="Enter text to turn into a QR code"></textarea></div><div class="row"><div class="field"><label for="qr-level">Error correction</label><select id="qr-level"><option value="L">Low</option><option value="M" selected>Medium</option><option value="Q">Quartile</option><option value="H">High</option></select></div><div class="field"><label for="qr-size">Size (px)</label><input type="number" id="qr-size" min="128" max="2048" value="320"></div><div class="field"><label for="qr-dark">Foreground</label><input type="color" id="qr-dark" value="#182923"></div><div class="field"><label for="qr-light">Background</label><input type="color" id="qr-light" value="#ffffff"></div></div><div><button id="qr-run" class="button primary">Generate QR code</button></div><div class="canvas-wrap" style="width:max-content;max-width:100%;padding:10px"><canvas id="qr-canvas" width="320" height="320" aria-label="Generated QR code"></canvas></div><div class="button-group"><button id="qr-png" class="button" disabled>Download PNG</button><button id="qr-svg" class="button" disabled>Download SVG</button></div><div id="qr-error" class="error" role="status"></div></div>`;
    let svg = "";
    async function run() {
      let text = $(root, "#qr-input").value;
      if (!text) {
        $(root, "#qr-error").textContent = "Enter text to create a QR code.";
        return;
      }
      try {
        let q = await loadScript("vendor/qrcode.js", "qrcode");
        q.stringToBytes = q.stringToBytesFuncs["UTF-8"];
        let code = q(0, $(root, "#qr-level").value);
        code.addData(text);
        code.make();
        let n = code.getModuleCount(),
          size = clamp(Number($(root, "#qr-size").value) || 320, 128, 2048),
          canvas = $(root, "#qr-canvas");
        canvas.width = canvas.height = size;
        let ctx = canvas.getContext("2d"),
          dark = $(root, "#qr-dark").value,
          light = $(root, "#qr-light").value,
          cell = size / (n + 8);
        ctx.fillStyle = light;
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = dark;
        let rects = [];
        for (let y = 0; y < n; y++)
          for (let x = 0; x < n; x++)
            if (code.isDark(y, x)) {
              let left = Math.round((x + 4) * cell),
                top = Math.round((y + 4) * cell),
                right = Math.round((x + 5) * cell),
                bottom = Math.round((y + 5) * cell);
              ctx.fillRect(left, top, right - left, bottom - top);
              rects.push(
                `<rect x="${x + 4}" y="${y + 4}" width="1" height="1"/>`,
              );
            }
        svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${light}"/><g fill="${dark}">${rects.join("")}</g></svg>`;
        $(root, "#qr-error").textContent = "";
        $(root, "#qr-png").disabled = $(root, "#qr-svg").disabled = false;
      } catch (e) {
        $(root, "#qr-error").textContent =
          "Could not create a QR code. Try shorter text.";
      }
    }
    let timer;
    $(root, "#qr-run").onclick = () => {
      clearTimeout(timer);
      run();
    };
    ["#qr-input", "#qr-level", "#qr-size", "#qr-dark", "#qr-light"].forEach(
      (sel) =>
        $(root, sel).addEventListener("input", () => {
          clearTimeout(timer);
          if (!$(root, "#qr-input").value) {
            let c = $(root, "#qr-canvas");
            c.getContext("2d").clearRect(0, 0, c.width, c.height);
            $(root, "#qr-png").disabled = $(root, "#qr-svg").disabled = true;
            $(root, "#qr-error").textContent = "";
            return;
          }
          timer = setTimeout(run, 200);
        }),
    );
    $(root, "#qr-png").onclick = () =>
      $(root, "#qr-canvas").toBlob(
        (b) => download(b, "oply-qr.png"),
        "image/png",
      );
    $(root, "#qr-svg").onclick = () =>
      download(svg, "oply-qr.svg", "image/svg+xml");
    return () => clearTimeout(timer);
  },
};
const entities = {
  id: "entities",
  name: "HTML entity encoder / decoder",
  desc: "Encode or decode HTML entities, fully in your browser.",
  category: "Developer",
  icon: "&;",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="entities-input">Text or entities</label><textarea id="entities-input" class="mono" placeholder='Enter text such as <b>Hello</b> or &lt;b&gt;Hi&lt;/b&gt;'></textarea></div><div class="button-group"><button id="entities-encode" class="button primary">Encode</button><button id="entities-decode" class="button">Decode</button></div><div class="field"><div class="output-head"><label for="entities-output">Result</label>${copyButton("entities-output")}</div><textarea id="entities-output" class="mono" readonly></textarea></div><div id="entities-error" class="error" role="status"></div></div>`;
    const ENCODE = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    function decode(s) {
      // The browser's own HTML parser, in a detached textarea: textarea is an
      // RCDATA element, so character references decode (&nbsp;, &copy;, &#65;,
      // &#x41; ...) but no tags, images or scripts are ever created, the node
      // is never inserted into the document, and the result is only ever
      // written to a readonly textarea's .value. No network, no XSS sink.
      const ta = document.createElement("textarea");
      ta.innerHTML = s;
      return ta.value;
    }
    function act(kind) {
      const s = $(root, "#entities-input").value;
      $(root, "#entities-error").textContent = "";
      $(root, "#entities-output").value =
        kind === "encode" ? s.replace(/[&<>"']/g, (c) => ENCODE[c]) : decode(s);
    }
    ["encode", "decode"].forEach(
      (k) => ($(root, "#entities-" + k).onclick = () => act(k)),
    );
  },
};
export const developerTools = [
  json,
  base64,
  jwt,
  regex,
  uuid,
  urlcodec,
  timestamp,
  qr,
  entities,
];
