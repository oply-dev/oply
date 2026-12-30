// Run with node --test tests/xlsx.test.mjs or as part of npm test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readWorkbook } from "../site/js/xlsx.js";
import { buildZip } from "../site/js/converters.js";

const open = async (name) => readWorkbook(new Blob([await readFile(new URL("./fixtures/" + name, import.meta.url))]));

test("relationships determine sheet order, with sparse rows, rich text and cached results", async () => {
  const sheets = await open("sheets.xlsx");
  assert.deepEqual(sheets.map((s) => [s.name, s.hidden]), [["Sales & costs", false], ["Dates", true]]);
  const { rows, width, merges, missing } = sheets[0];
  assert.equal(width, 4);
  assert.deepEqual(Array.from(rows[0]), ['Café, "A"\n北 & 南', undefined, "<img src=x>", "=1+1"]);
  assert.equal(rows[1], undefined);
  assert.deepEqual(rows[2], ["2011-07-05T12:00:00", "-12.50", "#N/A", "TRUE"]);
  assert.equal(rows[3][3], "11");
  assert.equal(missing, 1);
  assert.deepEqual(merges, [{ r: 3, c: 0, endRow: 4, endCol: 1 }]);
});

test("dates on both sides of Excel's leap day, a time and an elapsed duration", async () => {
  const [, sheet] = await open("sheets.xlsx");
  assert.deepEqual(sheet.rows, [
    ["1900-02-28", "1900-02-29", "1900-03-01"],
    ["06:00:00", "36:00:00", "FALSE"],
  ]);
});

test("the 1904 epoch applies to date cells but leaves plain numbers alone", async () => {
  const [sheet] = await open("dates-1904.xlsx");
  assert.deepEqual(sheet.rows[0], ["1904-01-01", "2011-07-05T12:00:00", "39267.5"]);
});

test("a ZIP without a workbook and a damaged archive give errors", async () => {
  await assert.rejects(readWorkbook(await buildZip([])), /missing part of the workbook/);
  await assert.rejects(readWorkbook(new Blob(["broken"])), /damaged or incomplete/);
});
