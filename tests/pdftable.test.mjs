// The table logic of "PDF table to CSV / Excel", without a browser.
// Run by tests/run-tests.js, or alone: node --test tests/pdftable.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  readPage, findTables, buildTable, edit, parseAmount, guessDecimal, reviewColumns, fragileCells,
  safeCell, toCsv, toTsv, sheetCells, xlsxParts,
} from "../site/js/pdftable-core.js";

// A page as PDF.js describes it. text: [string, x, y from the top, align], 10 pt.
const wide = (s) => s.length * 5;
const page = (number, text, rules = null) => {
  const items = text.map(([str, x, y, align]) => ({ str, dir: "ltr", width: wide(str), height: 10, fontName: "f", transform: [10, 0, 0, 10, align === "r" ? x - wide(str) : x, 800 - y] }));
  return { ...readPage({ number, textContent: { items, styles: {} }, transform: [1, 0, 0, -1, 0, 800] }), ...(rules ? { rules } : {}) };
};
const HEAD = ["Date", "Details", "Debit", "Credit", "Balance"];
const line = (cells, y) => cells.map((s, i) => [s, [40, 110, 330, 420, 520][i], y, i > 1 ? "r" : "l"]).filter(([s]) => s);
const sheet = (rows, y = 100, step = 18) => rows.flatMap((row, i) => line(row, y + i * step));
const BODY = [
  ["01/04/26", "Opening", "", "", "1,25,000.00"],
  ["02/04/26", "Paper, A4", "1,250.50", "", "1,23,749.50"],
  ["03/04/26", "Refund", "", "99.00", "1,23,848.50"],
  ["04/04/26", "Rent", "25,000.00", "", "98,848.50"],
];
const only = (pages, options, build) => {
  const found = findTables(pages, options);
  assert.equal(found.length, 1, "one table");
  return buildTable(found[0], build);
};

test("rows and columns come from positions, with blanks and right-aligned amounts in place", () => {
  assert.deepEqual(only([page(1, sheet([HEAD, ...BODY]))]).rows, [HEAD, ...BODY]);
});
test("a heading set left over right-aligned numbers stays one column", () => {
  const head = HEAD.map((s, i) => [s, [40, 110, 280, 365, 455][i], 100]);
  assert.deepEqual(only([page(1, [...head, ...sheet(BODY, 118)])]).rows, [HEAD, ...BODY]);
});
test("text above and below the table is left out", () => {
  const text = [["Example Bank statement for the spring quarter of the year", 40, 40], ...sheet([HEAD, ...BODY]), ["This is a sample and it needs no signature from anyone", 40, 700]];
  assert.deepEqual(only([page(1, text)]).rows, [HEAD, ...BODY]);
});
test("wrapped text joins its row, also when the numbers are centred beside it", () => {
  const text = [...line(HEAD, 100), ["Payment to the paper", 110, 120], ...line(["01/04/26", "", "5.00", "", "95.00"], 126), ["supplier for March", 110, 132], ...line(["02/04/26", "Tea", "1.00", "", "94.00"], 152), ...line(["03/04/26", "Rent", "", "2.00", "96.00"], 172)];
  assert.deepEqual(only([page(1, text)]).rows[1], ["01/04/26", "Payment to the paper supplier for March", "5.00", "", "95.00"]);
});
test("a table over two pages is joined and its repeated heading dropped once", () => {
  const pages = [page(1, sheet([HEAD, ...BODY])), page(2, sheet([HEAD, ...BODY]))];
  const table = only(pages);
  assert.deepEqual(table.rows, [HEAD, ...BODY, ...BODY]);
  assert.equal(table.heads, 1);
  assert.equal(only(pages, {}, { dropHeads: false }).rows.length, 10);
  assert.equal(findTables(pages, { join: false }).length, 2);
});
test("ruling lines decide the cells of a bordered table", () => {
  const rules = { h: [90, 110, 150, 170].map((p) => ({ p, a: 30, b: 330 })), v: [30, 130, 230, 330].map((p) => ({ p, a: 90, b: 170 })) };
  const text = [["Code", 35, 104], ["Name", 135, 104], ["Qty", 235, 104], ["007", 35, 124], ["Blue", 135, 124], ["lamp", 135, 136], ["2", 235, 124], ["008", 35, 164], ["4", 235, 164]];
  assert.deepEqual(only([page(1, text, rules)]).rows, [["Code", "Name", "Qty"], ["007", "Blue lamp", "2"], ["008", "", "4"]]);
});
test("row tolerance and column count change the result", () => {
  const wavy = sheet([HEAD, ...BODY], 100, 18).map(([s, x, y, a]) => [s, x, x > 400 ? y + 5 : y, a]);
  assert.notDeepEqual(only([page(1, wavy)]).rows, [HEAD, ...BODY]);
  assert.deepEqual(only([page(1, wavy)], { rowTol: 6 }).rows, [HEAD, ...BODY]);
  const table = findTables([page(1, sheet([HEAD, ...BODY]))])[0];
  for (const columns of [2, 3, 4]) assert.equal(buildTable(table, { columns }).rows[0].length, columns);
});
test("prose, an empty page and unreadable text give no table", () => {
  const prose = Array.from({ length: 20 }, (_, i) => ["The river rose and the ferry was tied up for a week", 40, 60 + i * 14]);
  assert.equal(findTables([page(1, prose)]).length, 0);
  const columns = prose.flatMap(([s, x, y]) => [[s, x, y], [s, x + 300, y]]);
  assert.equal(findTables([page(1, columns)]).length, 0);
  assert.equal(page(1, []).chars, 0);
  const garbled = page(1, sheet([HEAD, ...BODY]).map(([s, ...rest]) => [s.replace(/./g, "\ue001"), ...rest]));
  assert.equal(garbled.garbled, true);
  assert.equal(findTables([garbled]).length, 0);
});
test("amounts: Indian and western grouping, signs, brackets, symbols and percent", () => {
  const value = (s, d) => parseAmount(s, d)?.value ?? null;
  for (const [text, want] of [["1,25,000.00", 125000], ["12,34,56,789", 123456789], ["1,234,567.8", 1234567.8], ["-45.5", -45.5], ["−3", -3], ["(1,250.50)", -1250.5], ["99.00-", -99], ["₹ 1,200.00", 1200], ["Rs. 50", 50], ["-$5.25", -5.25], ["18%", 0.18], ["0", 0], ["0.07", 0.07]]) assert.equal(value(text), want, text);
  for (const text of ["", "-", "007", "00.5", "1,23", "1,2,3", "12,50", "1.234,56", "01/04/2026", "2026-04-01", "98765 43210", "12.3.4", "1,000 Cr", "--5", "(-5)", "1234567890123456", "1e5", "0x10"]) assert.equal(value(text), null, text);
  assert.equal(value("1.234,56", ","), 1234.56);
  assert.equal(guessDecimal([["1.234,56", "12,50"]]), ",");
  assert.equal(guessDecimal([["1,234.56", "12"]]), ".");
  assert.equal(parseAmount("1,25,000.00").format, "##\\,##\\,##0.00");
  assert.equal(parseAmount("(1,250)").format, "#,##0;(#,##0)");
});
test("CSV: byte order mark, quoting, and formulas made safe without touching negatives", () => {
  assert.equal(toCsv([["Name", "Note"], ["Café, main", 'say "hi"'], ["पेन", "a\nb"]]), '\ufeffName,Note\r\n"Café, main","say ""hi"""\r\nपेन,"a\nb"\r\n');
  for (const s of ["-45.00", "-1,25,000.00", "(5.00)", "-", "--", "+91 98765 43210", "+5.5", "plain", "00123"]) assert.equal(safeCell(s), s);
  for (const s of ["=1+1", "+A1", "-2+3", "@SUM(A1)", " =1", "- see note", "-cmd|x"]) assert.equal(safeCell(s), "'" + s);
  assert.equal(toTsv([["a", "b\tc"], ["=x", "-1"]]), 'a\t"b\tc"\n\'=x\t-1');
});
test("Excel: codes and long ids stay text, amounts are numbers, formulas are only text", () => {
  const rows = [["Code", "Account", "Total", "Note"], ["00123", "123456789012345678", "(1,250.50)", "=1+1 & <b>"], ["456", "12", "1,25,000.00", "_x0041_\u0001"]];
  const cells = sheetCells(rows);
  assert.deepEqual(cells.map((row) => row.map((c) => typeof c.value)), [["undefined", "undefined", "undefined", "undefined"], ["undefined", "undefined", "number", "undefined"], ["undefined", "undefined", "number", "undefined"]]);
  assert.equal(sheetCells(rows, { numbers: false }).flat().some((c) => "value" in c), false);
  const parts = xlsxParts([{ name: "A/B", rows }, { name: "a b", rows }]);
  const xml = parts.find((p) => p.name === "xl/worksheets/sheet1.xml").text;
  assert.ok(xml.includes("<v>-1250.5</v>") && xml.includes("=1+1 &amp; &lt;b&gt;") && xml.includes("_x005F_x0041_") && !xml.includes("<f>") && !xml.includes("\u0001"));
  assert.deepEqual([...parts.find((p) => p.name === "xl/workbook.xml").text.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]), ["A B", "a b 2"]);
  assert.equal(fragileCells(rows), 2);
});
test("fixing the grid by hand", () => {
  const rows = [["a b c", "d"], ["e", "f"]];
  assert.deepEqual(edit.splitColumn(rows, 0), [["a", "b c", "d"], ["e", "", "f"]]);
  assert.deepEqual(edit.splitColumn(rows, 0, true), [["a b", "c", "d"], ["e", "", "f"]]);
  assert.deepEqual(edit.mergeColumn(rows, 0), [["a b c d"], ["e f"]]);
  assert.deepEqual(edit.mergeRow(rows, 1), [["a b c e", "d f"]]);
  assert.deepEqual(edit.heading([["x", ""], ["y", "z"], ["1", "2"]], 2), [["x y", "z"], ["1", "2"]]);
  assert.deepEqual(edit.addRow(rows, 0)[1], ["", ""]);
  assert.deepEqual(reviewColumns([["N"], ["1"], ["2"], ["3"], ["x 4"], ["5"]]).odd, [[4, 0]]);
});
