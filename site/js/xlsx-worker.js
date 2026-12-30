import { buildZip, csvCell } from "./converters.js";
import { readWorkbook } from "./xlsx.js";

let sheets = [];

// Expand only the requested rectangle, without changing the original cells.
function* grid(sheet, expand, preview = false) {
  const height = preview ? Math.min(100, sheet.rows.length) : sheet.rows.length;
  const width = preview ? Math.min(50, sheet.width) : sheet.width;
  const rows = sheet.rows.slice(0, height);
  if (expand) {
    for (const { r, c, endRow, endCol } of sheet.merges) {
      if (c >= width || r >= height) continue;
      const value = sheet.rows[r]?.[c] ?? "";
      for (let i = r; i <= endRow && i < height; i++) {
        if (rows[i] === sheet.rows[i]) rows[i] = rows[i]?.slice(0, width) ?? [];
        for (let j = c; j <= endCol && j < width; j++) rows[i][j] = value;
      }
    }
  }
  for (let i = 0; i < height; i++) {
    yield Array.from({ length: width }, (_, j) => rows[i]?.[j] ?? "");
  }
}

function delimited(sheet, { expand, separator, guard, bom }, budget) {
  const lines = [];
  for (const row of grid(sheet, expand)) {
    const cells = row.map((value) => {
      // Keep negative numbers numeric even when guarding formula-like text.
      const safe = guard && !/^-\d+(\.\d+)?(e[+-]?\d+)?$/i.test(value);
      const field = csvCell(value, safe, separator);
      budget.left -= field.length + 1;
      if (budget.left < 0) throw new Error("The export is too large. Try one sheet or turn off merged cell expansion.");
      return field;
    });
    lines.push(cells.join(separator) + "\r\n");
  }
  return new TextEncoder().encode((bom ? "\uFEFF" : "") + lines.join(""));
}

async function save(options) {
  const { all, index, separator } = options;
  const ext = separator === "\t" ? ".tsv" : ".csv";
  const entries = [];
  const budget = { left: 64 * 1024 * 1024 };
  for (const sheet of all ? sheets : [sheets[index]]) {
    const name = sheet.name.replace(/[\\/:*?"<>|\x00-\x1F]/g, "_").replace(/[. ]+$/, "") || "Sheet";
    postMessage({ status: `Preparing ${sheet.name}…` });
    entries.push({
      name: (all ? `${entries.length + 1} - ` : "") + name + ext,
      data: delimited(sheet, options, budget),
    });
  }
  if (all) return { file: await buildZip(entries), name: "worksheets.zip" };
  const type = separator === "\t" ? "text/tab-separated-values" : "text/csv";
  return { file: new Blob([entries[0].data], { type: type + ";charset=utf-8" }), name: entries[0].name };
}

self.onmessage = async ({ data }) => {
  try {
    if (data.file) {
      sheets = [];
      sheets = await readWorkbook(data.file, (name, row) => {
        postMessage({ status: row ? `Reading ${name}… ${row.toLocaleString()} rows` : `Reading ${name}…` });
      });
      postMessage({ sheets: sheets.map(({ name, hidden }) => ({ name, hidden })) });
    } else if (data.preview) {
      const sheet = sheets[data.index];
      const rows = Array.from(grid(sheet, data.expand, true), (row) =>
        row.map((value) => value.length > 256 ? value.slice(0, 255) + "…" : value),
      );
      postMessage({ rows, height: sheet.rows.length, width: sheet.width, missing: sheet.missing });
    } else {
      postMessage(await save(data));
    }
  } catch (err) {
    postMessage({ error: err.message || "Could not read this workbook." });
  }
};
