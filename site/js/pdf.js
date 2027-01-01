import { $, esc, fmt, loadScript, download, copyButton, io, pane, save, get } from "./common.js";
const lib = () => loadScript("vendor/pdf-lib.min.js", "PDFLib");
const COMPRESS_PRESETS = { light: [0.85, 2400], balanced: [0.7, 1600], strong: [0.5, 1200] };
// Re-encodes plain RGB/Gray JPEG images; text, vectors and other images are left as they are.
// shortcut: runs on the main thread, move to a Worker with OffscreenCanvas if large files stall the UI.
async function compressPdf(bytes, [quality, max]) {
  const { PDFDocument, PDFName, PDFNumber, PDFRawStream } = await lib();
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const name = (dict, key) => dict.get(PDFName.of(key))?.toString();
  for (const [ref, obj] of pdf.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (name(d, "Subtype") !== "/Image" || name(d, "Filter") !== "/DCTDecode") continue;
    if (!["/DeviceRGB", "/DeviceGray"].includes(name(d, "ColorSpace"))) continue;
    if (["SMask", "Mask", "Decode", "ImageMask"].some((k) => d.has(PDFName.of(k)))) continue;
    let bitmap;
    try {
      // PDF viewers ignore EXIF orientation, so keep the stored pixel order.
      bitmap = await createImageBitmap(new Blob([obj.contents], { type: "image/jpeg" }), { imageOrientation: "none" });
    } catch { continue; }
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (!blob || blob.size >= obj.contents.length) continue;
    const dict = d.clone(pdf.context);
    dict.set(PDFName.of("Width"), PDFNumber.of(canvas.width));
    dict.set(PDFName.of("Height"), PDFNumber.of(canvas.height));
    dict.set(PDFName.of("ColorSpace"), PDFName.of("DeviceRGB")); // canvas always writes RGB JPEGs
    dict.set(PDFName.of("BitsPerComponent"), PDFNumber.of(8));
    dict.delete(PDFName.of("DecodeParms"));
    pdf.context.assign(ref, PDFRawStream.of(dict, new Uint8Array(await blob.arrayBuffer())));
  }
  return { bytes: await pdf.save({ useObjectStreams: true }), pages: pdf.getPageCount() };
}
const pdfcompress = {
  id: "pdfcompress",
  name: "Compress PDF",
  desc: "Shrink a PDF by recompressing its photos, without uploading it.",
  category: "PDF",
  icon: "▧",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="pdfcompress-file">Choose a PDF</label><input id="pdfcompress-file" type="file" accept="application/pdf,.pdf"></div><div class="field"><label for="pdfcompress-preset">Compression</label><select id="pdfcompress-preset"><option value="light">Light (best quality)</option><option value="balanced" selected>Balanced</option><option value="strong">Strong (smallest file)</option></select></div><div><button id="pdfcompress-run" class="button primary">Compress PDF</button></div><div id="pdfcompress-result" class="notice" role="status">Choose a PDF to get started.</div><p class="hint">Only JPEG photos are recompressed. Text stays text and pages are unchanged.</p><div id="pdfcompress-error" class="error" role="status"></div></div>`;
    const run = $(root, "#pdfcompress-run"), result = $(root, "#pdfcompress-result"), error = $(root, "#pdfcompress-error");
    run.onclick = async () => {
      const file = $(root, "#pdfcompress-file").files[0];
      if (!file) { error.textContent = "Choose a PDF first."; return; }
      run.disabled = true; error.textContent = ""; result.textContent = "Compressing PDF…";
      const base = file.name.replace(/\.pdf$/i, "");
      try {
        const original = new Uint8Array(await file.arrayBuffer());
        const { bytes, pages } = await compressPdf(original, COMPRESS_PRESETS[$(root, "#pdfcompress-preset").value]);
        if (bytes.length >= original.length) {
          result.innerHTML = `This PDF could not be made smaller (${fmt(original.length)}). <button class="button small" id="pdfcompress-download">Download original</button>`;
          $(root, "#pdfcompress-download").onclick = () => download(original, file.name, "application/pdf");
        } else {
          const saved = Math.round((1 - bytes.length / original.length) * 100);
          result.innerHTML = `${fmt(original.length)} → ${fmt(bytes.length)} (${saved}% smaller, ${pages} page${pages === 1 ? "" : "s"}). <button class="button small" id="pdfcompress-download">Download compressed PDF</button>`;
          $(root, "#pdfcompress-download").onclick = () => download(bytes, `${base}-compressed.pdf`, "application/pdf");
        }
      } catch (e) {
        result.textContent = "No PDF created.";
        error.textContent = /encrypt/i.test(e.message || "") ? "This PDF is encrypted. Use the Unlock PDF tool first." : "Could not read this PDF. Check that it is valid.";
      } finally {
        run.disabled = false;
      }
    };
  },
};
const pdfunlock = {
  id: "pdfunlock",
  name: "Unlock PDF",
  desc: "Remove a PDF password or restrictions using a password you know.",
  category: "PDF",
  icon: "▧",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="pdfunlock-file">Choose a PDF</label><input id="pdfunlock-file" type="file" accept="application/pdf,.pdf"></div><div class="field"><label for="pdfunlock-password">Password (leave blank if the PDF opens without one)</label><input id="pdfunlock-password" type="password" autocomplete="off"></div><div><button id="pdfunlock-run" class="button primary">Unlock</button></div><div id="pdfunlock-result" class="notice" role="status">Choose a PDF to get started.</div><div id="pdfunlock-error" class="error" role="status"></div></div>`;
    $(root, "#pdfunlock-run").onclick = async () => {
      const file = $(root, "#pdfunlock-file").files[0];
      const password = $(root, "#pdfunlock-password");
      if (!file) {
        password.value = "";
        $(root, "#pdfunlock-error").textContent = "Choose a PDF first.";
        return;
      }
      const button = $(root, "#pdfunlock-run");
      button.disabled = true;
      $(root, "#pdfunlock-error").textContent = "";
      $(root, "#pdfunlock-result").textContent = "Unlocking PDF…";
      let qpdf;
      try {
        const { createQpdf } = await import("../vendor/qpdf/index.js");
        qpdf = await createQpdf();
        const result = await qpdf.decrypt(await file.arrayBuffer(), { password: password.value });
        download(result.output, `${file.name.replace(/\.pdf$/i, "")}-unlocked.pdf`, "application/pdf");
        $(root, "#pdfunlock-result").textContent = "Unlocked PDF downloaded.";
      } catch (e) {
        $(root, "#pdfunlock-result").textContent = "No PDF created.";
        $(root, "#pdfunlock-error").textContent = e.code === "INVALID_PASSWORD"
          ? "Incorrect password. Please try again."
          : "Could not unlock this PDF. Check that the file is valid and try again.";
      } finally {
        password.value = "";
        if (qpdf) qpdf.terminate();
        button.disabled = false;
      }
    };
  },
};
const pdfmeta = {
  id: "pdfmeta",
  name: "PDF metadata remover",
  desc: "Inspect and remove PDF metadata before sharing.",
  category: "PDF",
  icon: "▧",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="pdfmeta-file">Choose a PDF</label><input id="pdfmeta-file" type="file" accept="application/pdf,.pdf"></div><div class="output-head"><strong>Metadata</strong></div><div class="table-scroll"><table class="data-table"><tbody id="pdfmeta-output" role="status"><tr><td>Choose a PDF to inspect its metadata.</td></tr></tbody></table></div><div><button id="pdfmeta-run" class="button primary" disabled>Remove metadata</button></div><div id="pdfmeta-result" role="status"></div><p class="hint">Visible page text and EXIF inside embedded images are not changed.</p><div id="pdfmeta-error" class="error" role="status"></div></div>`;
    let file, pdf, sequence = 0;
    const output = $(root, "#pdfmeta-output"), run = $(root, "#pdfmeta-run"), error = $(root, "#pdfmeta-error"), result = $(root, "#pdfmeta-result");
    $(root, "#pdfmeta-file").onchange = async (e) => {
      const current = ++sequence;
      file = e.target.files[0]; pdf = null; run.disabled = true; error.textContent = ""; result.textContent = "";
      output.innerHTML = "<tr><td>Choose a PDF to inspect its metadata.</td></tr>";
      if (!file) return;
      try {
        const { PDFDocument, PDFName } = await lib();
        const loaded = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
        if (current !== sequence) return;
        pdf = loaded;
        const fields = [["Title", pdf.getTitle()], ["Author", pdf.getAuthor()], ["Subject", pdf.getSubject()], ["Keywords", pdf.getKeywords()], ["Creator", pdf.getCreator()], ["Producer", pdf.getProducer()], ["CreationDate", pdf.getCreationDate()], ["ModDate", pdf.getModificationDate()]];
        const found = fields.filter(([, value]) => value !== undefined && value !== null && value !== "");
        const xmp = pdf.catalog.has(PDFName.of("Metadata"));
        output.innerHTML = (found.length || xmp ? found.map(([key, value]) => `<tr><th scope="row">${esc(key)}</th><td>${esc(String(value))}</td></tr>`).join("") : '<tr><td>No metadata found.</td></tr>') + `<tr><th scope="row">XMP metadata</th><td>${xmp ? "Present" : "Not present"}</td></tr>`;
        run.disabled = false;
      } catch (e) {
        if (current !== sequence) return;
        output.innerHTML = "<tr><td>Could not inspect this PDF.</td></tr>";
        error.textContent = /encrypt/i.test(e.message || "") ? "This PDF is encrypted. Use the Unlock PDF tool first." : "Could not read this PDF. Check that it is valid.";
      }
    };
    run.onclick = async () => {
      if (!pdf || !file) return;
      const current = sequence, source = pdf, name = file.name;
      run.disabled = true; error.textContent = ""; result.textContent = "Removing metadata…";
      try {
        const { PDFDocument, PDFName, PDFRef } = await lib();
        const info = source.context.trailerInfo.Info, metadata = source.catalog.get(PDFName.of("Metadata"));
        if (info instanceof PDFRef) source.context.delete(info);
        if (metadata instanceof PDFRef) source.context.delete(metadata);
        delete source.context.trailerInfo.Info;
        source.catalog.delete(PDFName.of("Metadata"));
        const bytes = await source.save({ useObjectStreams: true });
        const checked = await PDFDocument.load(bytes, { updateMetadata: false });
        if (checked.context.trailerInfo.Info || checked.catalog.has(PDFName.of("Metadata"))) throw Error("Metadata remains");
        if (current !== sequence) return;
        result.innerHTML = 'Metadata removed. <button class="button small" id="pdfmeta-download">Download cleaned PDF</button>';
        $(root, "#pdfmeta-download").onclick = () => download(bytes, `${name.replace(/\.pdf$/i, "")}-clean.pdf`, "application/pdf");
      } catch (e) {
        if (current !== sequence) return;
        result.textContent = "No PDF created."; error.textContent = "Could not remove metadata from this PDF.";
      } finally {
        if (current === sequence) run.disabled = false;
      }
    };
  },
};
const pdfmerge = {
  id: "pdfmerge",
  name: "PDF merge",
  desc: "Combine multiple PDFs in the order you choose.",
  category: "PDF",
  icon: "▥",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="pdfmerge-files">Choose PDF files</label><input id="pdfmerge-files" type="file" accept="application/pdf,.pdf" multiple></div><div id="pdfmerge-list" class="stack"></div><div><button id="pdfmerge-run" class="button primary">Merge PDFs</button></div><div id="pdfmerge-result" class="notice" role="status">Choose PDFs to get started.</div><div id="pdfmerge-error" class="error" role="status"></div></div>`;
    let files = [];
    function paint() {
      $(root, "#pdfmerge-list").innerHTML = files
        .map(
          (f, i) =>
            `<div class="row"><span class="grow">${esc(f.name)}</span><button class="button small" data-move="up" data-i="${i}" aria-label="Move ${esc(f.name)} up" ${i === 0 ? "disabled" : ""}>↑</button><button class="button small" data-move="down" data-i="${i}" aria-label="Move ${esc(f.name)} down" ${i === files.length - 1 ? "disabled" : ""}>↓</button><button class="button small" data-remove="${i}" aria-label="Remove ${esc(f.name)}">✕</button></div>`,
        )
        .join("");
    }
    $(root, "#pdfmerge-files").onchange = (e) => {
      files = [...e.target.files];
      paint();
    };
    $(root, "#pdfmerge-list").onclick = (e) => {
      let m = e.target.closest("[data-move]"),
        r = e.target.closest("[data-remove]");
      if (r) files.splice(Number(r.dataset.remove), 1);
      if (m) {
        let i = Number(m.dataset.i),
          j = i + (m.dataset.move === "up" ? -1 : 1);
        [files[i], files[j]] = [files[j], files[i]];
      }
      paint();
    };
    $(root, "#pdfmerge-run").onclick = async () => {
      if (!files.length) {
        $(root, "#pdfmerge-error").textContent = "Choose at least one PDF.";
        return;
      }
      const b = $(root, "#pdfmerge-run");
      b.disabled = true;
      $(root, "#pdfmerge-error").textContent = "";
      $(root, "#pdfmerge-result").textContent = "Combining pages…";
      try {
        let { PDFDocument } = await lib(),
          out = await PDFDocument.create(),
          count = 0;
        for (let f of files) {
          let src = await PDFDocument.load(await f.arrayBuffer());
          let pages = await out.copyPages(src, src.getPageIndices());
          pages.forEach((p) => out.addPage(p));
          count += pages.length;
        }
        let bytes = await out.save();
        $(root, "#pdfmerge-result").innerHTML =
          `Merged ${count} page${count === 1 ? "" : "s"} from ${files.length} file${files.length === 1 ? "" : "s"}. <button class="button small" id="pdfmerge-download">Download PDF</button>`;
        $(root, "#pdfmerge-download").onclick = () =>
          download(bytes, "oply-merged.pdf", "application/pdf");
      } catch (e) {
        $(root, "#pdfmerge-result").textContent = "No PDF created.";
        $(root, "#pdfmerge-error").textContent =
          "Could not read a PDF. Check that the files are valid and not password-protected.";
      } finally {
        b.disabled = false;
      }
    };
  },
};
export function parseRanges(text, count) {
  if (!text.trim()) return Array.from({ length: count }, (_, i) => i);
  let out = [],
    seen = new Set();
  for (let part of text.split(",")) {
    let m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw Error("Use ranges like 1-3,5.");
    let a = Number(m[1]),
      b = Number(m[2] || m[1]);
    if (a < 1 || b < a || b > count)
      throw Error(`Pages must be between 1 and ${count}.`);
    for (let i = a; i <= b; i++)
      if (!seen.has(i)) {
        out.push(i - 1);
        seen.add(i);
      }
  }
  return out;
}
const pdfsplit = {
  id: "pdfsplit",
  name: "PDF split & extract",
  desc: "Pick pages from a PDF or split it into single pages.",
  category: "PDF",
  icon: "▤",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="pdfsplit-file">Choose a PDF</label><input type="file" id="pdfsplit-file" accept="application/pdf,.pdf"></div><div class="field"><label for="pdfsplit-ranges">Pages to extract</label><input id="pdfsplit-ranges" placeholder="e.g. 1-3,5 (blank means all)"></div><label class="check"><input type="checkbox" id="pdfsplit-separate"> Create a separate PDF for each selected page</label><div><button id="pdfsplit-run" class="button primary">Extract pages</button></div><div id="pdfsplit-result" class="notice" role="status">Choose a PDF to get started.</div><div id="pdfsplit-error" class="error" role="status"></div></div>`;
    $(root, "#pdfsplit-run").onclick = async () => {
      let file = $(root, "#pdfsplit-file").files[0];
      if (!file) {
        $(root, "#pdfsplit-error").textContent = "Choose a PDF first.";
        return;
      }
      let b = $(root, "#pdfsplit-run");
      b.disabled = true;
      $(root, "#pdfsplit-error").textContent = "";
      $(root, "#pdfsplit-result").textContent = "Extracting pages…";
      try {
        let { PDFDocument } = await lib(),
          src = await PDFDocument.load(await file.arrayBuffer()),
          indices = parseRanges(
            $(root, "#pdfsplit-ranges").value,
            src.getPageCount(),
          ),
          separate = $(root, "#pdfsplit-separate").checked;
        let blobs = [];
        if (separate) {
          for (let i of indices) {
            let out = await PDFDocument.create();
            let [page] = await out.copyPages(src, [i]);
            out.addPage(page);
            blobs.push([await out.save(), `page-${i + 1}.pdf`]);
          }
        } else {
          let out = await PDFDocument.create();
          (await out.copyPages(src, indices)).forEach((p) => out.addPage(p));
          blobs.push([await out.save(), "oply-extracted.pdf"]);
        }
        $(root, "#pdfsplit-result").innerHTML =
          `Extracted ${indices.length} page${indices.length === 1 ? "" : "s"}. <div class="button-group">${blobs.map((x, i) => `<button class="button small" data-pdf="${i}">Download ${esc(x[1])}</button>`).join("")}</div>`;
        $(root, "#pdfsplit-result").onclick = (e) => {
          let btn = e.target.closest("[data-pdf]");
          if (btn) {
            let [data, name] = blobs[Number(btn.dataset.pdf)];
            download(data, name, "application/pdf");
          }
        };
      } catch (e) {
        $(root, "#pdfsplit-result").textContent = "No PDF created.";
        $(root, "#pdfsplit-error").textContent =
          e.message?.startsWith("Use ranges") ||
          e.message?.startsWith("Pages must")
            ? e.message
            : "Could not read this PDF. Check that it is valid and not password-protected.";
      } finally {
        b.disabled = false;
      }
    };
  },
};
const pdforganize = {
  id: "pdforganize",
  name: "Organize PDF pages",
  desc: "Reorder, rotate and delete the pages of a PDF.",
  category: "PDF",
  icon: "▤",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="pdforganize-file">Choose a PDF</label><input id="pdforganize-file" type="file" accept="application/pdf,.pdf"></div><ol id="pdforganize-list" class="stack" aria-label="Pages in the new order"></ol><div><button id="pdforganize-run" class="button primary" disabled>Download organized PDF</button></div><div id="pdforganize-result" class="notice" role="status">Choose a PDF to get started.</div><p class="hint">Rotation is stored as a page setting, so nothing is re-compressed. Your original file is not changed.</p><div id="pdforganize-error" class="error" role="status"></div></div>`;
    // One entry per kept page: its index in the source and the quarter turns added.
    let file, src, pages = [], sequence = 0;
    const list = $(root, "#pdforganize-list"), run = $(root, "#pdforganize-run"), result = $(root, "#pdforganize-result"), error = $(root, "#pdforganize-error");
    function paint(focus) {
      list.innerHTML = pages
        .map((p, i) => {
          const n = p.index + 1, turned = p.turns ? `, rotated ${p.turns * 90}°` : "";
          return `<li class="row"><span class="grow">Page ${n}${turned}</span><button class="button small" data-act="up" data-i="${i}" aria-label="Move page ${n} up" ${i === 0 ? "disabled" : ""}>↑</button><button class="button small" data-act="down" data-i="${i}" aria-label="Move page ${n} down" ${i === pages.length - 1 ? "disabled" : ""}>↓</button><button class="button small" data-act="rotate" data-i="${i}" aria-label="Rotate page ${n} 90° clockwise">⟳</button><button class="button small" data-act="delete" data-i="${i}" aria-label="Delete page ${n}">✕</button></li>`;
        })
        .join("");
      // Painting replaces the buttons, so put keyboard focus back where it was.
      if (focus) {
        const row = list.children[focus.i];
        const button = row && (row.querySelector(`[data-act="${focus.act}"]:not([disabled])`) || row.querySelector("button:not([disabled])"));
        if (button) button.focus();
      }
    }
    $(root, "#pdforganize-file").onchange = async (e) => {
      const current = ++sequence;
      file = e.target.files[0]; src = null; pages = []; run.disabled = true; error.textContent = ""; paint();
      result.textContent = "Choose a PDF to get started.";
      if (!file) return;
      result.textContent = "Reading PDF…";
      try {
        const { PDFDocument } = await lib();
        const loaded = await PDFDocument.load(await file.arrayBuffer());
        if (current !== sequence) return;
        src = loaded;
        pages = src.getPageIndices().map((index) => ({ index, turns: 0 }));
        paint();
        run.disabled = false;
        result.textContent = `${pages.length} page${pages.length === 1 ? "" : "s"}. Reorder, rotate or delete them, then download.`;
      } catch (e) {
        if (current !== sequence) return;
        result.textContent = "No PDF loaded.";
        error.textContent = /encrypt/i.test(e.message || "") ? "This PDF is encrypted. Use the Unlock PDF tool first." : "Could not read this PDF. Check that it is valid.";
      }
    };
    list.onclick = (e) => {
      const button = e.target.closest("[data-act]");
      if (!button) return;
      let i = Number(button.dataset.i);
      const act = button.dataset.act, n = pages[i].index + 1;
      error.textContent = "";
      if (act === "delete") {
        if (pages.length === 1) {
          error.textContent = "A PDF needs at least one page, so the last page can't be deleted.";
          return;
        }
        pages.splice(i, 1);
        result.textContent = `Deleted page ${n}. ${pages.length} page${pages.length === 1 ? "" : "s"} left.`;
        i = Math.min(i, pages.length - 1);
      } else if (act === "rotate") {
        pages[i].turns = (pages[i].turns + 1) % 4;
        result.textContent = `Page ${n} rotated ${pages[i].turns * 90}°.`;
      } else {
        const j = i + (act === "up" ? -1 : 1);
        [pages[i], pages[j]] = [pages[j], pages[i]];
        result.textContent = `Page ${n} is now number ${j + 1} of ${pages.length}.`;
        i = j;
      }
      paint({ i, act });
    };
    run.onclick = async () => {
      if (!src || !file) return;
      const current = sequence, order = pages.map((p) => ({ ...p })), name = file.name;
      run.disabled = true; error.textContent = ""; result.textContent = "Building PDF…";
      try {
        const { PDFDocument, degrees } = await lib();
        const out = await PDFDocument.create();
        const copied = await out.copyPages(src, order.map((p) => p.index));
        copied.forEach((page, i) => {
          if (order[i].turns) page.setRotation(degrees((page.getRotation().angle + order[i].turns * 90) % 360));
          out.addPage(page);
        });
        const bytes = await out.save();
        if (current !== sequence) return;
        download(bytes, `${name.replace(/\.pdf$/i, "")}-organized.pdf`, "application/pdf");
        result.textContent = `Downloaded a PDF with ${order.length} page${order.length === 1 ? "" : "s"}.`;
      } catch (e) {
        if (current !== sequence) return;
        result.textContent = "No PDF created."; error.textContent = "Could not build the PDF. Check that the file is valid.";
      } finally {
        if (current === sequence) run.disabled = false;
      }
    };
  },
};

export const pdfjs = () =>
  import("../vendor/pdfjs/pdf.min.js").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.js", import.meta.url).href;
    return m;
  });
// Rebuild reading order from PDF.js text items: items on the same baseline form a line,
// lines run top to bottom, and a gap of more than two line heights becomes a blank line.
// shortcut: multi-column layouts interleave columns line by line; split by x clusters if users ask.
export function pageText(items) {
  const lines = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const [, , , d, x, y] = it.transform;
    const h = Math.abs(d) || it.height || 10;
    let line = lines.find((l) => Math.abs(l.y - y) < Math.min(l.h, h) / 2);
    if (!line) lines.push((line = { y, h, items: [] }));
    line.items.push({ x, end: x + it.width, str: it.str });
  }
  lines.sort((a, b) => b.y - a.y);
  return lines
    .map((l, i) => {
      l.items.sort((a, b) => a.x - b.x);
      let out = "";
      let end = null;
      for (const it of l.items) {
        if (end !== null && it.x - end > l.h * 0.15 && !/\s$/.test(out) && !/^\s/.test(it.str)) out += " ";
        out += it.str;
        end = it.end;
      }
      const gap = i ? lines[i - 1].y - l.y : 0;
      return (gap > l.h * 2 ? "\n" : "") + out.trimEnd();
    })
    .join("\n");
}
const pdftext = {
  id: "pdftext",
  name: "PDF to text",
  desc: "Pull the text out of a PDF to copy, search or save as .txt.",
  category: "PDF",
  icon: "▤",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="pdftext-file">Choose a PDF</label><input id="pdftext-file" type="file" accept="application/pdf,.pdf"></div><div class="field"><label for="pdftext-ranges">Pages</label><input id="pdftext-ranges" placeholder="e.g. 1-3,7 (blank means all)"></div><label class="check"><input type="checkbox" id="pdftext-sep" checked> Mark where each page starts (--- Page N ---)</label><div><button id="pdftext-run" class="button primary">Extract text</button></div><div id="pdftext-result" class="notice" role="status">Choose a PDF to get started.</div><div id="pdftext-error" class="error" role="status"></div><div class="field"><div class="output-head"><label for="pdftext-output">Text</label><div class="button-group">${copyButton("pdftext-output")}<button type="button" id="pdftext-download" class="button small">Download .txt</button></div></div><textarea id="pdftext-output" readonly placeholder="Extracted text will appear here."></textarea></div></div>`;
    let task = null;
    let name = "oply-text";
    $(root, "#pdftext-download").onclick = () => {
      const text = $(root, "#pdftext-output").value;
      if (text) download(text, `${name}.txt`, "text/plain;charset=utf-8");
      else $(root, "#pdftext-error").textContent = "Extract some text first.";
    };
    $(root, "#pdftext-run").onclick = async () => {
      const file = $(root, "#pdftext-file").files[0];
      if (!file) {
        $(root, "#pdftext-error").textContent = "Choose a PDF first.";
        return;
      }
      const b = $(root, "#pdftext-run");
      const result = $(root, "#pdftext-result");
      b.disabled = true;
      $(root, "#pdftext-error").textContent = "";
      $(root, "#pdftext-output").value = "";
      result.textContent = "Reading PDF…";
      try {
        const { getDocument } = await pdfjs();
        task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
        const doc = await task.promise;
        const indices = parseRanges($(root, "#pdftext-ranges").value, doc.numPages);
        const sep = $(root, "#pdftext-sep").checked;
        const parts = [];
        const empty = [];
        for (const i of indices) {
          result.textContent = `Reading page ${i + 1} of ${doc.numPages}…`;
          const text = pageText((await (await doc.getPage(i + 1)).getTextContent()).items);
          if (!text) empty.push(i + 1);
          parts.push(sep ? `--- Page ${i + 1} ---\n${text}` : text);
        }
        name = file.name.replace(/\.pdf$/i, "") || "oply-text";
        $(root, "#pdftext-output").value = parts.join("\n\n").trim();
        const n = indices.length;
        result.innerHTML =
          `Extracted text from ${n} page${n === 1 ? "" : "s"}.` +
          (empty.length
            ? ` <span id="pdftext-scanned">No text found on page${empty.length === 1 ? "" : "s"} ${empty.join(", ")}. ${empty.length === 1 ? "It is" : "They are"} probably scanned images: save the page as an image and try <a href="#/tool/ocr">Image to text OCR</a>.</span>`
            : "");
      } catch (e) {
        result.textContent = "No text extracted.";
        const err = $(root, "#pdftext-error");
        if (e?.name === "PasswordException")
          err.innerHTML = `This PDF is password-protected. Remove the password with <a href="#/tool/pdfunlock">Unlock PDF</a>, then try again.`;
        else
          err.textContent = /^(Use ranges|Pages must)/.test(e?.message || "")
            ? e.message
            : "Could not read this PDF. Check that the file is valid and try again.";
      } finally {
        task?.destroy();
        task = null;
        b.disabled = false;
      }
    };
    return () => task?.destroy();
  },
};
function drawWatermark(page, text, { font, size, color, opacity, rotate, tiled }) {
  const { x, y, width, height } = page.getCropBox();
  const radians = rotate.angle * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const w = font.widthOfTextAtSize(text, size);
  const h = font.heightAtSize(size, { descender: false });
  const spanX = Math.abs(w * cos) + Math.abs(h * sin);
  const spanY = Math.abs(w * sin) + Math.abs(h * cos);
  // Fit whole stamps in a grid, limiting the work on oversized pages.
  const cells = (space, span) => tiled ? Math.min(20, Math.max(2, Math.floor(space / (span + size)))) : 1;
  const cols = cells(width, spanX), rows = cells(height, spanY);
  const dx = width / cols, dy = height / rows;
  const scale = Math.min(1, 0.9 * dx / spanX, 0.9 * dy / spanY);
  // drawText starts on the baseline. Rotate its offset from the center too.
  const left = x + dx / 2 - scale * (w * cos - h * sin) / 2;
  const bottom = y + dy / 2 - scale * (w * sin + h * cos) / 2;
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++)
      page.drawText(text, {
        x: left + col * dx, y: bottom + row * dy,
        font, size: size * scale, color, opacity, rotate,
      });
}
const pdfwatermark = {
  id: "pdfwatermark",
  name: "Watermark PDF",
  desc: "Add a centered or tiled text watermark to selected PDF pages.",
  category: "PDF",
  icon: "Aa",
  render(root) {
    root.innerHTML = io(
      pane("in", {
        title: "PDF and text",
        body: `<div class="field"><label for="pdfwatermark-file">Choose a PDF</label><input id="pdfwatermark-file" type="file" accept="application/pdf,.pdf"></div>
          <div class="field"><label for="pdfwatermark-text">Watermark text</label><input id="pdfwatermark-text" placeholder="e.g. DRAFT" autocomplete="off" spellcheck="false"></div>
          <div class="field"><label for="pdfwatermark-ranges">Pages to watermark (blank for all)</label><input id="pdfwatermark-ranges" placeholder="e.g. 1-3,5"></div>`,
        foot: '<p class="hint">A watermark can be removed with a PDF editor.</p>',
      }),
      pane("out", {
        title: "Watermark settings",
        body: `<div class="grid-three">
            <div class="field"><label for="pdfwatermark-size">Size (pt)</label><input id="pdfwatermark-size" type="number" min="6" max="288" value="48" required></div>
            <div class="field"><label for="pdfwatermark-opacity">Opacity (%)</label><input id="pdfwatermark-opacity" type="number" min="1" max="100" value="25" required></div>
            <div class="field"><label for="pdfwatermark-angle">Angle (°)</label><input id="pdfwatermark-angle" type="number" min="-360" max="360" value="45" required></div>
          </div>
          <div class="row">
            <div class="field grow"><label for="pdfwatermark-position">Position</label><select id="pdfwatermark-position"><option value="center">Center</option><option value="tiled">Tiled</option></select></div>
            <div class="field"><label for="pdfwatermark-color">Color</label><input id="pdfwatermark-color" type="color" value="#000000"></div>
          </div>
          <span class="hint">Text shrinks to fit each page or tile.</span>
          <div id="pdfwatermark-result" role="status"></div>
          <div id="pdfwatermark-error" class="error" role="alert"></div>`,
        foot: `<button id="pdfwatermark-run" class="button primary" disabled>Watermark PDF</button>
          <button id="pdfwatermark-download" class="button" hidden>Download PDF</button>`,
      }),
    );
    const panel = $(root, ".io");
    const field = (name) => $(panel, "#pdfwatermark-" + name);
    const run = field("run"), save = field("download"), result = field("result"), error = field("error");
    const inputs = panel.querySelectorAll("input, select");
    panel.oninput = () => {
      result.textContent = error.textContent = "";
      save.hidden = true;
      save.onclick = null;
    };
    // Load the bundled engine before processing any user data.
    const engine = lib();
    engine.then(() => { run.disabled = false; }).catch(() => {
      panel.oninput = null;
      error.textContent = "Could not load the PDF library. Reopen this tool when online.";
    });
    run.onclick = async () => {
      const file = field("file").files[0], text = field("text").value.trim();
      if (!file || !text) {
        error.textContent = !file ? "Choose a PDF first." : "Enter watermark text.";
        return;
      }
      for (const input of inputs) if (!input.reportValidity()) return;
      run.disabled = true;
      save.hidden = true;
      inputs.forEach((input) => { input.disabled = true; });
      error.textContent = "";
      result.textContent = "Watermarking pages…";
      try {
        const { PDFDocument, StandardFonts, rgb, degrees } = await engine;
        const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
        const count = pdf.getPageCount();
        if (!count) throw Error("Empty PDF");
        const indices = parseRanges(field("ranges").value, count);
        const font = await pdf.embedFont(StandardFonts.HelveticaBold);
        const size = field("size").valueAsNumber, angle = field("angle").valueAsNumber;
        const opacity = field("opacity").valueAsNumber / 100;
        const channels = field("color").value.slice(1).match(/../g);
        const color = rgb(...channels.map((hex) => parseInt(hex, 16) / 255));
        const tiled = field("position").value === "tiled";
        for (const i of indices) {
          const page = pdf.getPage(i);
          const rotate = degrees(angle + page.getRotation().angle);
          drawWatermark(page, text, { font, size, color, opacity, rotate, tiled });
        }
        const bytes = await pdf.save();
        result.textContent = `Watermarked ${indices.length} of ${count} page${count === 1 ? "" : "s"}.`;
        save.onclick = () => download(bytes, `${file.name.replace(/\.pdf$/i, "")}-watermarked.pdf`, "application/pdf");
        save.hidden = false;
      } catch (e) {
        result.textContent = "No PDF created.";
        error.textContent = /^(Use ranges|Pages must)/.test(e.message) ? e.message
          : /WinAnsi/.test(e.message) ? "Helvetica cannot display some of these characters. Try different text."
          : "Could not watermark this PDF. Check that it is valid and not password-protected.";
      } finally {
        inputs.forEach((input) => { input.disabled = false; });
        run.disabled = false;
      }
    };
  },
};
const img2pdf = {
  id: "img2pdf",
  name: "Images to PDF",
  desc: "Turn a collection of JPG or PNG images into one PDF.",
  category: "PDF",
  icon: "▣",
  render(root) {
    root.innerHTML = `<div class="stack"><div class="field"><label for="img2pdf-files">Choose JPG or PNG images</label><input id="img2pdf-files" type="file" accept="image/jpeg,image/png" multiple></div><p class="hint">Images are added in the order selected, one per page.</p><div><button id="img2pdf-run" class="button primary">Create PDF</button></div><div id="img2pdf-result" class="notice" role="status">Choose images to get started.</div><div id="img2pdf-error" class="error" role="status"></div></div>`;
    $(root, "#img2pdf-run").onclick = async () => {
      let files = [...$(root, "#img2pdf-files").files];
      if (!files.length) {
        $(root, "#img2pdf-error").textContent = "Choose at least one image.";
        return;
      }
      let b = $(root, "#img2pdf-run");
      b.disabled = true;
      $(root, "#img2pdf-error").textContent = "";
      $(root, "#img2pdf-result").textContent = "Creating PDF…";
      try {
        let { PDFDocument } = await lib(),
          pdf = await PDFDocument.create();
        for (let f of files) {
          let bytes = new Uint8Array(await f.arrayBuffer()),
            png = bytes[0] === 137 && bytes[1] === 80,
            img = png ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes),
            scale = Math.min(1, 14000 / img.width, 14000 / img.height),
            w = img.width * scale,
            h = img.height * scale,
            page = pdf.addPage([w, h]);
          page.drawImage(img, { x: 0, y: 0, width: w, height: h });
        }
        let result = await pdf.save();
        $(root, "#img2pdf-result").innerHTML =
          `Created a ${files.length}-page PDF. <button class="button small" id="img2pdf-download">Download PDF</button>`;
        $(root, "#img2pdf-download").onclick = () =>
          download(result, "oply-images.pdf", "application/pdf");
      } catch (e) {
        $(root, "#img2pdf-result").textContent = "No PDF created.";
        $(root, "#img2pdf-error").textContent =
          "Could not read an image. Please choose JPG or PNG files.";
      } finally {
        b.disabled = false;
      }
    };
  },
};
const ocr = {
  id: "ocr",
  name: "Image to text OCR",
  desc: "Extract English text from an image on your device.",
  category: "PDF",
  icon: "▦",
  render(root) {
    root.innerHTML = `<div class="stack"><p>Recognize English text in an image. The first run loads a roughly 10 MB language model and its processing files from this same site, not from anywhere else.</p><div class="field"><label for="ocr-file">Choose an image</label><input id="ocr-file" type="file" accept="image/*"></div><div><button id="ocr-run" class="button primary">Extract text</button></div><div class="field"><div class="output-head"><label for="ocr-progress">Progress</label><span id="ocr-status" class="hint">Ready</span></div><progress id="ocr-progress" value="0" max="1" style="width:100%"></progress></div><div class="field"><div class="output-head"><label for="ocr-output">Recognized text</label>${copyButton("ocr-output")}</div><textarea id="ocr-output" readonly placeholder="Recognized text will appear here."></textarea></div><div id="ocr-error" class="error" role="status"></div></div>`;
    let worker = null,
      disposed = false;
    $(root, "#ocr-run").onclick = async () => {
      let file = $(root, "#ocr-file").files[0];
      if (!file) {
        $(root, "#ocr-error").textContent = "Choose an image first.";
        return;
      }
      let b = $(root, "#ocr-run");
      b.disabled = true;
      $(root, "#ocr-error").textContent = "";
      try {
        let T = await loadScript("vendor/tess/tesseract.min.js", "Tesseract");
        if (!worker)
          worker = await T.createWorker("eng", 1, {
            workerPath: "vendor/tess/worker.min.js",
            corePath: "vendor/tess/",
            langPath: "vendor/lang/",
            gzip: true,
            workerBlobURL: false,
            logger: (m) => {
              if (disposed) return;
              $(root, "#ocr-status").textContent =
                `${m.status || "Working"} ${Math.round((m.progress || 0) * 100)}%`;
              $(root, "#ocr-progress").value = m.progress || 0;
            },
          });
        if (disposed) {
          await worker.terminate();
          return;
        }
        let result = await worker.recognize(file);
        if (disposed) return;
        $(root, "#ocr-output").value = result.data.text;
        $(root, "#ocr-status").textContent = "Complete";
        $(root, "#ocr-progress").value = 1;
      } catch (e) {
        if (!disposed) {
          $(root, "#ocr-status").textContent = "Could not complete";
          $(root, "#ocr-error").textContent =
            "Could not recognize this image. Please try a clear image and make sure local model files are available.";
        }
      } finally {
        b.disabled = false;
      }
    };
    return () => {
      disposed = true;
      if (worker) worker.terminate();
    };
  },
};
// ── Invoice generator ───────────────────────────────────────────────────────
// Amounts are whole minor units (cents, paise, yen) held as BigInt, so nothing
// is lost to floating point. A line amount is rounded once, a discount once and
// each tax rate once. The preview and the PDF both draw the same prepared
// strings, so they can never show different figures.
const INVOICE_CURRENCIES = { USD: "$", EUR: "€", GBP: "£", INR: "₹", CAD: "CA$", AUD: "A$", JPY: "¥" };
const INVOICE_LAYOUTS = { minimal: "Minimal", classic: "Classic", modern: "Modern" };
const INVOICE_PAPER = { a4: [595.28, 841.89], letter: [612, 792] };
const INVOICE_KEY = "oply-invoice-sender";
const INVOICE_SENDER = ["from-name", "from-address", "from-email", "from-phone", "from-taxid"];
// Every form field with its default value and longest accepted length.
const INVOICE_FIELDS = {
  "from-name": ["", 120], "from-address": ["", 600], "from-email": ["", 120], "from-phone": ["", 120], "from-taxid": ["", 60],
  "to-name": ["", 120], "to-address": ["", 600], "to-email": ["", 120], "to-taxid": ["", 60],
  number: ["INV-001", 40], issued: ["", 10], due: ["", 10], po: ["", 60],
  currency: ["USD", 6], code: ["", 3], symbol: ["", 4],
  "discount-type": ["percent", 7], discount: ["", 20], "tax-name": ["Tax", 20], "tax-type": ["percent", 7], tax: ["", 20], shipping: ["", 20], paid: ["", 20],
  payment: ["", 2000], notes: ["", 4000],
  layout: ["minimal", 10], paper: ["a4", 6], accent: ["#1f4e8c", 7],
};
const INVOICE_ITEM = { desc: ["", 2000], qty: ["1", 20], price: ["", 20], tax: ["", 10] };
const INVOICE_MAX_ITEMS = 500;
// What the built-in PDF fonts can draw. Any other text is placed as a picture.
const WIN_ANSI = /^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/;

// "1,234.50" or "1,23,456.5" → { units: 123450n, scale: 2 }. Throws a sentence to show.
function invoiceNumber(text, digits, decimals) {
  const plain = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d+)?$/.test(text) ? text.replaceAll(",", "") : text;
  if (/^\d*,\d+$/.test(plain)) throw Error("Use a dot for decimals, like 12.50.");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(plain)) throw Error("Enter a number of 0 or more, like 12.50.");
  const [whole, rest = ""] = plain.split("."), part = rest.replace(/0+$/, "");
  if (whole.replace(/^0+/, "").length > digits) throw Error("This number is too large.");
  if (part.length > decimals) throw Error(decimals ? `Use at most ${decimals} decimal places.` : "This currency has no decimal places.");
  return { units: BigInt(whole + part), scale: part.length };
}
const tenTo = (n) => 10n ** BigInt(n);
// Rounds half up. Every value on an invoice is zero or more.
const divideRound = (a, b) => (2n * a + b) / (2n * b);
const percentOf = (amount, rate) => divideRound(amount * rate.units, 100n * tenTo(rate.scale));
function invoiceDecimal({ units, scale }, currency, least = 0) {
  const places = Math.max(scale, least);
  const text = String(units * tenTo(places - scale)).padStart(places + 1, "0");
  const whole = text.slice(0, text.length - places);
  // India groups the last three digits, then pairs: 12,34,567.
  const grouped = whole.replace(currency.code === "INR" ? /\B(?=(\d\d)*\d{3}$)/g : /\B(?=(\d{3})+$)/g, ",");
  return places ? `${grouped}.${text.slice(-places)}` : grouped;
}
function invoiceCurrency(field) {
  const code = (field.currency === "custom" ? field.code : field.currency).trim().toUpperCase();
  const symbol = field.currency === "custom" ? field.symbol.trim() : INVOICE_CURRENCIES[code];
  if (!/^[A-Z]{3}$/.test(code)) return { code, places: 2, prefix: "" };
  return {
    code,
    places: new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits,
    // ₹ and other signs missing from the PDF fonts become the code, here and in the PDF.
    prefix: symbol && WIN_ANSI.test(symbol) ? symbol : `${code} `,
  };
}
// One form for the preview and the PDF: composed letters, plain spaces and
// hyphens, no invisible characters, and ₹ written as INR.
const invoiceText = (text) =>
  text.normalize("NFC").replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[\t\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u2010-\u2012\u2212]/g, "-").replace(/₹\s*/g, "INR ").replace(/[\0-\x09\x0b-\x1f\x7f-\x9f\xad\u200b\u2060\ufeff]/g, "").trim();
const invoiceTaxId = (id) =>
  id && `${/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[\dA-Z]$/i.test(id) ? "GSTIN" : "Tax ID"}: ${id}`;
const invoiceDate = (iso) =>
  iso && new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Turns the form into everything that gets drawn. problems lists what is wrong;
// missing marks the ones that only matter once the PDF is asked for.
function prepareInvoice(field, items) {
  const problems = [], problem = (id, text, missing = false) => problems.push({ id, text, missing });
  const text = (name) => invoiceText(field[name]);
  const currency = invoiceCurrency(field), { places } = currency;
  const amount = (minor) => invoiceDecimal({ units: minor, scale: places }, currency, places);
  const money = (minor) => currency.prefix + amount(minor);
  const number = (id, value, digits, decimals) => {
    if (!value.trim()) return null;
    try { return invoiceNumber(value.trim(), digits, decimals); } catch (e) { problem(id, e.message); return null; }
  };
  const minor = (name) => {
    const n = number(name, field[name], 12, places);
    return n ? n.units * tenTo(places - n.scale) : 0n;
  };
  if (!text("from-name")) problem("from-name", "Enter your name or business name.", true);
  if (!text("to-name")) problem("to-name", "Enter your client’s name.", true);
  if (!text("number")) problem("number", "Enter an invoice number.", true);
  if (!field.issued) problem("issued", "Choose an issue date.", true);
  if (field.issued && field.due && field.due < field.issued) problem("due", "The due date is before the issue date.");
  if (!/^[A-Z]{3}$/.test(currency.code)) problem("code", "Enter a three-letter currency code, like CHF.", !field.code.trim());

  const invoiceRate = field["tax-type"] === "percent" ? number("tax", field.tax, 3, 3) : null;
  const lines = [], groups = new Map();
  let subtotal = 0n;
  items.forEach((item, i) => {
    const desc = invoiceText(item.desc), id = (key) => `item-${i}-${key}`;
    const qty = number(id("qty"), item.qty, 7, 4), price = number(id("price"), item.price, 9, 4);
    const own = number(id("tax"), item.tax, 3, 3);
    if (!desc && !item.price.trim()) return; // a row that was never filled in
    if (!desc) problem(id("desc"), "Describe this item.", true);
    if (!item.qty.trim()) problem(id("qty"), "Enter a quantity.", true);
    if (!item.price.trim()) problem(id("price"), "Enter a price. 0 is fine.", true);
    const total = qty && price ? divideRound(qty.units * price.units * tenTo(places), tenTo(qty.scale + price.scale)) : null;
    const rate = own || invoiceRate;
    if (total !== null) {
      subtotal += total;
      const key = rate ? invoiceDecimal(rate, currency) : "";
      const group = groups.get(key) || { key, rate, base: 0n };
      group.base += total;
      groups.set(key, group);
    }
    lines.push({
      index: i, desc, own: !!own,
      qty: qty ? invoiceDecimal(qty, currency) : "–",
      price: price ? invoiceDecimal(price, currency, places) : "–",
      tax: rate ? `${invoiceDecimal(rate, currency)}%` : "–",
      amount: total === null ? "–" : amount(total),
    });
  });
  if (!lines.length) problem("item-0-desc", "Add at least one item.", true);

  const discountRate = field["discount-type"] === "percent" ? number("discount", field.discount, 3, 3) : null;
  const discount = discountRate ? percentOf(subtotal, discountRate) : field["discount-type"] === "fixed" ? minor("discount") : 0n;
  if (discount > subtotal && lines.length) problem("discount", "The discount is more than the subtotal.");
  // Share the discount between the tax rates in proportion. The units left over
  // by rounding down go to the largest remainders, so the shares add up exactly.
  const taxed = [...groups.values()];
  if (discount && discount <= subtotal) {
    let left = discount;
    for (const g of taxed) { g.cut = (discount * g.base) / subtotal; g.over = (discount * g.base) % subtotal; left -= g.cut; }
    for (const g of [...taxed].sort((a, b) => (b.over > a.over ? 1 : b.over < a.over ? -1 : 0))) if (left > 0n) { g.cut++; left--; }
    for (const g of taxed) g.base -= g.cut;
  }
  const taxName = text("tax-name") || "Tax";
  const rows = [], row = (label, value, kind = "") => rows.push({ label, value, kind });
  let total = subtotal - discount;
  row("Subtotal", money(subtotal));
  if (discount) row(discountRate ? `Discount ${invoiceDecimal(discountRate, currency)}%` : "Discount", `-${money(discount)}`);
  for (const { key, rate, base } of taxed) {
    if (!rate) continue;
    const tax = percentOf(base, rate);
    total += tax;
    row(`${taxName} ${key}% on ${amount(base)}`, money(tax));
  }
  const fixedTax = field["tax-type"] === "fixed" ? minor("tax") : 0n;
  if (fixedTax) row(taxName, money(fixedTax));
  const shipping = minor("shipping"), paid = minor("paid");
  if (shipping) row("Shipping", money(shipping));
  total += fixedTax + shipping;
  row("Total", money(total), paid ? "total" : "due");
  if (paid) {
    if (paid > total && lines.length) problem("paid", "The amount paid is more than the total.");
    row("Amount paid", `-${money(paid)}`);
    row("Balance due", money(total - paid), "due");
  }
  // A wrong number would make every figure below it wrong, so show none.
  if (problems.some((p) => !p.missing)) for (const r of rows) r.value = "–";

  const party = (who) => ({
    name: text(`${who}-name`),
    lines: [...text(`${who}-address`).split("\n"), text(`${who}-email`), who === "from" ? text("from-phone") : "", invoiceTaxId(text(`${who}-taxid`))]
      .map((line) => line.trim()).filter(Boolean),
  });
  return {
    problems, rows, lines,
    layout: field.layout, paper: field.paper, accent: field.accent,
    from: party("from"), to: party("to"), number: text("number"),
    meta: [["Issued", invoiceDate(field.issued)], ["Due", invoiceDate(field.due)], ["PO number", text("po")], ["Currency", currency.code]].filter(([, value]) => value),
    perLineTax: lines.some((line) => line.own),
    payment: text("payment"), notes: text("notes"),
  };
}

// Accent colour as it is, darkened until it reads on white (4.5:1), and the text colour that reads on it.
function invoiceColors(accent) {
  const luminance = (rgb) => rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const fill = accent.slice(1).match(/../g).map((hex) => parseInt(hex, 16) / 255);
  let ink = fill;
  while (1.05 / (luminance(ink) + 0.05) < 4.5) ink = ink.map((v) => v * 0.95);
  return { fill, ink, onFill: 1.05 / (luminance(fill) + 0.05) >= 4.5 ? [1, 1, 1] : [0.07, 0.09, 0.16] };
}
const cssColor = (rgb) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(" ")})`;

function invoicePreview(doc, logo) {
  const { fill, ink, onFill } = invoiceColors(doc.accent);
  const line = (text) => `<div>${esc(text)}</div>`;
  const name = (party, blank) => `<div class="inv-name"${party.name ? "" : " data-blank"}>${esc(party.name || blank)}</div>`;
  const block = (title, text) => (text ? `<section><h4>${title}</h4><p>${esc(text)}</p></section>` : "");
  const mark = logo ? `<img src="${esc(logo)}" alt="Logo">` : "";
  const from = `${name(doc.from, "Your name")}${doc.from.lines.map(line).join("")}`;
  const to = `<h4>Bill to</h4>${name(doc.to, "Client name")}${doc.to.lines.map(line).join("")}`;
  const title = `<div class="inv-title"><h3>Invoice</h3><div>${esc(doc.number)}</div></div>`;
  const meta = `<dl>${doc.meta.map(([key, value]) => `<div><dt>${key}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;
  return `<article class="inv-paper" data-layout="${esc(doc.layout)}" style="--inv-fill:${cssColor(fill)};--inv-ink:${cssColor(ink)};--inv-on:${cssColor(onFill)}">
    ${doc.layout === "modern"
      ? `${title}${mark}<div class="inv-cols"><div><h4>From</h4>${from}</div><div>${to}</div></div>${meta}`
      : `<header><div class="inv-from">${mark}${from}</div>${title}</header><div class="inv-cols"><div>${to}</div>${meta}</div>`}
    <table><thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Price</th>${doc.perLineTax ? '<th scope="col">Tax</th>' : ""}<th scope="col">Amount</th></tr></thead>
      <tbody>${doc.lines.map((l) => `<tr><td${l.desc ? "" : " data-blank"}>${esc(l.desc || "Description")}</td><td>${l.qty}</td><td>${l.price}</td>${doc.perLineTax ? `<td>${l.tax}</td>` : ""}<td>${l.amount}</td></tr>`).join("") || `<tr><td colspan="${doc.perLineTax ? 5 : 4}" data-blank>Items appear here.</td></tr>`}</tbody></table>
    <table class="inv-totals"><tbody>${doc.rows.map((r) => `<tr data-kind="${r.kind}"><th scope="row">${esc(r.label)}</th><td>${esc(r.value)}</td></tr>`).join("")}</tbody></table>
    ${block("Payment", doc.payment)}${block("Notes", doc.notes)}
  </article>`;
}

// Draws the prepared invoice. y is measured from the top of the page.
async function invoicePdf(doc, logo) {
  const { PDFDocument, StandardFonts, rgb } = await lib();
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle(`Invoice ${doc.number}`, { showInWindowTitleBar: true });
  pdf.setLanguage("en");
  const classic = doc.layout === "classic", modern = doc.layout === "modern";
  const regular = await pdf.embedFont(classic ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const bold = await pdf.embedFont(classic ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold);
  const colors = invoiceColors(doc.accent), INK = [0.1, 0.12, 0.2], GREY = [0.36, 0.39, 0.48], RULE = [0.82, 0.84, 0.89];
  const paint = (c) => rgb(...c);
  const [W, H] = INVOICE_PAPER[doc.paper], M = 48, R = W - M, BOTTOM = H - 60;
  let page, y, pictures = 0;

  // Text. drawText applies no kerning, so widths are summed letter by letter.
  const widths = new Map(), scale = 4, pen = document.createElement("canvas").getContext("2d");
  const penFont = (s) => `${s.bold ? "bold " : ""}${s.size * scale}px ${classic ? '"Times New Roman", Times, serif' : "Helvetica, Arial, sans-serif"}`;
  const measure = (text, s) => {
    if (!WIN_ANSI.test(text)) { pen.font = penFont(s); return pen.measureText(text).width / scale; }
    let sum = 0;
    for (const ch of text) {
      const key = (s.bold ? "b" : "r") + ch;
      if (!widths.has(key)) widths.set(key, (s.bold ? bold : regular).widthOfTextAtSize(ch, 1));
      sum += widths.get(key);
    }
    return sum * s.size;
  };
  const letters = (text) => (Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(text), (part) => part.segment) : Array.from(text));
  const wrap = (text, width, s) => text.split("\n").flatMap((paragraph) => {
    const out = [];
    let line = "";
    for (const word of paragraph.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (measure(longer, s) <= width) { line = longer; continue; }
      if (line) out.push(line);
      line = word;
      // A word wider than the column is broken between letters.
      while (measure(line, s) > width) {
        const parts = letters(line);
        let n = 1;
        while (n < parts.length && measure(parts.slice(0, n + 1).join(""), s) <= width) n++;
        if (n === parts.length) break;
        out.push(parts.slice(0, n).join(""));
        line = parts.slice(n).join("");
      }
    }
    return [...out, line];
  });
  const write = async (text, x, top, s, align = "left") => {
    if (!text) return;
    const width = measure(text, s), left = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
    const base = H - top - s.size * 0.8, color = s.color || INK;
    if (WIN_ANSI.test(text)) return page.drawText(text, { x: left, y: base, size: s.size, font: s.bold ? bold : regular, color: paint(color) });
    // The built-in fonts cannot draw this line, so the browser draws it as a sharp picture.
    pen.font = penFont(s);
    const box = pen.measureText(text), up = Math.ceil(box.actualBoundingBoxAscent) + 4, down = Math.ceil(box.actualBoundingBoxDescent) + 4;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(box.width) + 8;
    canvas.height = up + down;
    const ctx = canvas.getContext("2d");
    ctx.font = penFont(s);
    ctx.fillStyle = cssColor(color);
    ctx.fillText(text, 4, up);
    const picture = await pdf.embedPng(canvas.toDataURL("image/png"));
    page.drawImage(picture, { x: left - 4 / scale, y: base - down / scale, width: canvas.width / scale, height: canvas.height / scale });
    pictures++;
  };
  const rule = (top, color = RULE, thickness = 0.75, from = M, to = R) =>
    page.drawLine({ start: { x: from, y: H - top }, end: { x: to, y: H - top }, thickness, color: paint(color) });
  const fillBox = (x, top, width, height, color) => page.drawRectangle({ x, y: H - top - height, width, height, color: paint(color) });
  const newPage = () => { page = pdf.addPage([W, H]); y = M; };
  const room = (height) => { if (y + height > BOTTOM) { newPage(); return true; } return false; };

  const small = { size: 8.5, bold: true, color: GREY }, body = { size: 10 }, strong = { size: 11.5, bold: true };
  const LEAD = 14;
  // Styled lines for a column, wrapped to its width: [text, style] pairs.
  const column = (width, ...parts) => parts.flatMap(([text, s]) => wrap(text, width, s).map((line) => [line, s]));
  const party = (p, width, title) => column(width, ...(title ? [[title, small]] : []), [p.name, strong], ...p.lines.map((line) => [line, body]));
  // Columns of any length side by side, continuing on the next page if needed.
  const beside = async (...cols) => {
    const count = Math.max(...cols.map((c) => c.lines.length));
    for (let i = 0; i < count; i++) {
      room(LEAD);
      for (const { lines, x, align } of cols) if (lines[i]) await write(lines[i][0], x, y, lines[i][1], align);
      y += LEAD;
    }
  };

  newPage();
  const half = (R - M - 24) / 2;
  let mark = null;
  if (logo) {
    const image = await pdf.embedPng(logo);
    mark = { image, ...image.scale(Math.min(1, 170 / image.width, 64 / image.height)) };
  }
  const drawLogo = (x) => {
    if (!mark) return;
    page.drawImage(mark.image, { x, y: H - y - mark.height, width: mark.width, height: mark.height });
    y += mark.height + 10;
  };
  const metaLines = (width) => doc.meta.flatMap(([key, value]) => wrap(value, width - 70, body).map((line, i) => [i ? "" : key, line]));
  const details = async (left, title) => {
    const meta = metaLines(half), x = R - half;
    await beside(
      { lines: party(left, half, title), x: M },
      { lines: meta.map(([key]) => [key, { ...body, color: GREY }]), x },
      { lines: meta.map(([, value]) => [value, body]), x: R, align: "right" },
    );
  };
  if (modern) {
    const numberStyle = { size: 12, bold: true, color: colors.onFill }, lines = wrap(doc.number, half, numberStyle);
    const height = Math.max(76, 44 + lines.length * 16);
    fillBox(0, 0, W, height, colors.fill);
    await write("Invoice", M, height / 2 - 12, { size: 26, bold: true, color: colors.onFill });
    for (const [i, line] of lines.entries()) await write(line, R, height / 2 - lines.length * 8 + 2 + i * 16, numberStyle, "right");
    y = height + 28;
    drawLogo(M);
    await beside({ lines: party(doc.from, half, "From"), x: M }, { lines: party(doc.to, half, "Bill to"), x: R - half });
    y += 14;
    const cell = (R - M) / doc.meta.length, cells = doc.meta.map(([key, value]) => column(cell - 12, [key, small], [value, body]));
    room(Math.max(...cells.map((c) => c.length)) * LEAD + 16);
    rule(y);
    y += 9;
    await beside(...cells.map((lines, i) => ({ lines, x: M + i * cell })));
  } else if (classic) {
    drawLogo((W - (mark?.width || 0)) / 2);
    const head = column(R - M, [doc.from.name, { size: 18, bold: true }]);
    for (const [line, s] of head) { await write(line, W / 2, y, s, "center"); y += 22; }
    await beside({ lines: party({ name: "", lines: doc.from.lines }, R - M).slice(1), x: W / 2, align: "center" });
    y += 8;
    rule(y, colors.ink, 1.5);
    rule(y + 3, colors.ink, 0.5);
    y += 20;
    for (const [line, s] of column(R - M, [`Invoice ${doc.number}`, { size: 15, bold: true, color: colors.ink }])) { await write(line, W / 2, y, s, "center"); y += 20; }
    y += 8;
    await details(doc.to, "Bill to");
  } else {
    const title = column(half, ["Invoice", { size: 24, bold: true, color: colors.ink }]), number = column(half, [doc.number, strong]);
    const top = y;
    await write(title[0][0], R, y, title[0][1], "right");
    y += 32;
    for (const [line, s] of number) { await write(line, R, y, s, "right"); y += LEAD; }
    const after = y;
    y = top;
    drawLogo(M);
    await beside({ lines: party(doc.from, half), x: M });
    if (pdf.getPageCount() === 1) y = Math.max(y, after);
    y += 12;
    rule(y);
    y += 14;
    await details(doc.to, "Bill to");
  }
  y += 18;

  // Items. Number columns are as wide as their longest value; the description gets the rest.
  const numbers = [["Qty", "qty"], ["Price", "price"], ...(doc.perLineTax ? [["Tax", "tax"]] : []), ["Amount", "amount"]];
  const headStyle = { size: 9, bold: true, color: modern ? colors.onFill : classic ? INK : colors.ink };
  const pad = modern || classic ? 7 : 0;
  let edge = R - pad;
  const cols = numbers.reverse().map(([label, key]) => {
    const right = edge, width = Math.max(measure(label, headStyle), ...doc.lines.map((line) => measure(line[key], body)));
    edge -= width + 16;
    return { label, key, right };
  });
  const tableHead = async () => {
    if (modern) fillBox(M, y, R - M, 22, colors.fill);
    if (classic) { rule(y, INK, 0.75); rule(y + 22, INK, 0.75); }
    await write("Description", M + pad, y + 7, headStyle);
    for (const col of cols) await write(col.label, col.right, y + 7, headStyle, "right");
    if (!modern && !classic) rule(y + 22, colors.ink, 1.25);
    y += 22;
  };
  room(22 + LEAD + 12);
  await tableHead();
  for (const item of doc.lines) {
    const lines = wrap(item.desc, edge - M - pad, body);
    // Keep an item whole when a fresh page can hold it. Otherwise let it run over.
    const height = lines.length * LEAD + 12, whole = height < BOTTOM - M - 22;
    if (room(whole ? height : LEAD * 3 + 12)) await tableHead();
    y += 6;
    for (const col of cols) await write(item[col.key], col.right, y, body, "right");
    for (const line of lines) {
      if (room(LEAD)) { await tableHead(); y += 6; }
      await write(line, M + pad, y, body);
      y += LEAD;
    }
    y += 6;
    rule(y);
  }
  if (classic) rule(y, INK, 0.75);

  // Totals stay together on one page.
  const totalsWidth = 320, tx = R - totalsWidth;
  const totals = doc.rows.map((r) => {
    const s = r.kind ? { size: r.kind === "due" ? 13 : 11, bold: true, color: r.kind === "due" ? (modern ? colors.onFill : colors.ink) : INK } : body;
    const labelStyle = r.kind ? s : { ...body, color: GREY };
    return { ...r, s, labelStyle, lines: wrap(r.label, totalsWidth - 2 * pad - measure(r.value, s) - 14, labelStyle) };
  });
  const rowHeight = (r) => r.lines.length * LEAD + (r.kind === "due" ? 16 : 5);
  y += 12;
  room(totals.reduce((sum, r) => sum + rowHeight(r), 0));
  for (const r of totals) {
    const height = rowHeight(r), top = y + (r.kind === "due" ? 8 : 2);
    if (r.kind === "due") modern ? fillBox(tx, y, totalsWidth, height, colors.fill) : rule(y + 1, classic ? INK : colors.ink, 1, tx);
    for (const [i, line] of r.lines.entries()) await write(line, tx + pad, top + i * LEAD, r.labelStyle);
    await write(r.value, R - pad, top, r.s, "right");
    y += height;
  }
  for (const [title, text] of [["Payment", doc.payment], ["Notes", doc.notes]]) {
    if (!text) continue;
    y += 18;
    room(LEAD * 2 + 2);
    await write(title, M, y, { ...small, color: colors.ink });
    y += LEAD + 1;
    for (const line of wrap(text, R - M, body)) {
      room(LEAD);
      await write(line, M, y, body);
      y += LEAD;
    }
  }
  const pages = pdf.getPages();
  if (pages.length > 1) {
    const s = { size: 8.5, color: GREY }, name = wrap(`Invoice ${doc.number}`, half * 1.5, s)[0];
    for (const [i, each] of pages.entries()) {
      page = each;
      await write(name, M, H - 38, s);
      await write(`Page ${i + 1} of ${pages.length}`, R, H - 38, s, "right");
    }
  }
  return { bytes: await pdf.save(), pages: pages.length, pictures };
}

// Redraws a PNG or JPG through a canvas, which drops EXIF and other metadata.
// The result is always a PNG, so saving and loading a draft loses nothing.
async function invoiceLogo(blob) {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas"), shrink = Math.min(1, 700 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * shrink));
  canvas.height = Math.max(1, Math.round(bitmap.height * shrink));
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/png");
}
const invoiceToday = () => {
  const now = new Date();
  return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const invoice = {
  id: "invoice",
  name: "Invoice generator",
  desc: "Fill in a form and download a clean PDF invoice, with no signup or watermark.",
  category: "PDF",
  icon: "inv",
  render(root) {
    const wrapField = (name, label, control, hint = "") =>
      `<div class="field" data-field="${name}"><label for="invoice-${name}">${label}</label>${control}${hint ? `<span class="hint" id="invoice-${name}-hint">${hint}</span>` : ""}<span class="error" id="invoice-${name}-error"></span></div>`;
    const about = (name, hint) => `aria-describedby="${hint ? `invoice-${name}-hint ` : ""}invoice-${name}-error"`;
    const input = (name, label, { hint, ...attributes } = {}) =>
      wrapField(name, label, `<input id="invoice-${name}" maxlength="${INVOICE_FIELDS[name][1]}" ${Object.entries({ type: "text", autocomplete: "off", ...attributes }).map(([k, v]) => `${k}="${esc(v)}"`).join(" ")} ${about(name, hint)}>`, hint);
    const area = (name, label, placeholder = "") =>
      wrapField(name, label, `<textarea id="invoice-${name}" class="inv-area" maxlength="${INVOICE_FIELDS[name][1]}" placeholder="${esc(placeholder)}" ${about(name)}></textarea>`);
    const select = (name, label, options, hint) =>
      wrapField(name, label, `<select id="invoice-${name}" ${about(name, hint)}>${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join("")}</select>`, hint);
    const group = (title, body) => `<fieldset class="inv-group"><legend>${title}</legend>${body}</fieldset>`;
    const two = (...fields) => `<div class="grid-two">${fields.join("")}</div>`;
    const decimal = { inputmode: "decimal" }, kinds = [["percent", "%"], ["fixed", "Fixed amount"]];
    root.innerHTML = io(
      pane("in", {
        title: "Invoice details",
        body: group("From",
          input("from-name", "Your name or business") + area("from-address", "Address") +
          two(input("from-email", "Email", { type: "email" }), input("from-phone", "Phone or website")) +
          input("from-taxid", "Tax ID (VAT, GST, EIN)") +
          `<label class="check"><input id="invoice-remember" type="checkbox"> Save my sender details in this browser</label>
          <div class="row"><span class="hint grow" id="invoice-remember-note" role="status"></span><button type="button" class="button small" id="invoice-forget" hidden>Forget saved details</button></div>`) +
        group("Bill to",
          input("to-name", "Client name") + area("to-address", "Address") +
          two(input("to-email", "Email", { type: "email" }), input("to-taxid", "Tax ID"))) +
        group("Details",
          two(input("number", "Invoice number"), input("po", "PO number")) +
          two(input("issued", "Issue date", { type: "date" }), input("due", "Due date", { type: "date" })) +
          select("currency", "Currency", [...Object.keys(INVOICE_CURRENCIES).map((code) => [code, code]), ["custom", "Other"]]) +
          `<div class="grid-two" id="invoice-custom" hidden>${input("code", "Currency code", { placeholder: "CHF" })}${input("symbol", "Symbol (optional)", { placeholder: "Fr." })}</div>
          <span class="hint" id="invoice-currency-note"></span>`) +
        group("Items", `<ol id="invoice-items" class="inv-items" aria-label="Items"></ol><div><button type="button" class="button small" id="invoice-add">Add item</button></div>`) +
        group("Totals",
          two(select("discount-type", "Discount type", kinds), input("discount", "Discount", decimal)) +
          two(select("tax-type", "Tax type", kinds), input("tax", "Tax", decimal)) +
          input("tax-name", "Tax name", { hint: "Shown on the invoice, for example VAT or GST. An item with its own tax % uses that instead of the % here." }) +
          two(input("shipping", "Shipping", { ...decimal, hint: "Added after tax." }), input("paid", "Amount paid", decimal))) +
        group("Payment and notes", area("payment", "Payment terms and instructions", "Bank details, payment link, terms") + area("notes", "Notes")) +
        group("Design",
          two(select("layout", "Layout", Object.entries(INVOICE_LAYOUTS)), select("paper", "Page size", [["a4", "A4"], ["letter", "US Letter"]])) +
          `<div class="field"><label for="invoice-accent">Accent color</label><input id="invoice-accent" type="color"></div>
          <div class="field"><label for="invoice-logo">Logo (PNG or JPG)</label><input id="invoice-logo" type="file" accept="image/png,image/jpeg" aria-describedby="invoice-logo-hint invoice-logo-error"><span class="hint" id="invoice-logo-hint">Redrawn on this device, which removes EXIF data such as location.</span><span class="error" id="invoice-logo-error" role="alert"></span></div>
          <div><button type="button" class="button small" id="invoice-logo-remove" hidden>Remove logo</button></div>`) +
        group("Draft",
          `<div><button type="button" class="button" id="invoice-draft">Download draft (JSON)</button></div>
          <div class="field"><label for="invoice-load">Load a draft</label><input id="invoice-load" type="file" accept="application/json,.json" aria-describedby="invoice-load-hint invoice-load-error"><span class="hint" id="invoice-load-hint">Replaces everything in the form. Nothing here is kept when you leave, so download a draft to continue later.</span><span class="error" id="invoice-load-error" role="alert"></span></div>`),
      }),
      pane("out", {
        title: "Preview",
        body: `<div class="inv-output"><div class="row"><button type="button" class="button primary" id="invoice-run" disabled>Download PDF</button><p class="status grow" id="invoice-status" role="status"></p></div>
          <p class="hint" id="invoice-pictures" hidden>Some of this text uses letters that the built-in PDF fonts do not have. It will look right in the PDF, but as a picture that cannot be selected or searched.</p>
          <div id="invoice-preview" class="inv-preview" role="region" aria-label="Invoice preview" tabindex="0"></div></div>`,
      }),
    );
    const panel = $(root, ".io"), at = (name) => $(panel, `#invoice-${name}`);
    const run = at("run"), status = at("status"), list = at("items");
    let items = [], logo = "", logoTurn = 0, asked = false, ready = false;
    const newItem = () => Object.fromEntries(Object.entries(INVOICE_ITEM).map(([key, [value]]) => [key, value]));
    const read = () => Object.fromEntries(Object.keys(INVOICE_FIELDS).map((name) => [name, at(name).value]));
    const say = (text, state = "") => { status.textContent = text; status.dataset.state = state; };
    // Puts values in the form. A value the control refuses falls back to the default.
    function put(values) {
      for (const [name, [initial, longest]] of Object.entries(INVOICE_FIELDS)) {
        const value = name in values ? values[name] : initial, control = at(name);
        control.value = value.slice(0, longest);
        if (control.tagName === "SELECT" && control.selectedIndex < 0) control.value = initial;
        if (control.type === "color" && !/^#[\da-f]{6}$/i.test(value)) control.value = initial;
      }
    }
    function paintItems(focus) {
      list.innerHTML = items.map((item, i) => {
        const n = i + 1, id = (key) => `item-${i}-${key}`;
        const cell = (key, label, visible) => `<div class="field"><label for="invoice-${id(key)}"><span class="sr-only">Item ${n} </span>${visible}</label><input id="invoice-${id(key)}" data-i="${i}" data-key="${key}" inputmode="decimal" autocomplete="off" maxlength="${INVOICE_ITEM[key][1]}" value="${esc(item[key])}" aria-describedby="invoice-${id(key)}-error"><span class="error" id="invoice-${id(key)}-error"></span></div>`;
        return `<li><div class="inv-item-head"><strong>Item ${n}</strong><span class="button-group"><button type="button" class="button small" data-act="up" data-i="${i}" aria-label="Move item ${n} up" ${i ? "" : "disabled"}>↑</button><button type="button" class="button small" data-act="down" data-i="${i}" aria-label="Move item ${n} down" ${i === items.length - 1 ? "disabled" : ""}>↓</button><button type="button" class="button small" data-act="remove" data-i="${i}" aria-label="Remove item ${n}">✕</button></span></div>
          <div class="field"><label for="invoice-${id("desc")}"><span class="sr-only">Item ${n} </span>Description</label><textarea id="invoice-${id("desc")}" class="inv-desc" rows="2" data-i="${i}" data-key="desc" maxlength="${INVOICE_ITEM.desc[1]}" aria-describedby="invoice-${id("desc")}-error">${esc(item.desc)}</textarea><span class="error" id="invoice-${id("desc")}-error"></span></div>
          <div class="inv-item-numbers">${cell("qty", "quantity", "Quantity")}${cell("price", "unit price", "Unit price")}${cell("tax", "tax", "Tax %")}</div>
          <p class="inv-item-amount">Amount <strong id="invoice-${id("amount")}"></strong></p></li>`;
      }).join("");
      // Painting replaces the controls, so put keyboard focus back where it was.
      if (focus) (list.querySelector(focus) || at("add")).focus();
    }
    function update() {
      const field = read(), doc = prepareInvoice(field, items);
      at("custom").hidden = field.currency !== "custom";
      const code = invoiceCurrency(field), symbol = field.currency === "custom" ? field.symbol.trim() : INVOICE_CURRENCIES[field.currency];
      at("currency-note").textContent = symbol && !WIN_ANSI.test(symbol) && code.prefix ? `The built-in PDF fonts have no ${symbol} sign, so amounts show ${code.code} instead.` : "";
      panel.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
      panel.querySelectorAll("[data-field] .error, .inv-items .error").forEach((el) => { el.textContent = ""; });
      doc.shown = doc.problems.filter((p) => asked || !p.missing);
      for (const { id, text } of doc.shown) {
        at(id).setAttribute("aria-invalid", "true");
        at(`${id}-error`).textContent = text;
      }
      items.forEach((_, i) => { at(`item-${i}-amount`).textContent = doc.lines.find((line) => line.index === i)?.amount || "–"; });
      at("pictures").hidden = WIN_ANSI.test([doc.from.name, doc.to.name, ...doc.from.lines, ...doc.to.lines, doc.number, ...doc.meta.flat(), ...doc.rows.map((r) => r.label), ...doc.lines.map((l) => l.desc), doc.payment, doc.notes].join(" ").replaceAll("\n", " "));
      at("preview").innerHTML = invoicePreview(doc, logo);
      at("logo-remove").hidden = !logo;
      return doc;
    }
    function changed() {
      const { shown } = update();
      if (ready) say(shown.length ? `Fix ${shown.length} field${shown.length === 1 ? "" : "s"}.` : "", shown.length ? "error" : "");
    }
    const fileName = (extension) => `invoice-${at("number").value.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-").replace(/^[-.]+|[-.]+$/g, "") || "draft"}.${extension}`;

    // Sender details: kept only while the box is ticked, and only these five fields.
    const sender = () => {
      try { return JSON.parse(get(INVOICE_KEY, "null")); } catch { return null; }
    };
    function saveSender() {
      save(INVOICE_KEY, JSON.stringify(Object.fromEntries(INVOICE_SENDER.map((name) => [name, at(name).value]))));
      const kept = !!sender();
      at("remember").checked = kept;
      at("forget").hidden = !kept;
      at("remember-note").textContent = kept ? "Saved on this device: name, address, email, phone and tax ID." : "This browser did not allow saving.";
    }
    function forgetSender() {
      try { localStorage.removeItem(INVOICE_KEY); } catch {}
      at("remember").checked = false;
      at("forget").hidden = true;
      at("remember-note").textContent = "Saved details removed from this browser.";
    }
    at("remember").onchange = (e) => (e.target.checked ? saveSender() : forgetSender());
    at("forget").onclick = () => { forgetSender(); at("remember").focus(); };

    panel.oninput = (e) => {
      const { i, key } = e.target.dataset;
      if (key) items[i][key] = e.target.value;
      if (at("remember").checked && INVOICE_SENDER.includes(e.target.id.slice("invoice-".length))) saveSender();
      if (e.target.type !== "file" && e.target.id !== "invoice-remember") changed();
    };
    list.onclick = (e) => {
      const button = e.target.closest("[data-act]");
      if (!button) return;
      const i = Number(button.dataset.i), act = button.dataset.act, j = i + (act === "up" ? -1 : 1);
      let focus;
      if (act === "remove") {
        items.splice(i, 1);
        if (!items.length) items.push(newItem());
        focus = `[data-act="remove"][data-i="${Math.min(i, items.length - 1)}"]`;
      } else {
        [items[i], items[j]] = [items[j], items[i]];
        focus = `[data-i="${j}"][data-act="${act}"]:not([disabled]), [data-i="${j}"][data-act]:not([disabled])`;
      }
      paintItems(focus);
      changed();
    };
    at("add").onclick = () => {
      if (items.length >= INVOICE_MAX_ITEMS) { say(`An invoice can have up to ${INVOICE_MAX_ITEMS} items.`, "error"); return; }
      items.push(newItem());
      paintItems(`#invoice-item-${items.length - 1}-desc`);
      changed();
    };
    at("logo").onchange = async (e) => {
      const file = e.target.files[0], turn = ++logoTurn, error = at("logo-error");
      error.textContent = "";
      if (!file) return;
      try {
        if (!["image/png", "image/jpeg"].includes(file.type)) throw Error("type");
        const picture = await invoiceLogo(file);
        if (turn !== logoTurn) return;
        logo = picture;
        changed();
      } catch {
        if (turn === logoTurn) { error.textContent = "Could not read this image. Choose a PNG or JPG file."; e.target.value = ""; }
      }
    };
    at("logo-remove").onclick = () => {
      logoTurn++;
      logo = at("logo").value = at("logo-error").textContent = "";
      changed();
      at("logo").focus();
    };
    at("draft").onclick = () => {
      download(JSON.stringify({ type: "oply-invoice", version: 1, fields: read(), items, logo }, null, 2), fileName("json"), "application/json");
      say("Draft downloaded.", "ok");
    };
    at("load").onchange = async (e) => {
      const file = e.target.files[0], error = at("load-error");
      error.textContent = "";
      if (!file) return;
      const turn = ++logoTurn;
      try {
        if (file.size > 20 * 1048576) throw Error("size");
        const draft = JSON.parse(await file.text());
        if (draft?.type !== "oply-invoice" || draft.version !== 1 || typeof draft.fields !== "object" || !draft.fields || !Array.isArray(draft.items)) throw Error("shape");
        const strings = (from, spec) => Object.fromEntries(Object.keys(spec).filter((key) => typeof from?.[key] === "string").map((key) => [key, from[key].slice(0, spec[key][1])]));
        const picture = /^data:image\/(png|jpeg);base64,/.test(draft.logo) ? await invoiceLogo(await (await fetch(draft.logo)).blob()) : "";
        if (turn !== logoTurn) return;
        put(strings(draft.fields, INVOICE_FIELDS));
        items = draft.items.slice(0, INVOICE_MAX_ITEMS).map((item) => ({ ...newItem(), ...strings(item, INVOICE_ITEM) }));
        if (!items.length) items.push(newItem());
        logo = picture;
        at("logo").value = at("logo-error").textContent = "";
        asked = false;
        paintItems();
        if (at("remember").checked) saveSender();
        const { shown } = update();
        say(shown.length ? `Draft loaded. Fix ${shown.length} field${shown.length === 1 ? "" : "s"}.` : "Draft loaded.", shown.length ? "error" : "ok");
      } catch {
        error.textContent = "This is not an Oply invoice draft. The form was not changed.";
      }
      e.target.value = "";
    };
    run.onclick = async () => {
      asked = true;
      changed();
      const doc = update();
      if (doc.problems.length) { at(doc.problems[0].id).focus(); return; }
      run.disabled = true;
      say("Creating PDF…", "busy");
      try {
        const name = fileName("pdf"), { bytes, pages, pictures } = await invoicePdf(doc, logo);
        download(bytes, name, "application/pdf");
        say(`Downloaded ${name} (${pages} page${pages === 1 ? "" : "s"}, ${fmt(bytes.length)}${pictures ? `, ${pictures} line${pictures === 1 ? "" : "s"} as pictures` : ""}).`, "ok");
      } catch {
        say("Could not create the PDF. Your details are still here; download a draft to keep them.", "error");
      } finally {
        run.disabled = false;
      }
    };

    const saved = sender();
    put({ issued: invoiceToday(), ...Object.fromEntries(INVOICE_SENDER.filter((name) => typeof saved?.[name] === "string").map((name) => [name, saved[name]])) });
    if (saved) saveSender();
    items = [newItem()];
    paintItems();
    update();
    lib().then(() => { ready = true; run.disabled = false; }).catch(() => say("Could not load the PDF library. Reopen this tool when online.", "error"));
  },
};
export const pdfTools = [pdfmerge, pdfsplit, pdforganize, pdfcompress, pdftext, pdfwatermark, pdfunlock, pdfmeta, img2pdf, invoice, ocr];
