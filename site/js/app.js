// Oply shell: routing, home, the tool page, search, the command palette,
// theme, toasts and shortcuts. Tool logic lives in the tool modules and is
// loaded the first time a tool is opened.
import { esc, setupCopy, copyButton, toast } from "./common.js";
import { TOOLS, SOON, CATEGORIES, catKey } from "./tools.js";
import { track } from "./visits.js";
import "./ai/index.js";
import { openPanel } from "./ai/panel.js";
import { handleCallback } from "./ai/oauth.js";
import { attachAssist } from "./ai/assist.js";

const REPO = "https://github.com/oply-dev/oply";
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const html = document.documentElement;
const app = $("#app");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const isApple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
const byId = new Map(TOOLS.map((tool) => [tool.id, tool]));
for (const tool of TOOLS)
  tool.hay = `${tool.name} ${tool.desc} ${tool.category} ${tool.words} ${tool.id}`.toLowerCase();

// Each tool module is fetched on first use, then kept by the browser.
const loaders = {
  text: () => import("./text.js").then((m) => m.textTools),
  developer: () => import("./developer.js").then((m) => m.developerTools),
  privacy: () => import("./privacy.js").then((m) => m.privacyTools),
  images: () => import("./images.js").then((m) => m.imageTools),
  pdf: () => import("./pdf.js").then((m) => m.pdfTools),
  converters: () => import("./converters.js").then((m) => m.converterTools),
  labs: () => import("./labs.js").then((m) => m.labTools),
  labs2: () => import("./labs2.js").then((m) => m.labTools2),
  motion: () => import("./motion.js").then((m) => m.motionTools),
  extras: () => import("./extras.js").then((m) => m.extraTools),
  more: () => import("./more.js").then((m) => m.moreTools),
  more2: () => import("./more2.js").then((m) => m.more2Tools),
};
const loadTool = async (tool) => {
  const list = await loaders[tool.module]();
  if (tool.backgroundRequests === false) await offlineSetup;
  return list.find((item) => item.id === tool.id);
};

const bundledLibraries = {
  ocr: "tesseract.js (Apache-2.0); tesseract.js-core (Apache-2.0); English language data (Apache-2.0)",
  pdfunlock: "qpdf-wasm and qpdf (Apache-2.0)",
  pdfmerge: "pdf-lib (MIT)",
  pdfsplit: "pdf-lib (MIT)",
  pdfwatermark: "pdf-lib (MIT)",
  img2pdf: "pdf-lib (MIT)",
  qr: "qrcode-generator (MIT)",
};

let cleanup = null; // undoes whatever the current view set up
let firstRoute = true;
let traversing = false; // true when the visitor used back or forward
let allowBackgroundRequests = true;
let flightOrigin = null; // where the clicked tile was, so it can fly to the tool header
const homeState = { q: "", category: "All", scroll: 0 };

// ── Search ──────────────────────────────────────────────────────────────────
// Every word of the query has to match; names beat descriptions.
function score(tool, q) {
  if (!q) return 1;
  const name = tool.name.toLowerCase();
  let total = 0;
  for (const term of q.split(/\s+/)) {
    if (name.startsWith(term)) total += 8;
    else if (name.includes(" " + term)) total += 6;
    else if (name.includes(term) || tool.id === term || tool.glyph.toLowerCase() === term) total += 4;
    else if (tool.category.toLowerCase().startsWith(term)) total += 2;
    else if (tool.hay.includes(term)) total += 1;
    else return 0;
  }
  return total;
}

// ── Tiles ───────────────────────────────────────────────────────────────────
// belt.js draws the belt and flies tiles from it to their places on the page.
// It is optional: if it fails to load, tiles simply appear.
let tiles = null;
const motionOK = () => !reduceMotion.matches;
const glyphLength = (glyph) => [...glyph].length;
const tileHTML = (tool, extra = "") =>
  `<span class="tile ${extra}" data-cat="${catKey(tool.category)}" data-tile="${esc(tool.id)}" data-len="${glyphLength(tool.glyph)}" aria-hidden="true">${esc(tool.glyph)}</span>`;
// Every tile is visible by default. A tile on the first screen is hidden for a
// moment so a copy can fly in from the belt; the rest are dealt as they scroll
// into view. Nothing stays hidden waiting for a scroll.
function deal(tile) {
  if (tile && tiles && motionOK()) tiles.deal(tile);
}
function holdFirstScreen(list) {
  if (!motionOK()) return;
  for (const tile of list) {
    const box = tile.getBoundingClientRect();
    if (box.width && box.bottom > 0 && box.top < innerHeight - 20) tile.classList.add("tile--await");
  }
}
const revealTiles = () => $$(".tile--await").forEach((tile) => tile.classList.remove("tile--await"));

import("./belt.js")
  .then((m) => {
    tiles = m.initTiles({
      tools: TOOLS,
      catKey,
      onOpen(id, rect) {
        if (id === "soon") return $("#soon")?.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto" });
        flightOrigin = { id, rect };
        location.hash = "#/tool/" + encodeURIComponent(id);
      },
    });
    const stage = $("#belt-stage");
    if (stage) {
      tiles.mountBelt(stage);
      tiles.setQuery(currentMatches);
    }
    $$("a.tool-card .tile").forEach((tile) => tiles.deal(tile));
  })
  .catch(revealTiles);
setTimeout(() => !tiles && revealTiles(), 1600);

// ── Theme ───────────────────────────────────────────────────────────────────
const themeMeta = $('meta[name="theme-color"]');
const themeButton = $("#theme-toggle");
function paintTheme() {
  const light = html.dataset.theme === "light";
  themeMeta.content = light ? "#eef1f8" : "#12162b";
  themeButton.setAttribute("aria-label", light ? "Switch to dark theme" : "Switch to light theme");
  tiles?.refreshTheme();
}
function setTheme(next, origin) {
  const apply = () => {
    html.dataset.theme = next;
    paintTheme();
  };
  if (!document.startViewTransition || !motionOK() || !origin) return apply();
  // The new theme opens like an iris from the button that was pressed.
  html.style.setProperty("--vt-x", origin.x + "px");
  html.style.setProperty("--vt-y", origin.y + "px");
  html.classList.add("theme-vt");
  const transition = document.startViewTransition(apply);
  transition.ready.catch(() => {});
  transition.finished.catch(() => {}).then(() => html.classList.remove("theme-vt"));
}
function toggleTheme(origin) {
  const next = html.dataset.theme === "light" ? "dark" : "light";
  try {
    localStorage.setItem("oply-theme", next);
  } catch (e) {}
  setTheme(next, origin);
}
themeButton.addEventListener("click", () => {
  const box = themeButton.getBoundingClientRect();
  toggleTheme({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
});
matchMedia("(prefers-color-scheme: light)").addEventListener("change", (e) => {
  let saved = null;
  try {
    saved = localStorage.getItem("oply-theme");
  } catch (err) {}
  if (!saved) setTheme(e.matches ? "light" : "dark");
});
paintTheme();

// ── Toasts ──────────────────────────────────────────────────────────────────
const toasts = $("#toasts");
window.addEventListener("oply:toast", (e) => {
  const item = document.createElement("div");
  item.className = "toast";
  item.textContent = e.detail;
  toasts.replaceChildren(item);
  setTimeout(() => item.remove(), 2100);
});

// ── Views ───────────────────────────────────────────────────────────────────
function mount(templateId) {
  app.replaceChildren($("#" + templateId).content.cloneNode(true));
  return app.firstElementChild;
}
function arrive(view) {
  // After a navigation, start at the top and put focus on the page heading.
  if (firstRoute) return;
  window.scrollTo(0, 0);
  $("h1", view)?.focus({ preventScroll: true });
}

const LAB_SCENES = {
  lb: '<svg viewBox="0 0 168 84"><path class="wire" d="M29 42 126 18M29 42h97M29 42l97 24"/><circle class="box" cx="22" cy="42" r="7"/><rect class="box" x="126" y="12" width="26" height="12" rx="4"/><rect class="box" x="126" y="36" width="26" height="12" rx="4"/><rect class="box" x="126" y="60" width="26" height="12" rx="4"/><circle class="hot lb-a" cx="30" cy="42" r="4.5"/><circle class="hot lb-b" cx="30" cy="42" r="4.5"/><circle class="hot lb-c" cx="30" cy="42" r="4.5"/></svg>',
  lru: '<svg viewBox="0 0 168 84"><g class="lru-row"><rect class="box" x="38" y="30" width="24" height="24" rx="6"/><rect class="box" x="66" y="30" width="24" height="24" rx="6"/><rect class="box" x="94" y="30" width="24" height="24" rx="6"/><rect class="box" x="122" y="30" width="24" height="24" rx="6"/></g><rect class="box lru-out" x="122" y="30" width="24" height="24" rx="6"/><rect class="hot lru-in" x="10" y="30" width="24" height="24" rx="6"/></svg>',
  ring: '<svg viewBox="0 0 168 84"><circle class="wire" cx="84" cy="42" r="26"/><circle class="box" cx="100.7" cy="22.1" r="5"/><circle class="box" cx="107" cy="54.2" r="5"/><circle class="box" cx="71" cy="64.5" r="5"/><circle class="box" cx="61.5" cy="29" r="5"/><circle class="hot ring-key" cx="84" cy="16" r="4.5"/></svg>',
  tokenizer: '<svg viewBox="0 0 168 84"><rect class="hot tok-l" x="36" y="30" width="30" height="24" rx="6"/><rect class="box" x="68" y="30" width="32" height="24" rx="6"/><rect class="hot tok-r" x="102" y="30" width="30" height="24" rx="6"/></svg>',
};

let currentMatches = null; // ids shown by the current search, for the belt

function home() {
  document.title = "Oply — useful tools, right here";
  const view = mount("view-home");
  const search = $("#tool-search");
  const chips = $("#categories");
  const status = $("#search-status");
  const empty = $("#no-results");
  const finder = $("#finder");
  const toolText = (item) =>
    `<span class="tool-text"><span class="tool-name">${esc(item.name)}</span><span class="tool-desc">${esc(item.desc)}</span></span>`;
  const card = (tool, extra = "", before = "") =>
    `<li data-id="${esc(tool.id)}"><a class="tool-card ${extra}" href="#/tool/${encodeURIComponent(tool.id)}" data-cat="${catKey(tool.category)}">${before}${tileHTML(tool)}${toolText(tool)}</a></li>`;

  search.placeholder = `Search ${TOOLS.length} tools…`;
  $("#catalogue").innerHTML = CATEGORIES.filter((c) => c !== "Labs")
    .map((category) => {
      const list = TOOLS.filter((tool) => tool.category === category);
      return `<section class="group" data-group="${category}" aria-labelledby="group-${catKey(category)}"><h2 class="group-title" id="group-${catKey(category)}">${category} <span class="group-count">${list.length}<span class="sr-only"> tools</span></span></h2><ul class="tool-list" role="list">${list.map((tool) => card(tool)).join("")}</ul></section>`;
    })
    .join("");
  $("#lab-list").innerHTML = TOOLS.filter((tool) => tool.category === "Labs")
    .map((tool) => card(tool, "lab-card", `<span class="lab-scene" aria-hidden="true">${LAB_SCENES[tool.id] || ""}</span>`))
    .join("");
  $("#soon-list").innerHTML = SOON.map(
    (idea) =>
      `<li class="soon-item" data-soon="${esc(idea.id)}"><span class="tile tile--ghost" data-len="${glyphLength(idea.glyph)}" aria-hidden="true">${esc(idea.glyph)}</span><span class="tool-text"><span class="tool-name"><span class="sr-only">Coming soon: </span>${esc(idea.name)}</span><span class="tool-desc">${esc(idea.desc)}</span>${idea.note ? `<span class="soon-note">${esc(idea.note)}</span>` : ""}</span></li>`,
  ).join("");
  chips.innerHTML = ["All", ...CATEGORIES]
    .map((category) => {
      const count = category === "All" ? TOOLS.length : TOOLS.filter((tool) => tool.category === category).length;
      return `<button class="chip" type="button" data-category="${category}" data-cat="${catKey(category)}" aria-pressed="false">${category} <span class="chip-count">${count}</span></button>`;
    })
    .join("");

  const cards = $$("li[data-id]", view).map((li) => ({
    li,
    tool: byId.get(li.dataset.id),
    link: $("a", li),
    tile: $(".tile", li),
  }));
  const ideas = $$("li[data-soon]", view).map((li, i) => ({ li, idea: SOON[i] }));
  let first = null;

  function update(announce = true) {
    const q = search.value.trim().toLowerCase();
    const { category } = homeState;
    const filtering = q !== "" || category !== "All";
    let shown = 0;
    first?.link.classList.remove("is-first");
    first = null;
    for (const item of cards) {
      const ok = (category === "All" || item.tool.category === category) && score(item.tool, q) > 0;
      if (ok && item.li.hidden) {
        item.li.hidden = false;
        deal(item.tile);
      } else if (!ok) item.li.hidden = true;
      if (ok) {
        shown++;
        first ??= item;
      }
    }
    let ideasShown = 0;
    for (const { li, idea } of ideas) {
      const kind = idea.id === "codeguard" ? "Developer" : "All";
      const ok =
        (category === "All" || category === kind) &&
        (!q || `${idea.name} ${idea.desc}`.toLowerCase().includes(q));
      li.hidden = !ok;
      if (ok) ideasShown++;
    }
    for (const group of $$(".group", view)) {
      const visible = $$("li:not([hidden])", group).length;
      group.hidden = visible === 0;
      $(".group-count", group).firstChild.textContent = visible;
    }
    $("#labs").hidden = !$("#lab-list li:not([hidden])");
    $("#soon").hidden = ideasShown === 0;
    $("#trust").hidden = filtering;
    empty.hidden = shown + ideasShown > 0;
    if (q && first) first.link.classList.add("is-first");
    for (const chip of $$(".chip", chips)) chip.setAttribute("aria-pressed", chip.dataset.category === category);
    if (announce)
      status.textContent = filtering
        ? shown === 0
          ? "No tools match."
          : `${shown} of ${TOOLS.length} tools shown.`
        : "";
    currentMatches = filtering ? new Set(cards.filter((item) => !item.li.hidden).map((item) => item.tool.id)) : null;
    tiles?.setQuery(currentMatches);
    homeState.q = search.value;
  }

  chips.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    homeState.category = chip.dataset.category;
    update();
  });
  search.addEventListener("input", () => update());
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && first) {
      e.preventDefault();
      first.link.click();
    } else if (e.key === "ArrowDown" && first) {
      e.preventDefault();
      first.link.focus();
    } else if (e.key === "Escape" && search.value) {
      e.preventDefault();
      search.value = "";
      update();
    }
  });
  search.addEventListener("focus", () => {
    // On a phone, bring the search to the top so results show above the keyboard.
    if (innerWidth < 640 && finder.getBoundingClientRect().top > 8)
      finder.scrollIntoView({ block: "start", behavior: motionOK() ? "smooth" : "auto" });
  });
  $("#clear-search").addEventListener("click", () => {
    search.value = "";
    homeState.category = "All";
    update();
    search.focus();
  });

  // "Nothing leaves your browser", measured rather than promised.
  const proof = $("#trust-proof");
  const measure = () => {
    if (!performance.getEntriesByType) return;
    let own = 1;
    let other = 0;
    for (const entry of performance.getEntriesByType("resource")) {
      try {
        const url = new URL(entry.name);
        if (!/^https?:$/.test(url.protocol)) continue;
        if (url.origin === location.origin) own++;
        else other++;
      } catch (e) {}
    }
    proof.innerHTML = `This page has loaded <b>${own}</b> ${own === 1 ? "file" : "files"} so far, ${other ? "" : "all "}from <b>${esc(location.host || "this device")}</b>. Requests to any other server: <b>${other}</b>. Open your browser’s network panel and check.`;
  };
  measure();
  const timer = setInterval(measure, 4000);

  const labs = $("#labs");
  const watcher = new IntersectionObserver(([entry]) => labs.classList.toggle("in-view", entry.isIntersecting));
  watcher.observe(labs);

  search.value = homeState.q;
  update(false);
  if (!firstRoute) {
    window.scrollTo(0, traversing ? homeState.scroll : 0);
    if (!traversing) {
      const title = $("h1", view);
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
  }
  holdFirstScreen(cards.filter((item) => !item.li.hidden).map((item) => item.tile));
  if (tiles) {
    tiles.mountBelt($("#belt-stage"));
    tiles.setQuery(currentMatches);
    cards.forEach((item) => deal(item.tile));
  }
  const remember = () => (homeState.scroll = window.scrollY);
  window.addEventListener("scroll", remember, { passive: true });

  cleanup = () => {
    clearInterval(timer);
    watcher.disconnect();
    window.removeEventListener("scroll", remember);
    tiles?.unmountBelt();
    currentMatches = null;
  };
}

function toolView(id) {
  const tool = byId.get(id);
  if (!tool) {
    document.title = "Tool not found — Oply";
    app.innerHTML =
      '<div class="tool-page is-narrow view"><nav class="crumbs"><a class="back-link" href="#/">All tools</a></nav><h1 tabindex="-1">Tool not found</h1><p>That address does not match a tool. Head back to the collection to find another one.</p></div>';
    arrive(app.firstElementChild);
    return;
  }
  document.title = `${tool.name} — Oply`;
  const view = mount("view-tool");
  const slot = (name) => $(`[data-slot="${name}"]`, view);
  slot("category").textContent = tool.category;
  slot("name").textContent = tool.name;
  slot("desc").textContent = tool.desc;
  const tile = slot("tile");
  tile.textContent = tool.glyph;
  tile.dataset.cat = catKey(tool.category);
  tile.dataset.len = glyphLength(tool.glyph);
  if (bundledLibraries[tool.id]) slot("libraries").textContent = ` Uses ${bundledLibraries[tool.id]}.`;
  $$("[data-mod]", view).forEach((key) => (key.textContent = isApple ? "⌘" : "Ctrl"));
  $$("[data-alt]", view).forEach((key) => (key.textContent = isApple ? "⌥" : "Alt"));

  // The tile the visitor clicked flies up to become the page's icon.
  if (flightOrigin?.id === id && tiles && motionOK()) tiles.flyFromRect(id, flightOrigin.rect, tile);
  else if (motionOK()) tile.classList.add("tile--pop");
  flightOrigin = null;
  arrive(view);

  const panel = slot("panel");
  const badge = $(".loop", view);
  let dispose = null;
  let copyCleanup = null;
  let alive = true;
  let pulse = 0;
  const working = () => {
    // A mote crosses from input to output whenever the tool does something.
    const io = $(".io", panel);
    clearTimeout(pulse);
    for (const el of [io, badge]) {
      if (!el) continue;
      el.classList.remove("is-working", "is-live");
      void el.offsetWidth;
      el.classList.add(el === badge ? "is-live" : "is-working");
    }
    pulse = setTimeout(() => {
      io?.classList.remove("is-working");
      badge.classList.remove("is-live");
    }, 900);
  };
  const reset = () => {
    if (!panel.dataset.testid) return;
    if (typeof dispose === "function") dispose();
    start();
    toast("Tool reset");
  };
  const onKey = (e) => {
    if (e.defaultPrevented || $("#palette").open) return;
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      const primary = $("[data-primary]", panel) || $(".button.primary", panel);
      if (primary && !primary.disabled) {
        e.preventDefault();
        primary.click();
      }
    } else if (e.altKey && e.shiftKey && e.code === "KeyC") {
      const copy = $("[data-copy]", panel);
      if (copy) {
        e.preventDefault();
        copy.click();
      }
    } else if (e.altKey && e.shiftKey && e.code === "KeyR") {
      e.preventDefault();
      reset();
    }
  };
  let impl = null;
  let assistCleanup = null;
  function start() {
    assistCleanup?.();
    panel.replaceChildren();
    dispose = impl.render(panel);
    assistCleanup = attachAssist(tool.id, panel);
    panel.classList.toggle("has-io", !!$(":scope > .io", panel));
  }
  document.addEventListener("keydown", onKey);
  panel.addEventListener("click", (e) => e.target.closest("button") && working());
  $('[data-action="reset"]', view).addEventListener("click", reset);
  cleanup = () => {
    alive = false;
    clearTimeout(pulse);
    document.removeEventListener("keydown", onKey);
    assistCleanup?.();
    if (typeof copyCleanup === "function") copyCleanup();
    if (typeof dispose === "function") dispose();
  };

  loadTool(tool)
    .then((found) => {
      if (!alive) return;
      if (!found) throw new Error("it is missing from its module.");
      impl = found;
      start();
      copyCleanup = setupCopy(panel);
      panel.dataset.testid = `tool-${tool.id}`;
    })
    .catch((error) => {
      if (!alive) return;
      panel.innerHTML = `<div class="error" role="alert">This tool could not be opened: ${esc(error.message)}</div>`;
    });
}

function privacy() {
  document.title = "Privacy — Oply";
  app.innerHTML = `<div class="tool-page is-narrow licenses-page view">
    <nav class="crumbs" aria-label="Breadcrumb"><a class="back-link" href="#/">All tools</a></nav>
    <header class="tool-header"><span class="tile tile--xl tile--ghost" data-len="3" aria-hidden="true">( )</span><div><h1 tabindex="-1">Privacy</h1><p>What Oply knows about a visit, which is very little.</p></div></header>
    <div class="tool-panel stack">
      <section><h2>Your files and text stay on your device</h2><p>Core tools run in your browser. Optional AI features send only text you submit directly to your chosen provider; Oply never sees your keys.</p></section>
      <section><h2>What Oply counts</h2><p>On <b>oply.dev</b>, the browser sends one small message to the same site each time a page opens. It says which page it was (the home page or the name of a tool), whether it was the first page of the visit, and, on the first page, the host name of the site that linked here. The server adds the country that the connection comes from and keeps one counter row. The counter keeps daily totals, with no time of day. That is all, and it is how Oply learns which tools are used. oply.dev is served through Cloudflare, which handles connections as any web host does and reports aggregate request totals. The site owner reads only totals: per day, per page, per referring site and per country.</p></section>
      <section><h2>What Oply does not do</h2><ul><li>No tracking cookies or stored IDs. AI credentials are stored only when you connect, in this tab or on this device if you choose Remember.</li><li>No IDs, no fingerprinting and no tracking across visits or sites.</li><li>Your IP address is not stored, and the counter does not log it.</li><li>No third-party scripts. Optional AI requests go directly to your chosen provider when you use them.</li><li>The counter is off when your browser sends Do Not Track or Global Privacy Control, and on copies that are not served from oply.dev.</li></ul></section>
      <section><h2>Check it yourself</h2><p>Open your browser’s network panel. Before using optional AI features, you will see requests to this site only, including a small <code>/_v</code> request on oply.dev. The code for it is in <a href="https://github.com/oply-dev/oply" rel="noopener noreferrer">the repository</a>: <code>site/js/visits.js</code> and <code>worker/visits.mjs</code>.</p></section>
    </div>
  </div>`;
  arrive(app.firstElementChild);
}

function aiPage() {
  document.title = "Use your own AI — Oply";
  const config = '{"mcpServers":{"oply":{"command":"npx","args":["-y","oply-bridge","mcp"]}}}';
  app.innerHTML = `<div class="tool-page is-narrow licenses-page view"><nav class="crumbs" aria-label="Breadcrumb"><a class="back-link" href="#/">All tools</a></nav><header class="tool-header"><div><h1 tabindex="-1">Use your own AI</h1><p>Connect a provider for optional assistance and the JavaScript API.</p></div></header><div class="tool-panel stack ai-page">
  <section><h2>What it does</h2><p>Use AI assist in regex, cron, JSON and diff, or call your connection from JavaScript.</p><button class="button primary" type="button" id="ai-page-open">Connect your AI</button></section>
  <section><h2>Options</h2><p>Sign in with OpenRouter, or paste a key for Anthropic, OpenAI, xAI or Google Gemini. Use Ollama locally: start it with <code>OLLAMA_ORIGINS=https://oply.dev ollama serve</code>. For the macOS app, run <code>launchctl setenv OLLAMA_ORIGINS https://oply.dev</code> and restart Ollama.</p><p>Use my subscription: run <code>npx oply-bridge</code> and pair with its code. Until the npm release is out, run it from the source instead: <code>git clone https://github.com/oply-dev/oply</code>, then <code>node oply/bridge/bin/oply-bridge.mjs</code> (Node 18 or later, no dependencies). It uses your own logged-in Claude Code or Codex CLI on your machine under each provider’s terms, with the CLI’s tools turned off so it can only answer in text. The Grok CLI is opt-in with <code>npx oply-bridge --enable-grok</code>, because Oply could not confirm that its tools can be turned off. The bridge listens only on 127.0.0.1, accepts only this site, and its pairing ends after 12 hours or when you press Forget.</p></section>
  <section><h2>Privacy</h2><p>The core tools never use AI and stay on your device. AI features are off until you connect, and they send only the text you submit, directly from your browser to the provider you chose. Your key is kept in this tab (or on this device if you tick Remember) and is never sent to Oply.</p></section>
  <section><h2>JavaScript API</h2><p>Use <code>window.oply.ai.ask</code>, <code>status()</code>, <code>connected()</code> and <code>open()</code>.</p>${copyButton('ai-example')}<pre id="ai-example">await window.oply.ai.ask("Explain this regex: ^a+$", { system: "Be brief." })</pre></section>
  <section><h2>MCP</h2><p>Run <code>npx oply-bridge mcp</code>. Available tools: json_format, json_validate, regex_test, base64, hash, uuid, jwt_decode, cron_explain.</p><h3>Claude Desktop (claude_desktop_config.json)</h3>${copyButton('ai-claude')}<pre id="ai-claude"></pre><h3>Cursor (.cursor/mcp.json)</h3>${copyButton('ai-cursor')}<pre id="ai-cursor"></pre><h3>Claude Code</h3>${copyButton('ai-code')}<pre id="ai-code">claude mcp add oply -- npx -y oply-bridge mcp</pre><h3>Grok</h3>${copyButton('ai-grok')}<pre id="ai-grok">grok mcp add oply -- npx -y oply-bridge mcp</pre></section></div></div>`;
  $('#ai-claude').textContent = config; $('#ai-cursor').textContent = config;
  $('#ai-page-open').addEventListener('click', () => openPanel());
  cleanup = setupCopy(app.firstElementChild); arrive(app.firstElementChild);
}

function licenses() {
  document.title = "Licenses — Oply";
  app.innerHTML = `<div class="tool-page is-narrow licenses-page view">
    <nav class="crumbs" aria-label="Breadcrumb"><a class="back-link" href="#/">All tools</a></nav>
    <header class="tool-header"><span class="tile tile--xl tile--ghost" data-len="3" aria-hidden="true">mit</span><div><h1 tabindex="-1">Open source licenses</h1><p>Oply and its bundled components.</p></div></header>
    <div class="tool-panel stack">
      <section><h2>Oply: MIT License</h2><p>Oply's code may be used, copied, modified, distributed, sublicensed, and sold. Include the copyright and permission notice in copies or substantial portions. The software is provided without warranty. Read the <a href="LICENSE">full MIT License</a>.</p></section>
      <section><h2>Bundled third-party components</h2><div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Component</th><th scope="col">License</th></tr></thead><tbody><tr><td>pdf-lib 1.17.1</td><td>MIT</td></tr><tr><td>qpdf-wasm 1.1.0 and qpdf 12.4.2</td><td>Apache-2.0</td></tr><tr><td>qrcode-generator 2.0.4</td><td>MIT</td></tr><tr><td>tesseract.js 7.0.0</td><td>Apache-2.0</td></tr><tr><td>tesseract.js-core 7.0.0</td><td>Apache-2.0</td></tr><tr><td>English language data</td><td>Apache-2.0</td></tr><tr><td>Bricolage Grotesque (display font)</td><td>OFL-1.1</td></tr></tbody></table></div></section>
      <section><h2>Third-party license texts</h2><p>Also available as <a href="THIRD_PARTY_LICENSES.txt">THIRD_PARTY_LICENSES.txt</a>.</p><pre class="license-text" aria-live="polite" tabindex="0">Loading license texts…</pre></section>
    </div>
  </div>`;
  const output = $(".license-text");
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
  arrive(app.firstElementChild);
}

function kit() {
  document.title = "Component kit — Oply";
  let alive = true;
  cleanup = () => (alive = false);
  app.innerHTML = '<div class="tool-page is-narrow"><p class="loading"><span class="spinner" aria-hidden="true"></span>Opening the kit…</p></div>';
  import("./kit.js")
    .then((m) => {
      if (!alive) return;
      app.innerHTML = m.KIT_HTML;
      setupCopy(app.firstElementChild);
      arrive(app.firstElementChild);
    })
    .catch(() => {
      if (alive) app.innerHTML = '<div class="tool-page is-narrow"><p class="error" role="alert">The kit could not be loaded. Check your connection and try again.</p></div>';
    });
}

function route() {
  if (typeof cleanup === "function") cleanup();
  cleanup = null;
  const hash = location.hash;
  const match = hash.match(/^#\/tool\/([^/?]+)/);
  let id = "";
  if (/^#\/ai\/?(?:[?]|$)/.test(hash)) aiPage();
  else if (/^#\/licenses\/?(?:[?]|$)/.test(hash)) licenses();
  else if (/^#\/kit\/?(?:[?]|$)/.test(hash)) kit();
  else if (/^#\/privacy\/?(?:[?]|$)/.test(hash)) privacy();
  else if (match) {
    try {
      id = decodeURIComponent(match[1]);
    } catch (e) {}
    toolView(id);
  } else home();
  allowBackgroundRequests = byId.get(id)?.backgroundRequests !== false;
  if (allowBackgroundRequests) track(hash);
  firstRoute = false;
  traversing = false;
}
window.navigation?.addEventListener("navigate", (e) => {
  traversing = e.navigationType === "traverse";
});
window.addEventListener("hashchange", route);

// ── Command palette ─────────────────────────────────────────────────────────
const palette = $("#palette");
const paletteInput = $("#palette-input");
const paletteList = $("#palette-list");
const paletteEmpty = $("#palette-empty");
let paletteItems = [];
let paletteIndex = 0;
let slashOn = true;
try {
  slashOn = localStorage.getItem("oply-slash") !== "off";
} catch (e) {}

const go = (hash) => () => (location.hash = hash);
const commands = () => [
  { id: "home", name: "All tools", meta: "Home", glyph: "all", run: go("#/") },
  {
    id: "theme",
    name: html.dataset.theme === "light" ? "Switch to dark theme" : "Switch to light theme",
    meta: "Appearance",
    glyph: html.dataset.theme === "light" ? "moon" : "sun",
    run: () => toggleTheme(),
  },
  {
    id: "slash",
    name: slashOn ? "Turn off the / search shortcut" : "Turn on the / search shortcut",
    meta: "Keyboard",
    glyph: "/",
    run() {
      slashOn = !slashOn;
      try {
        localStorage.setItem("oply-slash", slashOn ? "on" : "off");
      } catch (e) {}
      toast(slashOn ? "The / shortcut is on" : "The / shortcut is off");
    },
  },
  { id: "ai", name: "Use your own AI", meta: "About", glyph: "ai", run: go("#/ai") },
  { id: "licenses", name: "License details", meta: "About", glyph: "mit", run: go("#/licenses") },
  { id: "kit", name: "Component kit", meta: "About", glyph: "kit", run: go("#/kit") },
  {
    id: "star",
    name: "Star Oply on GitHub",
    meta: "Opens github.com",
    glyph: "*",
    run() {
      const link = Object.assign(document.createElement("a"), { href: REPO, rel: "noopener noreferrer" });
      document.body.append(link);
      link.click();
      link.remove();
    },
  },
];

function renderPalette() {
  const q = paletteInput.value.trim().toLowerCase();
  const found = TOOLS.map((tool) => [score(tool, q), tool])
    .filter(([points]) => points > 0)
    .sort((a, b) => b[0] - a[0])
    .map(([, tool]) => ({
      id: tool.id,
      name: tool.name,
      meta: tool.category,
      tile: tileHTML(tool, "tile--sm"),
      run: go("#/tool/" + encodeURIComponent(tool.id)),
    }));
  const actions = commands()
    .filter((command) => !q || q.split(/\s+/).every((term) => command.name.toLowerCase().includes(term)))
    .map((command) => ({
      ...command,
      tile: `<span class="tile tile--sm tile--ghost" data-len="${glyphLength(command.glyph)}" aria-hidden="true">${esc(command.glyph)}</span>`,
    }));
  paletteItems = [...found, ...actions];
  paletteIndex = 0;
  paletteList.innerHTML = paletteItems
    .map(
      (item, i) =>
        `<li role="option" id="palette-option-${i}" data-index="${i}" aria-selected="${i === 0}">${item.tile}<span class="palette-name">${esc(item.name)}</span><span class="palette-meta">${esc(item.meta)}</span></li>`,
    )
    .join("");
  paletteList.hidden = paletteItems.length === 0;
  paletteEmpty.hidden = paletteItems.length > 0;
  paletteInput.setAttribute("aria-activedescendant", paletteItems.length ? "palette-option-0" : "");
  paletteList.scrollTop = 0;
}
function selectOption(index, scroll = true) {
  if (!paletteItems.length) return;
  paletteIndex = (index + paletteItems.length) % paletteItems.length;
  $$('[role="option"]', paletteList).forEach((option, i) => {
    option.setAttribute("aria-selected", i === paletteIndex);
    if (i === paletteIndex && scroll) option.scrollIntoView({ block: "nearest" });
  });
  paletteInput.setAttribute("aria-activedescendant", "palette-option-" + paletteIndex);
}
function runOption(index) {
  const item = paletteItems[index];
  if (!item) return;
  palette.close();
  item.run();
}
function openPalette() {
  if (palette.open) return;
  paletteInput.value = "";
  renderPalette();
  palette.showModal();
  paletteInput.focus();
}
paletteInput.addEventListener("input", renderPalette);
paletteInput.addEventListener("keydown", (e) => {
  const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (move) {
    e.preventDefault();
    selectOption(paletteIndex + move);
  } else if (e.key === "Home" || e.key === "End") {
    e.preventDefault();
    selectOption(e.key === "Home" ? 0 : paletteItems.length - 1);
  } else if (e.key === "Enter") {
    e.preventDefault();
    runOption(paletteIndex);
  }
});
paletteList.addEventListener("click", (e) => {
  const option = e.target.closest('[role="option"]');
  if (option) runOption(Number(option.dataset.index));
});
paletteList.addEventListener("pointermove", (e) => {
  const option = e.target.closest('[role="option"]');
  if (option && Number(option.dataset.index) !== paletteIndex) selectOption(Number(option.dataset.index), false);
});
palette.addEventListener("click", (e) => e.target === palette && palette.close());
$("#palette-open").addEventListener("click", openPalette);
$$("[data-mod]").forEach((key) => (key.textContent = isApple ? "⌘" : "Ctrl"));

// ── Keys and small behaviours shared by every page ──────────────────────────
document.addEventListener("keydown", (e) => {
  const active = document.activeElement;
  const typing = /INPUT|TEXTAREA|SELECT/.test(active?.tagName) || active?.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
    e.preventDefault();
    palette.open ? palette.close() : openPalette();
  } else if (e.key === "/" && slashOn && !e.ctrlKey && !e.metaKey && !e.altKey && !typing && !palette.open) {
    e.preventDefault();
    const search = $("#tool-search");
    search ? search.focus() : openPalette();
  }
});

document.addEventListener("click", (e) => {
  const target = e.target.closest("[data-clear], [data-wrap], [data-toast], [data-skip], a.tool-card");
  if (!target) return;
  if (target.matches("a.tool-card")) {
    // Remember where this tile is so it can fly to the tool page header.
    const tile = $(".tile", target);
    if (tile && !e.metaKey && !e.ctrlKey && !e.shiftKey)
      flightOrigin = { id: tile.dataset.tile, rect: tile.getBoundingClientRect() };
  } else if (target.dataset.clear) {
    const field = document.getElementById(target.dataset.clear);
    if (!field) return;
    field.value = "";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.focus();
  } else if (target.dataset.wrap) {
    const block = document.getElementById(target.dataset.wrap);
    if (!block) return;
    const wrapped = target.getAttribute("aria-pressed") !== "true";
    target.setAttribute("aria-pressed", wrapped);
    if (block.tagName === "TEXTAREA") block.setAttribute("wrap", wrapped ? "soft" : "off");
    else block.classList.toggle("is-wrapped", wrapped);
  } else if (target.dataset.toast) toast(target.dataset.toast);
  else if (target.hasAttribute("data-skip")) {
    e.preventDefault();
    app.focus();
    app.scrollIntoView();
  }
});

// Tabs: click or arrow keys.
function selectTab(tab) {
  for (const other of $$('[role="tab"]', tab.parentElement)) {
    const on = other === tab;
    other.setAttribute("aria-selected", on);
    other.tabIndex = on ? 0 : -1;
    const panel = document.getElementById(other.getAttribute("aria-controls"));
    if (panel) panel.hidden = !on;
  }
}
document.addEventListener("click", (e) => {
  const tab = e.target.closest('[role="tab"]');
  if (tab) selectTab(tab);
});
document.addEventListener("keydown", (e) => {
  const tab = e.target.closest?.('[role="tab"]');
  if (!tab || !/^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) return;
  const all = $$('[role="tab"]', tab.parentElement);
  const i = all.indexOf(tab);
  const next =
    e.key === "Home" ? all[0] : e.key === "End" ? all.at(-1) : all[(i + (e.key === "ArrowRight" ? 1 : -1) + all.length) % all.length];
  e.preventDefault();
  selectTab(next);
  next.focus();
});

// File inputs are drop zones: show it while a file is held over one.
for (const [type, on] of [["dragenter", true], ["dragover", true], ["dragleave", false], ["drop", false]])
  document.addEventListener(type, (e) => {
    if (e.target.matches?.('input[type="file"]')) e.target.classList.toggle("is-dragover", on);
  });

handleCallback().then((signedIn) => { route(); if (signedIn) openPanel("Signed in with OpenRouter. Pick a model."); }).catch(() => { route(); openPanel("OpenRouter sign-in failed."); });

// ── After first paint ───────────────────────────────────────────────────────
// Offline: the service worker stores the site's own files after the first
// visit, in the background. Where there is no service worker, fetch the tool
// code in idle time instead, so tools still open if the connection drops.
const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
const warmUp = () =>
  idle(async () => {
    for (const load of Object.values(loaders)) {
      if (!allowBackgroundRequests) return;
      await load().catch(() => {});
    }
  });
const whenLoaded = (fn) => (document.readyState === "complete" ? fn() : addEventListener("load", fn));
// On a direct first visit, the worker must control the page before it can cache a vendor script.
const offlineSetup = new Promise((resolve) => whenLoaded(async () => {
  try {
    if ("serviceWorker" in navigator && window.isSecureContext && location.protocol !== "file:") {
      const registration = await navigator.serviceWorker.register("sw.js");
      const worker = registration?.installing || registration?.waiting || registration?.active;
      if (worker && !navigator.serviceWorker.controller) {
        const settled = () => {
          if (worker.state !== "activated" && worker.state !== "redundant") return;
          worker.removeEventListener("statechange", settled);
          resolve();
        };
        worker.addEventListener("statechange", settled);
        settled();
        return;
      }
    } else warmUp();
  } catch { warmUp(); }
  resolve();
}));
