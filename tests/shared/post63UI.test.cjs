require("../loadStudy.cjs");
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  ts = require("typescript");
require.extensions[".tsx"] = (m, f) =>
  m._compile(
    ts.transpileModule(fs.readFileSync(f, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    f,
  );
const { formatEditedTime, localDate } = require("../../src/lib/editedTime.ts");
const { isSupportedPage } = require("../../src/lib/types.ts");
test("shared time formatting: minute/hour/local calendar days through day three, day four YYYY/MM/DD, future and invalid values", () => {
  const previous = process.env.TZ;
  process.env.TZ = "Asia/Taipei";
  try {
    const now = new Date(2026, 9, 15, 12, 0).getTime();
    assert.equal(formatEditedTime(now - 5 * 60000, now, "zh-TW"), "5 分鐘前");
    assert.equal(formatEditedTime(now - 2 * 3600000, now, "zh-TW"), "2 小時前");
    for (const days of [1, 2, 3])
      assert.equal(
        formatEditedTime(now - days * 86400000, now, "zh-TW"),
        `${days} 天前`,
      );
    assert.equal(
      formatEditedTime(now - 4 * 86400000, now, "zh-TW"),
      "2026/10/11",
    );
    assert.equal(formatEditedTime(now + 30000, now, "zh-TW"), "剛剛");
    assert.equal(formatEditedTime(now + 86400000, now, "zh-TW"), "2026/10/16");
    assert.equal(formatEditedTime(NaN, now, "en"), "—");
    assert.equal(localDate(NaN), "—");
    assert.equal(localDate(Date.parse("2026-10-14T17:00:00Z")), "2026/10/15");
    assert.equal(formatEditedTime(now - 5 * 60000, now, "en"), "5 minutes ago");
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
test("time cutoff follows local midnight rather than UTC and remains stable across a DST transition", () => {
  const previous = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const now = new Date(2026, 10, 3, 12, 0).getTime(),
      three = new Date(2026, 9, 31, 12, 0).getTime(),
      four = new Date(2026, 9, 30, 12, 0).getTime();
    assert.equal(formatEditedTime(three, now, "zh-TW"), "3 天前");
    assert.equal(formatEditedTime(four, now, "zh-TW"), "2026/10/30");
    const before = new Date(2026, 9, 15, 23, 59).getTime(),
      after = new Date(2026, 9, 16, 0, 1).getTime();
    assert.equal(formatEditedTime(before, after, "zh-TW"), "2 分鐘前");
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
test("retired pages and private records are excluded from active workspaces", () => {
  for (const kind of ["creative", "novel_chapter", "note", "document", "presentation", "web", "score", "credentials"]) assert.equal(isSupportedPage({ kind }), false);
  for (const kind of ["quick_note", "study_set", "todo", "counter", "draw"]) assert.equal(isSupportedPage({ kind }), true);
});
