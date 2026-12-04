import { esc, setupCopy } from "./common.js";
import { privacyTools } from "./privacy.js";
import { imageTools } from "./images.js";
import { pdfTools } from "./pdf.js";
import { developerTools } from "./developer.js";
import { textTools } from "./text.js";
import { converterTools } from "./converters.js";
import { labTools } from "./labs.js";
import { labTools2 } from "./labs2.js";
import { motionTools } from "./motion.js";
import { extraTools } from "./extras.js";
const registry = [
  ...privacyTools,
  ...imageTools,
  ...pdfTools,
  ...developerTools,
  ...textTools,
  ...converterTools,
  ...labTools,
  ...labTools2,
  ...motionTools,
  ...extraTools,
];
const soon = [
  {
    id: "temp-email",
    name: "Temporary email inbox",
    desc: "A short-lived inbox for messages you do not need to keep.",
    icon: "✉",
    category: "Coming soon",
  },
  {
    id: "file-transfer",
    name: "Encrypted file transfer",
    desc: "Share an encrypted file with a one-time link.",
    icon: "↗",
    category: "Coming soon",
  },
  {
    id: "paste",
    name: "Encrypted expiring paste",
    desc: "Share a private note that disappears after a set time.",
    icon: "▤",
    category: "Coming soon",
  },
  {
    id: "unshorten",
    name: "URL unshortener",
    desc: "See where a shortened link leads before opening it.",
    icon: "↪",
    category: "Coming soon",
  },
  {
    id: "dns",
    name: "DNS leak test",
    desc: "Check which DNS resolver your connection uses.",
    icon: "◎",
    category: "Coming soon",
  },
  {
    id: "secret",
    name: "One-time secret links",
    desc: "Share a secret that can only be opened once.",
    icon: "⚿",
    category: "Coming soon",
  },
  {
    id: "codeguard",
    name: "Code protector",
    desc: "An idea to harden JavaScript, TypeScript, WebAssembly, Python, compiled binaries, and AI models against automated analysis and reconstruction; heavy processing needs a server.",
    icon: "⬡",
    category: "Developer",
  },
  {
    id: "satellite",
    name: "Satellite pass finder",
    desc: "Find overhead passes using current orbit data.",
    icon: "✧",
    category: "Coming soon",
    note: "Needs live orbit data",
  },
  {
    id: "roles",
    name: "Open roles radar",
    desc: "Explore current opportunities from a live listings service.",
    icon: "⌕",
    category: "Coming soon",
    note: "Needs a job-listings server",
  },
];
const categories = [
  "All",
  "Privacy",
  "Images",
  "PDF",
  "Developer",
  "Text",
  "Converters",
  "Labs",
  "Motion",
];
const app = document.getElementById("app");
let cleanup = null;
const categoryClass = (c) => c.toLowerCase().replace(/[^a-z]/g, "");
const bundledLibraries = {
  ocr: "tesseract.js (Apache-2.0); tesseract.js-core (Apache-2.0); English language data (Apache-2.0)",
  pdfmerge: "pdf-lib (MIT)",
  pdfsplit: "pdf-lib (MIT)",
  img2pdf: "pdf-lib (MIT)",
  qr: "qrcode-generator (MIT)",
};
function card(t, isSoon = false) {
  const tag = isSoon
    ? t.category === "Developer"
      ? "Developer"
      : "Coming soon"
    : t.category;
  const content = `<div class="card-top"><span class="tool-icon ${categoryClass(t.category)}" aria-hidden="true">${esc(t.icon)}</span>${isSoon ? "" : `<span class="card-arrow" aria-hidden="true">↗</span>`}</div><h3>${esc(t.name)}</h3><p>${esc(t.desc)}</p><div class="card-foot"><span class="tag">${esc(tag)}</span>${isSoon ? `<span class="soon-label">Coming soon · Needs a server${t.note ? " · " + esc(t.note) : ""}</span>` : '<span class="card-license">MIT License</span>'}</div>`;
  return isSoon
    ? `<article class="tool-card soon-card">${content}</article>`
    : `<a class="tool-card" href="#/tool/${encodeURIComponent(t.id)}" aria-label="Open ${esc(t.name)} — MIT License">${content}</a>`;
}
function home() {
  document.title = "Oply — useful tools, right here";
  app.innerHTML = `<div class="container"><section class="hero"><div><div class="eyebrow">Your everyday toolkit</div><h1>Useful tools,<br><em>zero clutter.</em></h1><p class="hero-copy">A little collection of handy tools for the things you need to get done. Free, private, and always within reach.</p><div class="search-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg><input type="search" id="tool-search" placeholder="Find a tool for anything..." aria-label="Search tools" autocomplete="off"><kbd aria-hidden="true">/</kbd></div><div class="hero-meta"><span>Free to use</span><span>No sign-up</span><span>Made for your browser</span></div></div><div class="hero-art" aria-hidden="true"><div class="art-center"><svg viewBox="0 0 64 64"><path d="M14 21h36v8H14zm0 14h36v8H14zM28 14h8v36h-8z"/></svg></div><div class="art-float art-one"><i>✳</i> Small tools</div><div class="art-float art-two"><i>⌘</i> Big help</div><div class="art-float art-three"><i>✓</i> No sign-up</div><div class="art-float art-four"><i>♡</i> All yours</div></div></section><section class="tools-section"><div class="section-heading"><div><div class="section-kicker">The collection</div><h2>Something useful, right here.</h2></div><p id="tool-count"></p></div><div class="chip-row" id="categories" aria-label="Filter tools by category"></div><div id="home-results"></div></section></div>`;
  let category = "All";
  const search = document.getElementById("tool-search");
  const cats = document.getElementById("categories");
  const results = document.getElementById("home-results");
  function update() {
    let q = search.value.trim().toLowerCase();
    cats.innerHTML = categories
      .map(
        (c) =>
          `<button class="chip" type="button" data-category="${c}" aria-pressed="${c === category}">${c}<span class="chip-count">${c === "All" ? registry.length : registry.filter((t) => t.category === c).length}</span></button>`,
      )
      .join("");
    let matches = (t) =>
      !q || `${t.name} ${t.desc} ${t.category}`.toLowerCase().includes(q);
    let shown = registry.filter(
      (t) => (category === "All" || t.category === category) && matches(t),
    );
    let core = shown.filter((t) => t.category !== "Labs"),
      labs = shown.filter((t) => t.category === "Labs");
    let future = soon.filter(
      (t) => (category === "All" || t.category === category) && matches(t),
    );
    document.getElementById("tool-count").textContent =
      `${registry.length} free tools · ${soon.length} ideas in the works`;
    let out = "";
    if (core.length)
      out += `<div class="tool-grid">${core.map((t) => card(t)).join("")}</div>`;
    if (labs.length)
      out += `<section class="labs-section"><div class="section-heading"><div><div class="section-kicker">Learn by playing</div><h2>Explore the labs.</h2></div><p>Small simulations, big ideas.</p></div><div class="tool-grid">${labs.map((t) => card(t)).join("")}</div></section>`;
    if (future.length)
      out += `<section class="soon-section"><div class="section-heading"><div><div class="section-kicker">On the drawing board</div><h2>Coming soon.</h2></div><p>Ideas that need a little more work.</p></div><div class="tool-grid">${future.map((t) => card(t, true)).join("")}</div></section>`;
    results.innerHTML =
      out ||
      '<div class="empty-state">No tools found. Try another search or category.</div>';
  }
  cats.addEventListener("click", (e) => {
    let b = e.target.closest("button[data-category]");
    if (b) {
      category = b.dataset.category;
      update();
      cats.querySelector(`[data-category="${category}"]`)?.focus();
    }
  });
  search.addEventListener("input", update);
  update();
}
function licenses() {
  document.title = "Licenses — Oply";
  app.innerHTML = `<div class="container tool-page licenses-page">
    <a class="back-link" href="#/">← Back to all tools</a>
    <div class="tool-header"><div><h1>Open source licenses</h1><p>Oply and its bundled components.</p></div></div>
    <div class="tool-panel stack">
      <section><h2>Oply: MIT License</h2><p>Oply's code may be used, copied, modified, distributed, sublicensed, and sold. Include the copyright and permission notice in copies or substantial portions. The software is provided without warranty. Read the <a href="LICENSE">full MIT License</a>.</p></section>
      <section><h2>Bundled third-party components</h2><div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Component</th><th scope="col">License</th></tr></thead><tbody><tr><td>pdf-lib 1.17.1</td><td>MIT</td></tr><tr><td>qrcode-generator 2.0.4</td><td>MIT</td></tr><tr><td>tesseract.js 7.0.0</td><td>Apache-2.0</td></tr><tr><td>tesseract.js-core 7.0.0</td><td>Apache-2.0</td></tr><tr><td>English language data</td><td>Apache-2.0</td></tr></tbody></table></div></section>
      <section><h2>Third-party license texts</h2><p>Also available as <a href="THIRD_PARTY_LICENSES.txt">THIRD_PARTY_LICENSES.txt</a>.</p><pre class="license-text" aria-live="polite">Loading license texts…</pre></section>
    </div>
  </div>`;
  const output = app.querySelector(".license-text");
  const controller = new AbortController();
  cleanup = () => controller.abort();
  fetch("THIRD_PARTY_LICENSES.txt", { signal: controller.signal })
    .then((response) => {
      if (!response.ok) throw new Error("Could not load the license texts.");
      return response.text();
    })
    .then((text) => {
      output.textContent = text;
    })
    .catch((error) => {
      if (error.name !== "AbortError") output.textContent = error.message;
    });
  window.scrollTo(0, 0);
}
function route() {
  if (typeof cleanup === "function") cleanup();
  cleanup = null;
  if (/^#\/licenses\/?(?:[?]|$)/.test(location.hash)) {
    licenses();
    return;
  }
  const match = location.hash.match(/^#\/tool\/([^/?]+)/);
  if (!match) {
    home();
    return;
  }
  let id;
  try {
    id = decodeURIComponent(match[1]);
  } catch (e) {
    id = "";
  }
  const tool = registry.find((t) => t.id === id);
  if (!tool) {
    app.innerHTML =
      '<div class="container tool-page"><a class="back-link" href="#/">← Back to all tools</a><h1>Tool not found</h1><p>Head back to the collection to find another tool.</p></div>';
    document.title = "Tool not found — Oply";
    return;
  }
  document.title = `${tool.name} — Oply`;
  app.innerHTML = `<div class="container tool-page"><a class="back-link" href="#/">← Back to all tools</a><div class="tool-header"><span class="tool-icon ${categoryClass(tool.category)}" aria-hidden="true">${esc(tool.icon)}</span><div><h1>${esc(tool.name)}</h1><p>${esc(tool.desc)}</p></div></div><div class="tool-badges"><div class="privacy-badge">Runs in your browser — your files never leave your device</div><span class="license-badge">MIT License</span></div><div class="tool-panel" data-testid="tool-${esc(tool.id)}"></div>${bundledLibraries[tool.id] ? `<p class="open-source-note">Open source: ${esc(bundledLibraries[tool.id])}.</p>` : ""}</div>`;
  const root = app.querySelector(".tool-panel");
  try {
    const toolCleanup = tool.render(root);
    const copyCleanup = setupCopy(root);
    cleanup = () => {
      copyCleanup();
      if (typeof toolCleanup === "function") toolCleanup();
    };
  } catch (error) {
    root.innerHTML = `<div class="error">This tool could not be opened: ${esc(error.message)}</div>`;
  }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
document.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)
  ) {
    const s = document.getElementById("tool-search");
    if (s) {
      e.preventDefault();
      s.focus();
    }
  }
});
const themeToggle = document.getElementById("theme-toggle");
const colorSchemeQuery = matchMedia("(prefers-color-scheme: dark)");
function currentTheme() {
  return (
    document.documentElement.dataset.theme ||
    (colorSchemeQuery.matches ? "dark" : "light")
  );
}
function syncThemeToggle() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  const label = `Switch to ${next} theme`;
  themeToggle.setAttribute("aria-label", label);
  themeToggle.setAttribute("title", label);
}
themeToggle.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("oply-theme", next);
  } catch (e) {}
  syncThemeToggle();
});
colorSchemeQuery.addEventListener("change", syncThemeToggle);
syncThemeToggle();
route();
