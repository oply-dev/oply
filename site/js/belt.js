// The Oply belt.
//
// A Möbius strip has one side. This one is a conveyor: one square tile per
// tool plus one open slot (rounded up to an even count) ride a single track that goes round the loop twice
// before it meets itself. It is drawn on a plain 2D canvas, with no library and
// no WebGL: each tile is one quad, projected by hand and painted back to front.
//
// The same module flies a copy of a tile from the belt to wherever that tool
// appears on the page (a card, the tool page header), so the page is dealt
// from the belt. Everything here is decoration: the page works without it, and
// none of it moves when the visitor asks for reduced motion.

const TAU = Math.PI * 2;
// Sized for the catalogue in initTiles(): two laps of SLOTS / 2 tiles. The tile
// shrinks as the catalogue grows so neighbours never overlap (0.132 at 21 a lap).
let SLOTS = 42;
let STEP = (2 * TAU) / SLOTS;
const HALF_BAND = 0.31; // the loop's radius is 1
let HALF_TILE = 0.132;
function sizeBelt(count) {
  SLOTS = Math.max(42, (count + 1) + ((count + 1) % 2));
  STEP = (2 * TAU) / SLOTS;
  HALF_TILE = Math.min(0.132, (0.132 * 42) / SLOTS);
}
const THICK = 0.045;
const TILT = 0.72; // how far the loop tips toward the viewer, in radians
const CAMERA = 5.4;
const IDLE = 0.5; // slots per second
const LIGHT = [-0.36, 0.76, 0.54];
const MOTES = 5;

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

// A point on the strip, with the two directions a tile lies along and its normal.
function frameAt(u, v) {
  const cu = Math.cos(u), su = Math.sin(u), ch = Math.cos(u / 2), sh = Math.sin(u / 2);
  const r = 1 + v * ch;
  const du = [-r * su - 0.5 * v * sh * cu, r * cu - 0.5 * v * sh * su, 0.5 * v * ch];
  const length = Math.hypot(du[0], du[1], du[2]);
  du[0] /= length;
  du[1] /= length;
  du[2] /= length;
  const dv = [ch * cu, ch * su, sh];
  const n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
  return { p: [r * cu, r * su, v * sh], du, dv, n };
}

function roundedSquare(g) {
  g.beginPath();
  if (g.roundRect) g.roundRect(-50, -50, 100, 100, 27);
  else g.rect(-50, -50, 100, 100);
}

export function initTiles({ tools, catKey, onOpen }) {
  sizeBelt(tools.length);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  const ratio = () => Math.min(2, window.devicePixelRatio || 1);
  const index = new Map(tools.map((tool, i) => [tool.id, i]));
  let colors = readColors();

  function readColors() {
    const css = getComputedStyle(root);
    const value = (name) => css.getPropertyValue(name).trim();
    const cats = {};
    for (const tool of tools) {
      const key = catKey(tool.category);
      cats[key] ??= { base: value(`--cat-${key}`), deep: value(`--cat-${key}-deep`) };
    }
    const light = root.dataset.theme === "light";
    return {
      cats,
      light,
      ink: value("--tile-ink"),
      edge: value("--edge"),
      soft: value("--ink-2"),
      mote: light ? value("--lamp-deep") : value("--lamp"),
      mono: value("--font-mono"),
    };
  }

  // ── Drawing one tile, anywhere ────────────────────────────────────────────
  // pose: centre c, half-edges r (text right) and d (text down), and the
  // offset of the tile's underside, all in CSS pixels.
  function drawTile(g, k, pose, tool, alpha = 1, glow = 0) {
    const { c, r, d, slab } = pose;
    g.globalAlpha = alpha;
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (!tool) {
      g.setTransform((k * r[0]) / 50, (k * r[1]) / 50, (k * d[0]) / 50, (k * d[1]) / 50, k * c[0], k * c[1]);
      roundedSquare(g);
      g.lineWidth = 5;
      g.setLineDash([11, 9]);
      g.strokeStyle = colors.edge;
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = colors.soft;
      g.font = `700 46px ${colors.mono}`;
      g.fillText("+", 0, 3);
      return;
    }
    const paint = colors.cats[catKey(tool.category)];
    g.setTransform((k * r[0]) / 50, (k * r[1]) / 50, (k * d[0]) / 50, (k * d[1]) / 50, k * (c[0] + slab[0]), k * (c[1] + slab[1]));
    roundedSquare(g);
    g.fillStyle = paint.deep;
    g.fill();
    g.setTransform((k * r[0]) / 50, (k * r[1]) / 50, (k * d[0]) / 50, (k * d[1]) / 50, k * c[0], k * c[1]);
    roundedSquare(g);
    g.fillStyle = paint.base;
    g.fill();
    const shade = pose.shade ?? 1;
    if (shade < 1) {
      g.fillStyle = `rgba(19, 24, 52, ${(1 - shade) * 0.5})`;
      g.fill();
    }
    if (glow > 0) {
      g.fillStyle = `rgba(255, 255, 255, ${glow * 0.6})`;
      g.fill();
    }
    const length = [...tool.glyph].length;
    g.fillStyle = colors.ink;
    g.font = `700 ${length >= 4 ? 25 : length === 3 ? 31 : 40}px ${colors.mono}`;
    g.fillText(tool.glyph, 0, 2);
  }

  // ── The belt ──────────────────────────────────────────────────────────────
  let stage = null, canvas = null, ctx = null, tip = null, live = null, sizer = null, watcher = null;
  let width = 0, height = 0, radius = 0, cx = 0, cy = 0;
  let phi = 0, speed = IDLE, phiTarget = null;
  let yaw = 0, pitch = 0, yawTarget = 0, pitchTarget = 0;
  let intro = 1, clock = 0, last = 0, raf = 0, onScreen = false;
  let matches = null, hover = -1, drag = null, focused = false, front = -1;
  const poses = new Array(SLOTS);
  const order = Array.from({ length: SLOTS }, (_, i) => i);
  const lift = new Float32Array(SLOTS);
  const dim = new Float32Array(SLOTS).fill(1);
  const flash = new Float32Array(SLOTS);

  function matrix() {
    const st = Math.sin(TILT + pitch), ct = Math.cos(TILT + pitch);
    const sy = Math.sin(yaw), cw = Math.cos(yaw);
    const turn = (a) => [a[0] * cw + a[2] * sy, a[1], -a[0] * sy + a[2] * cw];
    // Local x points at the viewer along the loop's plane, y to the right, z is the loop's axis.
    return [turn([0, -st, ct]), turn([1, 0, 0]), turn([0, ct, st])];
  }
  const toWorld = (m, a) => [
    m[0][0] * a[0] + m[1][0] * a[1] + m[2][0] * a[2],
    m[0][1] * a[0] + m[1][1] * a[1] + m[2][1] * a[2],
    m[0][2] * a[0] + m[1][2] * a[1] + m[2][2] * a[2],
  ];
  function project(p, zoom) {
    const scale = (CAMERA * radius * zoom) / (CAMERA - p[2]);
    return [cx + p[0] * scale, cy - p[1] * scale];
  }

  function poseOf(i, m, zoom) {
    const frame = frameAt((i + phi) * STEP, HALF_BAND / 2);
    let p = toWorld(m, frame.p);
    const a = toWorld(m, frame.du), b = toWorld(m, frame.dv);
    let n = toWorld(m, frame.n);
    // Show whichever face looks at the camera. On this strip they are the same face.
    if (n[0] * -p[0] + n[1] * -p[1] + n[2] * (CAMERA - p[2]) < 0) n = [-n[0], -n[1], -n[2]];
    const rise = lift[i] * 0.13;
    p = [p[0] + n[0] * rise, p[1] + n[1] * rise, p[2] + n[2] * rise];
    const size = HALF_TILE * (1 + lift[i] * 0.07);
    const c = project(p, zoom);
    const pa = project([p[0] + a[0] * size, p[1] + a[1] * size, p[2] + a[2] * size], zoom);
    const pb = project([p[0] + b[0] * size, p[1] + b[1] * size, p[2] + b[2] * size], zoom);
    const pn = project([p[0] - n[0] * THICK, p[1] - n[1] * THICK, p[2] - n[2] * THICK], zoom);
    const ax = [pa[0] - c[0], pa[1] - c[1]], bx = [pb[0] - c[0], pb[1] - c[1]];
    // Keep the glyph upright: whichever edge runs more sideways becomes "right".
    let r, d;
    if (Math.abs(ax[0]) >= Math.abs(bx[0])) {
      r = ax[0] >= 0 ? ax : [-ax[0], -ax[1]];
      d = bx[1] >= 0 ? bx : [-bx[0], -bx[1]];
    } else {
      r = bx[0] >= 0 ? bx : [-bx[0], -bx[1]];
      d = ax[1] >= 0 ? ax : [-ax[0], -ax[1]];
    }
    const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    return { c, r, d, slab: [pn[0] - c[0], pn[1] - c[1]], z: p[2], shade: 0.6 + 0.4 * lit };
  }

  function draw() {
    if (!ctx) return;
    const k = ratio();
    const zoom = 0.88 + 0.12 * easeOut(intro);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // a soft shadow on the ground under the loop
    const ground = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    ground.addColorStop(0, colors.light ? "rgba(19, 24, 52, 0.16)" : "rgba(3, 5, 16, 0.5)");
    ground.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.setTransform(k * radius * 1.32 * zoom, 0, 0, k * radius * 0.2 * zoom, k * cx, k * (cy + radius * 1.1 * zoom));
    ctx.fillStyle = ground;
    ctx.fillRect(-1, -1, 2, 2);

    const m = matrix();
    for (let i = 0; i < SLOTS; i++) poses[i] = poseOf(i, m, zoom);
    order.sort((a, b) => poses[a].z - poses[b].z);
    for (const i of order) {
      // On arrival the tiles are laid along the belt one after another.
      const arrived = clamp(intro * 1.7 - (i / SLOTS) * 0.7, 0, 1);
      if (arrived > 0) drawTile(ctx, k, poses[i], tools[i] || null, dim[i] * arrived, flash[i]);
    }

    // motes: small lights that run the centre line and never leave it
    ctx.setTransform(k, 0, 0, k, 0, 0);
    for (let j = 0; j < MOTES; j++) {
      for (let tail = 4; tail >= 0; tail--) {
        const u = clock * 0.62 + (j * TAU) / MOTES - tail * 0.045;
        const frame = frameAt(u, 0);
        const p = toWorld(m, frame.p);
        const [x, y] = project(p, zoom);
        const size = (0.03 * radius * CAMERA) / (CAMERA - p[2]);
        ctx.globalAlpha = (tail ? 0.34 - tail * 0.07 : 1) * easeOut(intro) * (matches ? 0.35 : 1);
        ctx.beginPath();
        ctx.arc(x, y, size * (tail ? 0.8 : 1), 0, TAU);
        ctx.fillStyle = colors.mote;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function step(dt) {
    intro = Math.min(1, intro + dt / 1.2);
    clock += dt;
    if (!drag) {
      if (phiTarget !== null) {
        phi += (phiTarget - phi) * Math.min(1, dt * 4.5);
        speed = 0;
      } else if (!reduce.matches && !focused) {
        speed += (IDLE - speed) * Math.min(1, dt * 1.5);
        phi += speed * dt;
      }
    }
    // The loop tips forward and turns a little as the page scrolls past it.
    const away = clamp(window.scrollY / 520, 0, 1);
    yaw += (yawTarget + away * 0.45 - yaw) * Math.min(1, dt * 3.5);
    pitch += (pitchTarget + away * 0.1 - pitch) * Math.min(1, dt * 3.5);
    for (let i = 0; i < SLOTS; i++) {
      const tool = tools[i];
      const hit = focused ? front === i : matches ? !!tool && matches.has(tool.id) : hover === i;
      lift[i] += ((hit ? 1 : 0) - lift[i]) * Math.min(1, dt * 9);
      dim[i] += ((matches && !hit ? 0.16 : 1) - dim[i]) * Math.min(1, dt * 8);
      if (flash[i] > 0) flash[i] = Math.max(0, flash[i] - dt * 2.2);
    }
  }

  function frame(now) {
    raf = 0;
    step(Math.min(0.05, (now - last) / 1000));
    last = now;
    draw();
    if (focused) showTip(front);
    play();
  }
  function play() {
    if (raf || !canvas || !onScreen || document.hidden || reduce.matches) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  // With reduced motion the belt is a still picture that updates in one step.
  function settle() {
    if (!canvas) return;
    if (!reduce.matches) return play();
    intro = 1;
    for (let i = 0; i < 40; i++) step(0.05);
    draw();
  }

  function resize() {
    if (!stage) return;
    const k = ratio();
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * k);
    canvas.height = Math.round(height * k);
    radius = Math.min(width / 2.75, height / 2.3);
    cx = width / 2;
    cy = height * 0.455;
    draw();
  }

  function slotAt(x, y) {
    for (let j = SLOTS - 1; j >= 0; j--) {
      const i = order[j];
      const pose = poses[i];
      if (!pose) continue;
      const { c, r, d } = pose;
      const det = r[0] * d[1] - r[1] * d[0];
      if (Math.abs(det) < 1e-6) continue;
      const px = x - c[0], py = y - c[1];
      const s = (px * d[1] - py * d[0]) / det;
      const t = (py * r[0] - px * r[1]) / det;
      if (Math.abs(s) <= 1.1 && Math.abs(t) <= 1.1) return i;
    }
    return -1;
  }
  function showTip(i) {
    if (i < 0 || !poses[i]) return tip.classList.remove("is-on");
    const { c, r, d } = poses[i];
    tip.textContent = tools[i] ? tools[i].name : "Coming soon";
    tip.style.transform = `translate(${c[0]}px, ${c[1] - Math.abs(r[1]) - Math.abs(d[1]) - 12}px) translate(-50%, -100%)`;
    tip.classList.add("is-on");
  }
  function local(e) {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top, box];
  }
  function openSlot(slot) {
    const box = canvas.getBoundingClientRect();
    const { c, r, d } = poses[slot];
    const hw = Math.abs(r[0]) + Math.abs(d[0]), hh = Math.abs(r[1]) + Math.abs(d[1]);
    onOpen(tools[slot] ? tools[slot].id : "soon", {
      left: box.left + c[0] - hw, top: box.top + c[1] - hh, width: hw * 2, height: hh * 2,
    });
  }
  function selectFront(i) {
    front = (i + SLOTS) % SLOTS;
    phiTarget = -front + (SLOTS / 2) * Math.round((phi + front) / (SLOTS / 2));
    const tool = tools[front];
    live.textContent = tool ? `${tool.name}, ${tool.category}` : "Coming soon";
    if (reduce.matches) {
      phi = phiTarget;
      phiTarget = null;
      lift.fill(0);
      lift[front] = 1;
      draw();
      showTip(front);
    } else play();
  }
  function onFocus() {
    focused = true;
    speed = 0;
    front = order[order.length - 1];
    selectFront(front);
  }
  function onBlur() {
    focused = false;
    phiTarget = null;
    tip.classList.remove("is-on");
    settle();
  }
  function onKey(e) {
    if (e.key === "ArrowRight") selectFront(front + 1);
    else if (e.key === "ArrowLeft") selectFront(front - 1);
    else if (e.key === "Home") selectFront(0);
    else if (e.key === "End") selectFront(tools.length - 1);
    else if (e.key === "Enter" || e.key === " ") openSlot(front);
    else return;
    e.preventDefault();
  }
  function onMove(e) {
    const [x, y] = local(e);
    if (drag) {
      const now = performance.now();
      const dx = e.clientX - drag.x;
      const turn = dx / (radius * 0.38);
      phi += turn;
      phiTarget = null;
      drag.speed = lerp(drag.speed, turn / Math.max(0.008, (now - drag.at) / 1000), 0.5);
      drag.x = e.clientX;
      drag.at = now;
      drag.moved += Math.abs(dx);
      if (reduce.matches) draw();
      return;
    }
    if (e.pointerType === "touch") return;
    hover = slotAt(x, y);
    canvas.classList.toggle("is-over", hover >= 0);
    showTip(hover);
    yawTarget = (x / width - 0.5) * 0.3;
    pitchTarget = (y / height - 0.5) * 0.12;
    settle();
  }
  function onDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const [x, y] = local(e);
    drag = { x: e.clientX, at: performance.now(), began: performance.now(), moved: 0, speed: 0, slot: slotAt(x, y) };
    canvas.classList.add("is-dragging");
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {}
  }
  function onUp(e) {
    if (!drag) return;
    const tapped = drag.moved < 8 && performance.now() - drag.began < 600 && drag.slot >= 0;
    const slot = drag.slot;
    speed = clamp(drag.speed, -26, 26);
    drag = null;
    canvas.classList.remove("is-dragging");
    if (tapped && e.type === "pointerup") {
      openSlot(slot);
    }
  }
  function onLeave() {
    hover = -1;
    yawTarget = pitchTarget = 0;
    canvas?.classList.remove("is-over");
    if (focused) showTip(front);
    else tip?.classList.remove("is-on");
    settle();
  }

  function mountBelt(el) {
    if (stage === el) return;
    unmountBelt();
    stage = el;
    stage.setAttribute("tabindex", "0");
    stage.setAttribute("role", "group");
    stage.setAttribute("aria-roledescription", "carousel");
    stage.setAttribute("aria-label", "Tool belt. Use left and right arrow keys to choose a tool, Enter to open it.");
    canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    tip = document.createElement("span");
    tip.className = "belt-tip";
    tip.setAttribute("aria-hidden", "true");
    live = document.createElement("span");
    live.className = "belt-live";
    live.setAttribute("aria-live", "polite");
    stage.prepend(canvas, tip, live);
    ctx = canvas.getContext("2d");
    intro = reduce.matches ? 1 : 0;
    yaw = reduce.matches ? 0 : -0.75;
    speed = IDLE;
    onScreen = true;
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    stage.addEventListener("focus", onFocus);
    stage.addEventListener("blur", onBlur);
    stage.addEventListener("keydown", onKey);
    sizer = new ResizeObserver(resize);
    sizer.observe(stage);
    watcher = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      play();
    });
    watcher.observe(stage);
    resize();
    settle();
  }
  function unmountBelt() {
    cancelAnimationFrame(raf);
    raf = 0;
    sizer?.disconnect();
    watcher?.disconnect();
    dealer.disconnect();
    canvas?.removeEventListener("pointermove", onMove);
    canvas?.removeEventListener("pointerdown", onDown);
    canvas?.removeEventListener("pointerup", onUp);
    canvas?.removeEventListener("pointercancel", onUp);
    canvas?.removeEventListener("pointerleave", onLeave);
    stage?.removeEventListener("focus", onFocus);
    stage?.removeEventListener("blur", onBlur);
    stage?.removeEventListener("keydown", onKey);
    for (const attr of ["tabindex", "role", "aria-roledescription", "aria-label"]) stage?.removeAttribute(attr);
    canvas?.remove();
    tip?.remove();
    live?.remove();
    stage = canvas = ctx = tip = live = null;
    matches = null;
    phiTarget = null;
    drag = null;
    hover = -1;
    focused = false;
  }
  function setQuery(ids) {
    matches = ids || null;
    phiTarget = null;
    if (matches) {
      // Bring the middle match round to the front of the loop, the short way.
      const found = tools.map((tool, i) => (matches.has(tool.id) ? i : -1)).filter((i) => i >= 0);
      if (found.length) {
        const middle = found[found.length >> 1];
        phiTarget = -middle + (SLOTS / 2) * Math.round((phi + middle) / (SLOTS / 2));
      }
    }
    settle();
  }
  document.addEventListener("visibilitychange", play);

  // ── Flights ───────────────────────────────────────────────────────────────
  const layer = document.createElement("canvas");
  layer.className = "flight-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const sky = layer.getContext("2d");
  const flights = [];
  let flightRaf = 0, nextLaunch = 0;

  function sizeLayer() {
    const k = ratio();
    layer.width = Math.round(innerWidth * k);
    layer.height = Math.round(innerHeight * k);
  }
  addEventListener("resize", () => flights.length && sizeLayer());

  function beltPose(i) {
    if (!canvas || !onScreen || !poses[i]) return null;
    const box = canvas.getBoundingClientRect();
    if (box.bottom < box.height * 0.35 || box.top > innerHeight - box.height * 0.35) return null;
    const pose = poses[i];
    return { c: [box.left + pose.c[0], box.top + pose.c[1]], r: pose.r, d: pose.d, slab: pose.slab, shade: pose.shade };
  }
  const rectPose = (box) => ({
    c: [box.left + box.width / 2, box.top + box.height / 2],
    r: [box.width / 2, 0],
    d: [0, box.height / 2],
    slab: [0, box.height * 0.07],
    shade: 1,
  });
  function reveal(el, how) {
    el.classList.remove("tile--await");
    if (how) {
      el.classList.add(how);
      setTimeout(() => el.classList.remove(how), 600);
    }
  }
  function launch(tool, from, el, delay = 0) {
    const to = rectPose(el.getBoundingClientRect());
    const distance = Math.hypot(to.c[0] - from.c[0], to.c[1] - from.c[1]);
    el.classList.add("tile--await");
    flights.push({ tool, from, el, start: performance.now() + delay, time: 520 + Math.min(380, distance * 0.4), distance });
    if (!flightRaf) {
      sizeLayer();
      flightRaf = requestAnimationFrame(flyFrame);
    }
  }
  function flightPose(flight, t) {
    const from = flight.from;
    const to = rectPose(flight.el.getBoundingClientRect());
    const e = easeInOut(t), q = 1 - e;
    // The path arcs up over both ends, and the tile swells as if it passed close by.
    const mx = (from.c[0] + to.c[0]) / 2;
    const my = Math.min(from.c[1], to.c[1]) - 40 - flight.distance * 0.14;
    const swell = 1 + 0.5 * Math.sin(Math.PI * e);
    const flip = Math.max(0.08, Math.abs(Math.cos(e * TAU))); // one full turn in the air
    return {
      c: [q * q * from.c[0] + 2 * q * e * mx + e * e * to.c[0], q * q * from.c[1] + 2 * q * e * my + e * e * to.c[1]],
      r: [lerp(from.r[0], to.r[0], e) * swell * flip, lerp(from.r[1], to.r[1], e) * swell * flip],
      d: [lerp(from.d[0], to.d[0], e) * swell, lerp(from.d[1], to.d[1], e) * swell],
      slab: [lerp(from.slab[0], to.slab[0], e), lerp(from.slab[1], to.slab[1], e) + 10 * Math.sin(Math.PI * e)],
      shade: lerp(from.shade, 1, e),
    };
  }
  function flyFrame(now) {
    flightRaf = 0;
    const k = ratio();
    sky.setTransform(1, 0, 0, 1, 0, 0);
    sky.globalAlpha = 1;
    sky.clearRect(0, 0, layer.width, layer.height);
    for (let j = flights.length - 1; j >= 0; j--) {
      const flight = flights[j];
      const t = (now - flight.start) / flight.time;
      if (!flight.el.isConnected || flight.el.closest("[hidden]")) {
        reveal(flight.el);
        flights.splice(j, 1);
      } else if (t >= 1) {
        reveal(flight.el, "tile--landed");
        flights.splice(j, 1);
      } else if (t >= 0) drawTile(sky, k, flightPose(flight, t), flight.tool);
    }
    if (flights.length) flightRaf = requestAnimationFrame(flyFrame);
    else sky.clearRect(0, 0, layer.width, layer.height);
  }

  // When a card scrolls into view, a copy of its tile leaves the belt and lands
  // on it. If the belt is off screen, nothing happens: the tile is already there.
  const dealer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        dealer.unobserve(el);
        const i = index.get(el.dataset.tile);
        const from = i === undefined ? null : beltPose(i);
        if (!from) {
          if (el.classList.contains("tile--await")) reveal(el, "tile--pop");
          continue;
        }
        const now = performance.now();
        const start = Math.max(now, nextLaunch);
        nextLaunch = start + 30;
        flash[i] = 1;
        launch(tools[i], from, el, start - now);
      }
    },
    { rootMargin: "0px 0px -16px 0px" },
  );

  return {
    mountBelt,
    unmountBelt,
    setQuery,
    deal(el) {
      if (reduce.matches) return reveal(el);
      dealer.observe(el);
    },
    flyFromRect(id, box, el) {
      const i = index.get(id);
      if (i === undefined || reduce.matches) return reveal(el);
      launch(tools[i], rectPose(box), el);
    },
    refreshTheme() {
      colors = readColors();
      draw();
    },
  };
}
