import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, appendFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { appendRecord, readLedger, doneKeys, recordedSonnet } from "../src/ledger.mjs";

const rec = (item, verdict = true, over = {}) => ({
  judge: "gemma", pass: 1, item, verdict, unparsed: false, thinking: false, reason: "r",
  raw: "VERDICT: PASS", model: "m", latencyMs: 5, at: "2026-12-16T00:00:00Z", ...over,
});
function tmp() { const d = mkdtempSync(join(tmpdir(), "cj-ledger-")); return { d, p: join(d, "gemma-pass1.jsonl") }; }

test("two appended records round-trip in order", () => {
  const { d, p } = tmp();
  try {
    appendRecord(p, rec("s/t/control/1"));
    appendRecord(p, rec("s/t/control/2", false));
    const { records, duplicates, skippedLines } = readLedger(p);
    assert.deepEqual(records, [rec("s/t/control/1"), rec("s/t/control/2", false)]);
    assert.equal(duplicates, 0);
    assert.equal(skippedLines, 0);
  } finally { rmSync(d, { recursive: true }); }
});

test("a truncated last line (killed mid-append) is skipped and counted", () => {
  const { d, p } = tmp();
  try {
    appendRecord(p, rec("s/t/control/1"));
    appendFileSync(p, '{"judge":"gem');
    const { records, skippedLines } = readLedger(p);
    assert.equal(records.length, 1);
    assert.equal(skippedLines, 1);
  } finally { rmSync(d, { recursive: true }); }
});

test("a malformed line that is not the last one throws: that is corruption", () => {
  const { d, p } = tmp();
  try {
    writeFileSync(p, '{"judge":"gem\n' + JSON.stringify(rec("s/t/control/1")) + "\n");
    assert.throws(() => readLedger(p), /line 1/);
  } finally { rmSync(d, { recursive: true }); }
});

test("the same key twice keeps the first record and counts a duplicate", () => {
  const { d, p } = tmp();
  try {
    appendRecord(p, rec("s/t/control/1", true));
    appendRecord(p, rec("s/t/control/1", false));
    const { records, duplicates } = readLedger(p);
    assert.equal(records.length, 1);
    assert.equal(records[0].verdict, true);
    assert.equal(duplicates, 1);
  } finally { rmSync(d, { recursive: true }); }
});

test("a missing ledger reads as empty", () => {
  assert.deepEqual(readLedger(join(tmpdir(), "cj-does-not-exist.jsonl")), { records: [], duplicates: 0, skippedLines: 0 });
});

test("doneKeys uses judge|pass|item", () => {
  assert.ok(doneKeys([rec("s/t/control/1")]).has("gemma|1|s/t/control/1"));
});

test("recordedSonnet turns reply items into Sonnet pass-1 records and skips canaries", () => {
  const items = [
    { id: "s/t/control/1", kind: "reply", sonnetRecorded: true },
    { id: "s/t/canary/good", kind: "canary", expect: "PASS" },
  ];
  const out = recordedSonnet(items);
  assert.equal(out.length, 1);
  assert.equal(out[0].judge, "sonnet");
  assert.equal(out[0].pass, 1);
  assert.equal(out[0].item, "s/t/control/1");
  assert.equal(out[0].verdict, true);
  assert.match(out[0].model, /not recorded/);
});

test("C1: appending after a truncated last line drops the fragment instead of gluing onto it", () => {
  const { d, p } = tmp();
  try {
    appendRecord(p, rec("s/t/control/1"));
    appendFileSync(p, '{"judge":"gem');
    appendRecord(p, rec("s/t/control/2"));
    appendRecord(p, rec("s/t/control/3"));
    const { records, skippedLines } = readLedger(p);
    assert.deepEqual(records.map((r) => r.item), ["s/t/control/1", "s/t/control/2", "s/t/control/3"]);
    assert.equal(skippedLines, 0);
  } finally { rmSync(d, { recursive: true }); }
});
