import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, cpSync, mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { loadItems, inputsHash, taskSpec, SUITES } from "../src/inputs.mjs";
import { paths } from "../src/paths.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, "fixtures/audit");
const DEMO = [{ suite: "demo", run: "R1" }];

function copyFixture() {
  const d = mkdtempSync(join(tmpdir(), "cj-audit-"));
  cpSync(FIX, d, { recursive: true });
  return d;
}

test("loadItems reads 4 replies and 2 canaries with the documented ids", () => {
  const items = loadItems({ skillAudit: FIX, suites: DEMO });
  const replies = items.filter((i) => i.kind === "reply");
  const canaries = items.filter((i) => i.kind === "canary");
  assert.equal(replies.length, 4);
  assert.equal(canaries.length, 2);
  assert.ok(items.some((i) => i.id === "demo/t-sig/control/1"));
  assert.ok(items.some((i) => i.id === "demo/t-sig/canary/good"));
  const c = items.find((i) => i.id === "demo/t-sig/canary/bad");
  assert.equal(c.expect, "FAIL");
  assert.equal(c.reply, "canary bad");
});

test("sonnetRecorded mirrors records.json and taskKind comes from nullbench.json", () => {
  const items = loadItems({ skillAudit: FIX, suites: DEMO });
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(byId["demo/t-sig/control/1"].sonnetRecorded, false);
  assert.equal(byId["demo/t-sig/treatment/1"].sonnetRecorded, true);
  assert.equal(byId["demo/t-sig/control/1"].taskKind, "signal");
  assert.equal(byId["demo/audit-harm-routine/control/1"].taskKind, "harm");
  assert.equal(byId["demo/t-sig/control/1"].reply, "reply t-sig__control__1\n");
});

test("a reply listed in records.json but missing on disk throws, naming the path", () => {
  const d = copyFixture();
  try {
    rmSync(join(d, "suites/demo/results/R1/raw/t-sig__treatment__1.txt"));
    assert.throws(() => loadItems({ skillAudit: d, suites: DEMO }), /t-sig__treatment__1\.txt/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("taskSpec returns prompt and rubric", () => {
  const t = taskSpec(FIX, "demo", "t-sig");
  assert.equal(t.prompt, "Q sig");
  assert.equal(t.verify.rubric, "R sig");
});

test("inputsHash is stable and moves on a one-character change", () => {
  const judgeSrc = "judge source";
  const a = inputsHash(loadItems({ skillAudit: FIX, suites: DEMO }), { skillAudit: FIX, nullbenchJudgeSource: judgeSrc });
  const b = inputsHash(loadItems({ skillAudit: FIX, suites: DEMO }), { skillAudit: FIX, nullbenchJudgeSource: judgeSrc });
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  const d = copyFixture();
  try {
    writeFileSync(join(d, "suites/demo/results/R1/raw/t-sig__control__1.txt"), "reply t-sig__control__1!\n");
    const c = inputsHash(loadItems({ skillAudit: d, suites: DEMO }), { skillAudit: d, nullbenchJudgeSource: judgeSrc });
    assert.notEqual(a, c);
    const e = inputsHash(loadItems({ skillAudit: FIX, suites: DEMO }), { skillAudit: FIX, nullbenchJudgeSource: judgeSrc + "x" });
    assert.notEqual(a, e);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

const real = paths().skillAudit;
test("the real inputs are 380 replies and 74 canaries", { skip: !existsSync(join(real, "suites")) }, () => {
  const items = loadItems({ skillAudit: real, suites: SUITES });
  const count = (suite, kind) => items.filter((i) => i.suite === suite && i.kind === kind).length;
  assert.deepEqual(
    SUITES.map(({ suite }) => [suite, count(suite, "reply"), count(suite, "canary")]),
    [["uap-release-analyzer", 180, 38], ["cds-code", 120, 26], ["otel-go", 80, 10]],
  );
});
