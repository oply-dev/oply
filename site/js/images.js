import { $, esc, download, fmt, copyButton, clamp } from "./common.js";
const imgcompress = {
  id: "imgcompress",
  name: "Image compressor & resizer",
  desc: "Resize, compress, or convert an image in your browser.",
  category: "Images",
  icon: "▧",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="img-file">Choose an image</label><input id="img-file" type="file" accept="image/*"></div><div class="grid-three"><div class="field"><label for="img-format">Output format</label><select id="img-format"><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div><div class="field"><label for="img-maxw">Maximum width (px)</label><input id="img-maxw" type="number" min="1" placeholder="Original"></div><div class="field"><label for="img-maxh">Maximum height (px)</label><input id="img-maxh" type="number" min="1" placeholder="Original"></div></div><div class="field"><label for="img-quality">Quality: <span id="img-quality-value">85%</span></label><input id="img-quality" type="range" min="1" max="100" value="85"><span class="hint">Quality applies to JPEG and WebP. Aspect ratio is preserved.</span></div><div id="img-info" class="notice">Choose an image to see its preview and size.</div><div><img id="img-preview" class="preview-image" alt="Converted image preview" hidden></div><div><button id="img-download" class="button primary" disabled>Download image</button></div><div id="img-error" class="error" role="status"></div></div>`;
    let bitmap = null,
      file = null,
      blob = null,
      url = "",
      token = 0;
    async function convert() {
      if (!bitmap) return;
      const turn = ++token;
      try {
        let mw = Number($(root, "#img-maxw").value) || bitmap.width,
          mh = Number($(root, "#img-maxh").value) || bitmap.height,
          scale = Math.min(1, mw / bitmap.width, mh / bitmap.height);
        let c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bitmap.width * scale));
        c.height = Math.max(1, Math.round(bitmap.height * scale));
        let ctx = c.getContext("2d");
        if ($(root, "#img-format").value === "image/jpeg") {
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, c.width, c.height);
        }
        ctx.drawImage(bitmap, 0, 0, c.width, c.height);
        let type = $(root, "#img-format").value;
        let result = await new Promise((resolve) =>
          c.toBlob(resolve, type, Number($(root, "#img-quality").value) / 100),
        );
        if (!result) throw Error("Could not create image");
        if (turn !== token) return;
        blob = result;
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        let preview = $(root, "#img-preview");
        preview.src = url;
        preview.hidden = false;
        $(root, "#img-info").textContent =
          `${bitmap.width} × ${bitmap.height} · ${fmt(file.size)} before → ${c.width} × ${c.height} · ${fmt(blob.size)} after`;
        $(root, "#img-download").disabled = false;
        $(root, "#img-error").textContent = "";
      } catch (e) {
        $(root, "#img-error").textContent = "Could not convert this image.";
      }
    }
    $(root, "#img-file").onchange = async (e) => {
      file = e.target.files[0];
      if (bitmap) bitmap.close();
      bitmap = null;
      blob = null;
      $(root, "#img-download").disabled = true;
      $(root, "#img-preview").hidden = true;
      if (!file) return;
      try {
        bitmap = await createImageBitmap(file);
        convert();
      } catch (err) {
        $(root, "#img-error").textContent = "Please choose a supported image.";
      }
    };
    ["#img-format", "#img-maxw", "#img-maxh", "#img-quality"].forEach((sel) =>
      $(root, sel).addEventListener("input", () => {
        $(root, "#img-quality-value").textContent =
          $(root, "#img-quality").value + "%";
        convert();
      }),
    );
    $(root, "#img-download").onclick = () => {
      if (blob) {
        let ext =
          { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[
            blob.type
          ] || "png";
        download(blob, `${file.name.replace(/\.[^.]+$/, "")}-oply.${ext}`);
      }
    };
    return () => {
      if (bitmap) bitmap.close();
      if (url) URL.revokeObjectURL(url);
    };
  },
};
const whiteboard = {
  id: "whiteboard",
  name: "Simple whiteboard",
  desc: "Sketch, erase, and save a little space for ideas.",
  category: "Images",
  icon: "✎",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="row"><div class="button-group"><button id="wb-pen" class="button primary" aria-pressed="true">Pen</button><button id="wb-eraser" class="button" aria-pressed="false">Eraser</button></div><div class="field"><label for="wb-color">Color</label><input type="color" id="wb-color" value="#1e5948"></div><div class="field grow"><label for="wb-size">Size: <span id="wb-size-value">4</span> px</label><input type="range" id="wb-size" min="1" max="50" value="4"></div></div><div class="canvas-wrap"><canvas id="wb-canvas" class="drawing-canvas" width="1000" height="600" aria-label="Whiteboard drawing area"></canvas></div><div class="button-group"><button id="wb-undo" class="button">Undo</button><button id="wb-clear" class="button">Clear</button><button id="wb-export" class="button primary">Export PNG</button></div><p class="hint">Draw with a mouse, stylus, or touch. Undo restores the previous stroke.</p></div>`;
    let canvas = $(root, "#wb-canvas"),
      ctx = canvas.getContext("2d", { willReadFrequently: true }),
      history = [],
      drawing = false,
      erase = false;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    function saveState() {
      history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (history.length > 25) history.shift();
    }
    function pos(e) {
      let rect = canvas.getBoundingClientRect();
      return [
        ((e.clientX - rect.left) * canvas.width) / rect.width,
        ((e.clientY - rect.top) * canvas.height) / rect.height,
      ];
    }
    canvas.onpointerdown = (e) => {
      e.preventDefault();
      saveState();
      drawing = true;
      canvas.setPointerCapture(e.pointerId);
      let [x, y] = pos(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.01, y + 0.01);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth =
        (Number($(root, "#wb-size").value) * canvas.width) /
        canvas.getBoundingClientRect().width;
      ctx.strokeStyle = erase ? "#ffffff" : $(root, "#wb-color").value;
      ctx.stroke();
    };
    canvas.onpointermove = (e) => {
      if (!drawing) return;
      let [x, y] = pos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      drawing = false;
      ctx.closePath();
    };
    function mode(v) {
      erase = v;
      $(root, "#wb-pen").classList.toggle("primary", !v);
      $(root, "#wb-eraser").classList.toggle("primary", v);
      $(root, "#wb-pen").setAttribute("aria-pressed", String(!v));
      $(root, "#wb-eraser").setAttribute("aria-pressed", String(v));
    }
    $(root, "#wb-pen").onclick = () => mode(false);
    $(root, "#wb-eraser").onclick = () => mode(true);
    $(root, "#wb-size").oninput = (e) =>
      ($(root, "#wb-size-value").textContent = e.target.value);
    $(root, "#wb-undo").onclick = () => {
      let last = history.pop();
      if (last) ctx.putImageData(last, 0, 0);
    };
    $(root, "#wb-clear").onclick = () => {
      saveState();
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    };
    $(root, "#wb-export").onclick = () =>
      canvas.toBlob((b) => download(b, "oply-whiteboard.png"), "image/png");
  },
};
function rgbToHsl([r, g, b]) {
  r /= 255;
  g /= 255;
  b /= 255;
  let max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min,
    l = (max + min) / 2,
    h = 0,
    s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, s * 100, l * 100];
}
function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s / 100, 0, 1);
  l = clamp(l / 100, 0, 1);
  let c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = l - c / 2;
  let [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255));
}
function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s / 100, 0, 1);
  v = clamp(v / 100, 0, 1);
  let c = v * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = v - c;
  let a =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return a.map((n) => Math.round((n + m) * 255));
}
const colorpicker = {
  id: "colorpicker",
  name: "Color picker & converter",
  desc: "Explore color values, contrast, and matching shades.",
  category: "Images",
  icon: "◒",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="row"><div class="field"><label for="color-native">Pick a color</label><input id="color-native" type="color" value="#3a8067"></div><button id="color-eye" class="button" hidden>Pick from screen</button></div><div class="grid-two">${["hex", "rgb", "hsl", "hsv", "cmyk"].map((n) => `<div class="field"><div class="output-head"><label for="color-${n}">${n.toUpperCase()}</label>${copyButton("color-" + n)}</div><input id="color-${n}" class="mono" spellcheck="false"></div>`).join("")}</div><div id="color-error" class="error" role="status"></div><div><h2 class="sub">Contrast ratio</h2><div id="color-contrast" class="metric-grid"></div></div><div><h2 class="sub">Shade palette</h2><div id="color-shades" class="swatch-row"></div></div><p class="hint">Edit any value to convert it. Contrast is measured against white and black.</p></div>`;
    let eye = $(root, "#color-eye");
    eye.hidden = !("EyeDropper" in window);
    eye.onclick = async () => {
      try {
        let result = await new EyeDropper().open();
        apply(parseHex(result.sRGBHex));
      } catch (e) {}
    };
    function parseHex(s) {
      s = s.trim().replace(/^#/, "");
      if (/^[a-f\d]{3}$/i.test(s))
        s = s
          .split("")
          .map((x) => x + x)
          .join("");
      return /^[a-f\d]{6}$/i.test(s)
        ? s.match(/../g).map((x) => parseInt(x, 16))
        : null;
    }
    function values(s) {
      return (s.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    }
    function apply(rgb, skip = "") {
      if (!rgb) return;
      rgb = rgb.map((x) => Math.round(clamp(x, 0, 255)));
      let hex = "#" + rgb.map((x) => x.toString(16).padStart(2, "0")).join(""),
        [h, s, l] = rgbToHsl(rgb),
        max = Math.max(...rgb) / 255,
        min = Math.min(...rgb) / 255,
        v = max,
        sv = max ? (max - min) / max : 0,
        k = 1 - max,
        c = k === 1 ? 0 : (1 - rgb[0] / 255 - k) / (1 - k),
        m = k === 1 ? 0 : (1 - rgb[1] / 255 - k) / (1 - k),
        y = k === 1 ? 0 : (1 - rgb[2] / 255 - k) / (1 - k);
      let vals = {
        hex,
        rgb: `rgb(${rgb.join(", ")})`,
        hsl: `hsl(${Math.round(h)}, ${Math.round(s)}%, ${Math.round(l)}%)`,
        hsv: `hsv(${Math.round(h)}, ${Math.round(sv * 100)}%, ${Math.round(v * 100)}%)`,
        cmyk: `cmyk(${Math.round(c * 100)}%, ${Math.round(m * 100)}%, ${Math.round(y * 100)}%, ${Math.round(k * 100)}%)`,
      };
      for (let key in vals)
        if (key !== skip) $(root, "#color-" + key).value = vals[key];
      $(root, "#color-native").value = hex;
      let lum = rgb
        .map((x) => {
          x /= 255;
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        })
        .reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
      $(root, "#color-contrast").innerHTML =
        `<div class="metric"><span>Against white</span><strong>${(1.05 / (lum + 0.05)).toFixed(2)} : 1</strong></div><div class="metric"><span>Against black</span><strong>${((lum + 0.05) / 0.05).toFixed(2)} : 1</strong></div>`;
      $(root, "#color-shades").innerHTML = [15, 25, 35, 45, 55, 65, 75, 85, 95]
        .map((light) => {
          let shade = hslToRgb(h, s, light),
            code =
              "#" + shade.map((x) => x.toString(16).padStart(2, "0")).join("");
          // Label in whichever of white or black reads better on this shade.
          const shadeLum = shade
            .map((x) => {
              x /= 255;
              return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
            })
            .reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
          const ink =
            1.05 / (shadeLum + 0.05) >= (shadeLum + 0.05) / 0.05 ? "#fff" : "#000";
          return `<div class="swatch" style="background:${code};color:${ink}">${code}</div>`;
        })
        .join("");
      $(root, "#color-error").textContent = "";
    }
    $(root, "#color-native").oninput = (e) => apply(parseHex(e.target.value));
    ["hex", "rgb", "hsl", "hsv", "cmyk"].forEach((key) =>
      $(root, "#color-" + key).addEventListener("input", (e) => {
        let a = values(e.target.value),
          rgb = null;
        if (key === "hex") rgb = parseHex(e.target.value);
        if (key === "rgb" && a.length === 3) rgb = a;
        if (key === "hsl" && a.length === 3) rgb = hslToRgb(...a);
        if (key === "hsv" && a.length === 3) rgb = hsvToRgb(...a);
        if (key === "cmyk" && a.length === 4)
          rgb = a
            .slice(0, 3)
            .map(
              (x) =>
                255 *
                (1 - clamp(x, 0, 100) / 100) *
                (1 - clamp(a[3], 0, 100) / 100),
            );
        if (rgb) apply(rgb, key);
        else
          $(root, "#color-error").textContent = "Enter a complete color value.";
      }),
    );
    apply([58, 128, 103]);
  },
};
export const imageTools = [imgcompress, whiteboard, colorpicker];
