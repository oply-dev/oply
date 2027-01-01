import { $, esc, copyButton, download, get, save } from "./common.js";
export function diffSeq(a, b) {
  if (a.length * b.length > 1000000)
    return [
      ...a.map((x) => ({ type: "remove", value: x })),
      ...b.map((x) => ({ type: "add", value: x })),
    ];
  let dp = Array.from(
    { length: a.length + 1 },
    () => new Uint32Array(b.length + 1),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] =
        a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0,
    j = 0,
    out = [];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ type: "same", value: a[i++] });
      j++;
    } else if (j < b.length && (i === a.length || dp[i][j + 1] > dp[i + 1][j]))
      out.push({ type: "add", value: b[j++] });
    else out.push({ type: "remove", value: a[i++] });
  }
  return out;
}
function wordDiff(a, b) {
  let x = a.match(/\s+|[^\s]+/g) || [],
    y = b.match(/\s+|[^\s]+/g) || [],
    ops = diffSeq(x, y);
  return [
    ops
      .filter((o) => o.type !== "add")
      .map((o) =>
        o.type === "remove" ? `<mark>${esc(o.value)}</mark>` : esc(o.value),
      )
      .join(""),
    ops
      .filter((o) => o.type !== "remove")
      .map((o) =>
        o.type === "add" ? `<mark>${esc(o.value)}</mark>` : esc(o.value),
      )
      .join(""),
  ];
}
const diff = {
  id: "diff",
  name: "Text diff",
  desc: "Compare two pieces of text, line by line.",
  category: "Text",
  icon: "±",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="grid-two"><div class="field"><label for="diff-a">Original text</label><textarea id="diff-a" class="mono" placeholder="Paste the original text"></textarea></div><div class="field"><label for="diff-b">Changed text</label><textarea id="diff-b" class="mono" placeholder="Paste the changed text"></textarea></div></div><div class="output-head"><h2 class="sub">Comparison</h2><div class="button-group"><span id="diff-counts" class="hint"></span>${copyButton("diff-output")}</div></div><div id="diff-output" class="result-box" aria-live="polite">Add text to compare.</div></div>`;
    function run() {
      let a = $(root, "#diff-a").value,
        b = $(root, "#diff-b").value;
      if (!a && !b) {
        $(root, "#diff-output").textContent = "Add text to compare.";
        $(root, "#diff-counts").textContent = "";
        return;
      }
      let ops = diffSeq(a ? a.split("\n") : [], b ? b.split("\n") : []),
        added = ops.filter((o) => o.type === "add").length,
        removed = ops.filter((o) => o.type === "remove").length;
      $(root, "#diff-counts").textContent =
        `+${added} added · −${removed} removed`;
      let html = "";
      for (let i = 0; i < ops.length;) {
        let op = ops[i];
        if (op.type === "same") {
          html += `<div class="diff-line">  ${esc(op.value) || " "}</div>`;
          i++;
          continue;
        }
        let dels = [],
          adds = [];
        while (i < ops.length && ops[i].type !== "same") {
          (ops[i].type === "remove" ? dels : adds).push(ops[i].value);
          i++;
        }
        for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
          let pair =
            k < dels.length && k < adds.length
              ? wordDiff(dels[k], adds[k])
              : null;
          if (k < dels.length)
            html += `<div class="diff-line diff-remove">− ${pair ? pair[0] : esc(dels[k])}</div>`;
          if (k < adds.length)
            html += `<div class="diff-line diff-add">+ ${pair ? pair[1] : esc(adds[k])}</div>`;
        }
      }
      $(root, "#diff-output").innerHTML = html;
    }
    $(root, "#diff-a").oninput = $(root, "#diff-b").oninput = run;
  },
};
function markdown(text) {
  let lines = text.replace(/\r\n?/g, "\n").split("\n"),
    out = [],
    inCode = false,
    code = [],
    listStack = [],
    quote = false;
  const closeLists = () => {
    while (listStack.length) {
      let list = listStack.pop();
      if (list.hasItem) out.push("</li>");
      out.push(`</${list.type}>`);
    }
  };
  const closeQuote = () => {
    if (quote) {
      out.push("</blockquote>");
      quote = false;
    }
  };
  function inline(raw) {
    let s = esc(raw),
      codes = [];
    s = s.replace(/`([^`]+)`/g, (_, v) => {
      codes.push(`<code>${v}</code>`);
      return `\u0001${codes.length - 1}\u0002`;
    });
    s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
    s = s.replace(/\[([^\]]+)\]\(([^\s)]+)\)/g, (all, label, href) => {
      let decoded = href
        .replace(/&amp;/g, "&")
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">");
      try {
        let normalized = decodeURIComponent(decoded).replace(
          /[\u0000-\u0020]/g,
          "",
        );
        if (!/^(https?:\/\/|\/[^/]|#|\.\.?\/)/i.test(normalized)) return label;
      } catch (e) {
        return label;
      }
      codes.push(`<a href="${esc(decoded)}" rel="noreferrer">${label}</a>`);
      return `\u0001${codes.length - 1}\u0002`;
    });
    s = s
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_]+)__/g, "<strong>$1</strong>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/_([^_]+)_/g, "<em>$1</em>");
    return s.replace(/\u0001(\d+)\u0002/g, (_, i) => codes[Number(i)]);
  }
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (/^\s*```/.test(line)) {
      closeLists();
      closeQuote();
      if (inCode) {
        out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
        code = [];
        inCode = false;
      } else inCode = true;
      continue;
    }
    if (inCode) {
      code.push(line);
      continue;
    }
    if (!line.trim()) {
      closeLists();
      closeQuote();
      continue;
    }
    let head = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (head) {
      closeLists();
      closeQuote();
      let n = head[1].length;
      out.push(`<h${n}>${inline(head[2])}</h${n}>`);
      continue;
    }
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      closeLists();
      closeQuote();
      out.push("<hr>");
      continue;
    }
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])
    ) {
      closeLists();
      closeQuote();
      let cells = (s) =>
        s
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((x) => x.trim());
      let heads = cells(line);
      out.push(
        '<div class="table-scroll"><table><thead><tr>' +
          heads.map((c) => `<th>${inline(c)}</th>`).join("") +
          "</tr></thead><tbody>",
      );
      i++;
      while (
        i + 1 < lines.length &&
        lines[i + 1].includes("|") &&
        lines[i + 1].trim()
      ) {
        i++;
        out.push(
          "<tr>" +
            cells(lines[i])
              .map((c) => `<td>${inline(c)}</td>`)
              .join("") +
            "</tr>",
        );
      }
      out.push("</tbody></table></div>");
      continue;
    }
    let block = line.match(/^\s*>\s?(.*)$/);
    if (block) {
      closeLists();
      if (!quote) {
        out.push("<blockquote>");
        quote = true;
      }
      out.push(`<p>${inline(block[1])}</p>`);
      continue;
    } else closeQuote();
    let li = line.match(/^(\s*)([-+*]|\d+\.)\s+(.+)$/);
    if (li) {
      let indent = li[1].replace(/\t/g, "    ").length,
        type = /\d/.test(li[2]) ? "ol" : "ul";
      while (
        listStack.length &&
        listStack[listStack.length - 1].indent > indent
      ) {
        let list = listStack.pop();
        if (list.hasItem) out.push("</li>");
        out.push(`</${list.type}>`);
      }
      let top = listStack[listStack.length - 1];
      if (!top || indent > top.indent) {
        top = { indent, type, hasItem: false };
        listStack.push(top);
        out.push(`<${type}>`);
      } else if (top.type !== type) {
        if (top.hasItem) out.push("</li>");
        out.push(`</${top.type}>`);
        listStack.pop();
        top = { indent, type, hasItem: false };
        listStack.push(top);
        out.push(`<${type}>`);
      } else if (top.hasItem) out.push("</li>");
      out.push(`<li>${inline(li[3])}`);
      top.hasItem = true;
      continue;
    }
    closeLists();
    out.push(`<p>${inline(line)}</p>`);
  }
  if (inCode) out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
  closeLists();
  closeQuote();
  return out.join("\n");
}
const markdownTool = {
  id: "markdown",
  name: "Markdown editor",
  desc: "Write Markdown and see a safe, live preview.",
  category: "Text",
  icon: "M↓",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="grid-two"><div class="field"><label for="md-input">Markdown</label><textarea id="md-input" class="mono" style="min-height:360px" placeholder="# Start writing"></textarea><span class="hint">Saved automatically on this device.</span></div><div class="field"><span class="field-label">Live preview</span><div id="md-preview" class="result-box markdown-preview"></div></div></div><div class="button-group"><button id="md-export" class="button primary">Export .md</button><button id="md-html" class="button">Export .html</button></div></div>`;
    let input = $(root, "#md-input"),
      preview = $(root, "#md-preview");
    input.value = get("oply-markdown", "");
    function run() {
      preview.innerHTML = markdown(input.value);
      save("oply-markdown", input.value);
    }
    input.oninput = run;
    preview.onclick = (e) => {
      if (e.target.closest("a")) e.preventDefault();
    };
    $(root, "#md-export").onclick = () =>
      download(input.value, "oply-note.md", "text/markdown");
    $(root, "#md-html").onclick = () =>
      download(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Markdown export</title></head><body>${markdown(input.value)}</body></html>`,
        "oply-note.html",
        "text/html",
      );
    run();
  },
};
const wordcount = {
  id: "wordcount",
  name: "Word & character counter",
  desc: "Count words, characters, sentences, and reading time.",
  category: "Text",
  icon: "Aa",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="wc-input">Your text</label><textarea id="wc-input" placeholder="Type or paste text here"></textarea></div><div class="output-head"><strong>Counts</strong>${copyButton("wc-summary")}</div><div class="metric-grid" id="wc-summary"><div class="metric"><span>Words</span><strong id="wc-words">0</strong></div><div class="metric"><span>Characters</span><strong id="wc-chars">0</strong></div><div class="metric"><span>Sentences</span><strong id="wc-sentences">0</strong></div><div class="metric"><span>Paragraphs</span><strong id="wc-paragraphs">0</strong></div><div class="metric"><span>Reading time</span><strong id="wc-reading">0 min</strong></div></div></div>`;
    $(root, "#wc-input").oninput = (e) => {
      let s = e.target.value,
        words = (s.trim().match(/\S+/g) || []).length;
      $(root, "#wc-words").textContent = words;
      $(root, "#wc-chars").textContent = s.length;
      $(root, "#wc-sentences").textContent = s.trim()
        ? (s.match(/[^.!?]+(?:[.!?]+|$)/g) || []).filter((x) => x.trim()).length
        : 0;
      $(root, "#wc-paragraphs").textContent = s.trim()
        ? s.trim().split(/\n\s*\n/).length
        : 0;
      $(root, "#wc-reading").textContent =
        `${words ? Math.max(1, Math.ceil(words / 200)) : 0} min`;
    };
  },
};
const caseTool = {
  id: "case",
  name: "Case converter",
  desc: "Change text between common writing and code styles.",
  category: "Text",
  icon: "aA",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="grid-two"><div class="field"><label for="case-input">Input</label><textarea id="case-input" placeholder="Text to convert"></textarea></div><div class="field"><div class="output-head"><label for="case-output">Output</label>${copyButton("case-output")}</div><textarea id="case-output" readonly></textarea></div></div><div class="button-group">${[
      ["upper", "UPPER"],
      ["lower", "lower"],
      ["title", "Title"],
      ["sentence", "Sentence"],
      ["camel", "camelCase"],
      ["pascal", "PascalCase"],
      ["snake", "snake_case"],
      ["kebab", "kebab-case"],
      ["constant", "CONSTANT_CASE"],
    ]
      .map(([k, v]) => `<button class="button" data-case="${k}">${v}</button>`)
      .join("")}</div></div>`;
    root.addEventListener("click", (e) => {
      let b = e.target.closest("[data-case]");
      if (!b) return;
      let s = $(root, "#case-input").value,
        words =
          s.replace(/([a-z\d])([A-Z])/g, "$1 $2").match(/[\p{L}\p{N}]+/gu) ||
          [],
        lower = words.map((x) => x.toLowerCase()),
        cap = (x) => x.charAt(0).toUpperCase() + x.slice(1),
        out = "";
      switch (b.dataset.case) {
        case "upper":
          out = s.toUpperCase();
          break;
        case "lower":
          out = s.toLowerCase();
          break;
        case "title":
          out = s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
          break;
        case "sentence":
          out = s
            .toLowerCase()
            .replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, (c) => c.toUpperCase());
          break;
        case "camel":
          out = lower.map((x, i) => (i ? cap(x) : x)).join("");
          break;
        case "pascal":
          out = lower.map(cap).join("");
          break;
        case "snake":
          out = lower.join("_");
          break;
        case "kebab":
          out = lower.join("-");
          break;
        case "constant":
          out = lower.join("_").toUpperCase();
      }
      $(root, "#case-output").value = out;
    });
  },
};
const loremParagraphs = [
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
  "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
  "Curabitur pretium tincidunt lacus. Nulla gravida orci a odio. Nullam varius, turpis et commodo pharetra, est eros bibendum elit, nec luctus magna felis sollicitudin mauris.",
  "Integer in mauris eu nibh euismod gravida. Duis ac tellus et risus vulputate vehicula. Donec lobortis risus a elit. Etiam tempor, massa sed sagittis tincidunt, ipsum sem facilisis ipsum.",
  "Praesent dapibus, neque id cursus faucibus, tortor neque egestas augue, eu vulputate magna eros eu erat. Aliquam erat volutpat. Nam dui mi, tincidunt quis, accumsan porttitor, facilisis luctus, metus.",
];
const lorem = {
  id: "lorem",
  name: "Lorem ipsum generator",
  desc: "Create placeholder paragraphs for designs and drafts.",
  category: "Text",
  icon: "¶",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="lorem-count">Paragraphs</label><input id="lorem-count" type="number" min="1" max="50" step="1" value="3"></div><div><button id="lorem-generate" class="button primary">Generate text</button></div><div class="field"><div class="output-head"><label for="lorem-output">Generated text</label>${copyButton("lorem-output")}</div><textarea id="lorem-output" readonly rows="12"></textarea></div></div>`;
    const count = $(root, "#lorem-count");
    const output = $(root, "#lorem-output");
    function generate() {
      const parsed = Number.parseInt(count.value, 10);
      const total = Number.isFinite(parsed)
        ? Math.min(50, Math.max(1, parsed))
        : 1;
      count.value = total;
      output.value = Array.from(
        { length: total },
        (_, index) => loremParagraphs[index % loremParagraphs.length],
      ).join("\n\n");
    }
    $(root, "#lorem-generate").onclick = generate;
    generate();
  },
};
export const textTools = [diff, markdownTool, wordcount, caseTool, lorem];
