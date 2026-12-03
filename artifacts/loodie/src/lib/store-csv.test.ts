import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStoreCsv, csvCell, isValidTimeZone } from "./store-csv";
const header = "date,firstTimeDownloads,redownloads\n";
test("official report CSV accepts BOM, quoted values and real zero totals", () => {
  assert.deepEqual(parseStoreCsv(`\uFEFF${header}"2001-01-01","12","0"\n`), {
    rows: [{ date: "2001-01-01", firstTimeDownloads: 12, redownloads: 0 }], errors: [],
  });
});
test("malformed, blank, duplicate and formula-like counts cannot silently become downloads", () => {
  for (const line of [
    '2001-01-01,,0', '2001-01-01,1e5,0', '2001-01-01,-1,0',
    '2001-01-01,=12,0', '2001-01-01,100000001,0', '2001-02-30,1,0',
    '2999-01-01,1,0', '1999-01-01,1,0', '2001-01-01,"12"3,0',
    '2001-01-01,"12,0', '2001-01-01,12',
    '2001-01-01,1,0\n2001-01-01,1,0',
  ]) assert.ok(parseStoreCsv(header + line).errors.length > 0, line);
  const overLimit = Array.from({ length: 91 }, (_, i) => `${new Date(Date.UTC(2001, 0, i + 1)).toISOString().slice(0, 10)},0,0`).join("\n");
  assert.ok(parseStoreCsv(header + overLimit).errors.some(e => e.includes("90")));
});
test("CSV exports escape dangerous spreadsheet text and report time zones are validated", () => {
  assert.equal(csvCell(" =SUM(1)"), "' =SUM(1)");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(isValidTimeZone("America/Jamaica"), true);
  assert.equal(isValidTimeZone("invented/zone"), false);
});
