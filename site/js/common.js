export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
export const $ = (root, selector) => root.querySelector(selector);
export const $$ = (root, selector) => [...root.querySelectorAll(selector)];
export const fmt = (bytes) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1048576
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / 1048576).toFixed(2)} MB`;
export function download(data, name, type = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function copyText(text, button, signal) {
  const done = () => {
    toast("Copied");
    if (button && !signal?.aborted && !button.dataset.label) {
      button.dataset.label = button.textContent;
      button.textContent = "Copied";
      const timer = setTimeout(() => {
        button.textContent = button.dataset.label;
        delete button.dataset.label;
      }, 1400);
      signal?.addEventListener("abort", () => clearTimeout(timer), { once: true });
    }
  };
  if (navigator.clipboard?.writeText)
    navigator.clipboard
      .writeText(String(text))
      .then(done)
      .catch(() => fallback());
  else fallback();
  function fallback() {
    if (signal?.aborted) return;
    const t = document.createElement("textarea");
    t.value = String(text);
    t.style.position = "fixed";
    t.style.opacity = "0";
    document.body.append(t);
    t.select();
    try {
      document.execCommand("copy");
      done();
    } catch (e) {}
    t.remove();
  }
}
// A short confirmation at the bottom of the screen. app.js draws it.
export function toast(message) {
  window.dispatchEvent(new CustomEvent("oply:toast", { detail: message }));
}
export function copyButton(target, label = "Copy") {
  return `<button type="button" class="button small" data-copy="${esc(target)}">${label}</button>`;
}
export function setupCopy(root) {
  const controller = new AbortController();
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    const el = root.querySelector(`#${CSS.escape(b.dataset.copy)}`);
    if (el)
      copyText("value" in el ? el.value : (el.innerText ?? el.textContent), b, controller.signal);
  }, { signal: controller.signal });
  return () => controller.abort();
}
const loading = {};
export function loadScript(path, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  if (!loading[path])
    loading[path] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = path;
      s.onload = () =>
        window[globalName]
          ? resolve(window[globalName])
          : reject(new Error("The tool library could not be loaded."));
      s.onerror = () =>
        reject(new Error("The local tool library could not be loaded."));
      document.head.append(s);
    }).catch((e) => {
      delete loading[path];
      throw e;
    });
  return loading[path];
}
export function save(key, value, store = localStorage) {
  try {
    store.setItem(key, value);
  } catch (e) {}
}
export function get(key, fallback = "", store = localStorage) {
  try {
    return store.getItem(key) ?? fallback;
  } catch (e) {
    return fallback;
  }
}
export function seeded(seed) {
  let a = 2166136261;
  for (const c of String(seed)) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}
export function textResult(id, title = "Output") {
  return `<div class="field"><div class="output-head"><label for="${id}">${title}</label>${copyButton(id)}</div><textarea id="${id}" class="mono" readonly></textarea></div>`;
}
export function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// A tool owns one animation loop and all of its long-lived listeners.
export function motionScope(root) {
  const controller = new AbortController();
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const cleanups = [];
  const reducedListeners = [];
  const note = document.createElement("p");
  note.className = "motion-note";
  root.prepend(note);
  root.tabIndex = 0;
  let frame = 0;
  let last = 0;
  let wanted = false;
  let tick = null;
  let disposed = false;

  function updatePreference() {
    root.dataset.reducedMotion = String(media.matches);
    note.textContent = media.matches ? "Reduced motion is on. Use Step to advance." : "";
    note.hidden = !media.matches;
    if (media.matches) stop();
    reducedListeners.forEach((fn) => fn(media.matches));
    schedule();
  }
  function schedule() {
    if (!disposed && wanted && !media.matches && !document.hidden && !frame) {
      last = 0;
      frame = requestAnimationFrame(loop);
    }
  }
  function loop(now) {
    frame = 0;
    if (!wanted || media.matches || document.hidden || disposed) return;
    const dt = last ? Math.max((now - last) / 1000, 0) : 0;
    last = now;
    tick?.(dt);
    if (wanted && !media.matches && !document.hidden && !disposed)
      frame = requestAnimationFrame(loop);
  }
  function stop() {
    wanted = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }
  const listen = (target, type, handler, options = {}) => {
    target.addEventListener(type, handler, { ...options, signal: controller.signal });
  };
  listen(media, "change", updatePreference);
  root.dataset.visibilityPaused = String(document.hidden);
  listen(document, "visibilitychange", () => {
    root.dataset.visibilityPaused = String(document.hidden);
    if (document.hidden) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    } else schedule();
  });
  updatePreference();
  return {
    listen,
    get reduced() { return media.matches; },
    onReducedChange(fn) { reducedListeners.push(fn); },
    onCleanup(fn) { cleanups.push(fn); },
    observe(element, fn) {
      const observer = new ResizeObserver(fn);
      observer.observe(element);
      cleanups.push(() => observer.disconnect());
    },
    start(fn) { tick = fn; wanted = true; schedule(); },
    stop,
    cleanup() {
      disposed = true;
      stop();
      controller.abort();
      cleanups.forEach((fn) => fn());
    },
  };
}

export function simulationControls(id) {
  return `<div class="simulation-controls"><div class="button-group"><button type="button" class="button primary" id="${id}-play">Play</button><button type="button" class="button" id="${id}-step">Step</button><button type="button" class="button" id="${id}-reset">Reset</button></div><div class="field speed-field"><label for="${id}-speed">Speed</label><select id="${id}-speed"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select></div></div>`;
}

export function simulationPlayer(scope, root, id, advance, draw, interval = 0.7) {
  const playButton = $(root, `#${id}-play`);
  let playing = false;
  let elapsed = 0;
  function pause() {
    playing = false;
    playButton.textContent = "Play";
    scope.stop();
  }
  function step() {
    pause();
    const more = advance();
    elapsed = 0;
    draw(0);
    return more;
  }
  function play() {
    if (playing) return pause();
    if (scope.reduced) return;
    playing = true;
    playButton.textContent = "Pause";
    scope.start((dt) => {
      elapsed += dt * Number($(root, `#${id}-speed`).value);
      let iterations = 0;
      while (elapsed >= interval && iterations++ < 3000) {
        elapsed -= interval;
        if (advance() === false) {
          pause();
          elapsed = 0;
          break;
        }
      }
      draw(elapsed / interval);
    });
  }
  scope.listen(playButton, "click", play);
  scope.listen($(root, `#${id}-step`), "click", step);
  scope.listen(root, "keydown", (event) => {
    if (event.code === "Space" && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(event.target.tagName) && !event.target.isContentEditable) {
      event.preventDefault();
      play();
    }
  });
  playButton.disabled = scope.reduced;
  scope.onReducedChange((reduced) => {
    playButton.disabled = reduced;
    if (reduced) { pause(); draw(0); }
  });
  return { pause, step, play, reset() { pause(); elapsed = 0; } };
}
// ── The tool page template ──────────────────────────────────────────────────
// Every tool can lay itself out as an input pane and an output pane:
//
//   root.innerHTML = io(
//     pane("in",  { title: "Input",  tools: clearButton("x-input"), body, foot }),
//     pane("out", { title: "Result", tools: copyButton("x-output"), body, foot }),
//   );
//
// tools: small buttons in the pane header (clear, wrap, copy, download).
// body:  the fields. foot: the primary action on the input side, the status
// line on the output side. Side by side on desktop, stacked on small screens.
export function pane(kind, { title, tools = "", body = "", foot = "" }) {
  return `<section class="pane pane-${kind}" aria-label="${esc(title)}"><header class="pane-head"><h2 class="pane-title">${esc(title)}</h2><div class="pane-tools">${tools}</div></header><div class="pane-body">${body}</div>${foot ? `<footer class="pane-foot">${foot}</footer>` : ""}</section>`;
}
export function io(input, output) {
  return `<div class="io">${input}<span class="io-link" aria-hidden="true"></span>${output}</div>`;
}
// Header buttons that app.js wires up for every tool.
export function clearButton(target, label = "Clear") {
  return `<button type="button" class="button small quiet" data-clear="${esc(target)}">${label}</button>`;
}
export function wrapButton(target) {
  return `<button type="button" class="button small" data-wrap="${esc(target)}" aria-pressed="false">Wrap lines</button>`;
}
