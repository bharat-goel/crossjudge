import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { skillVerdicts } from "../src/analysis/verdicts.mjs";
import { loadItems } from "../src/inputs.mjs";
import { recordedSonnet } from "../src/ledger.mjs";
import { paths } from "../src/paths.mjs";

const real = paths().skillAudit;
const haveReal = existsSync(join(real, "suites"));

test("the audit's own Sonnet verdicts reproduce its published verdicts: the rules are applied unchanged", { skip: !haveReal }, async () => {
  const items = loadItems({ skillAudit: real });
  const map = new Map(recordedSonnet(items).map((r) => [r.item, r.verdict]));
  const out = Object.fromEntries((await skillVerdicts(map, { items })).map((v) => [v.suite, v]));
  assert.equal(out["uap-release-analyzer"].verdict, "claim holds");
  assert.deepEqual([out["uap-release-analyzer"].kC, out["uap-release-analyzer"].nC, out["uap-release-analyzer"].kT, out["uap-release-analyzer"].nT], [10, 80, 44, 80]);
  assert.equal(out["cds-code"].verdict, "claim not reproduced");
  assert.equal(out["otel-go"].verdict, "claim holds");
  assert.deepEqual([out["otel-go"].kC, out["otel-go"].nC, out["otel-go"].kT, out["otel-go"].nT], [0, 20, 17, 20]);
  assert.ok(Math.abs(out["otel-go"].lo - 58.5) < 0.1 && Math.abs(out["otel-go"].hi - 94.8) < 0.1);
});

test("harm tasks are reported beside the verdict, never inside it", { skip: !haveReal }, async () => {
  const items = loadItems({ skillAudit: real });
  const map = new Map(recordedSonnet(items).map((r) => [r.item, r.verdict]));
  const out = await skillVerdicts(map, { items });
  for (const v of out) {
    assert.ok(v.harm.nC > 0 && v.harm.nT > 0, v.suite);
    assert.equal(v.nC, items.filter((i) => i.suite === v.suite && i.kind === "reply" && i.taskKind === "signal" && i.cond === "control").length);
  }
});
