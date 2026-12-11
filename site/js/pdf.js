import { $, esc, loadScript, download, copyButton } from "./common.js";
const lib = () => loadScript("vendor/pdf-lib.min.js", "PDFLib");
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
function parseRanges(text, count) {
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
export const pdfTools = [pdfmerge, pdfsplit, pdforganize, pdfunlock, pdfmeta, img2pdf, ocr];
