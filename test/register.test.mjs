import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { buildRegistration, assertRegistered, RegistrationMismatch, PREDICTIONS, DECISION_RULE } from "../src/register.mjs";
import { loadItems } from "../src/inputs.mjs";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures/audit");
const items = () => loadItems({ skillAudit: FIX, suites: [{ suite: "demo", run: "R1" }] });
const SIB = { nullbench: "a".repeat(40), skillAudit: "b".repeat(40) };
const SRC = "judge source";

function registered(over = {}) {
  const reg = buildRegistration({
    items: items(), nullbenchJudgeSource: SRC, siblings: SIB, sonnetId: "claude-sonnet-x",
    gemmaSampling: { temperature: 1.0, top_k: 64, top_p: 0.95, min_p: 0.0 }, ...over,
  });
  const d = mkdtempSync(join(tmpdir(), "cj-reg-"));
  const p = join(d, "predictions.json");
  writeFileSync(p, JSON.stringify(reg, null, 2));
  return { reg, p, d };
}

test("the registration carries P1-P4 with the spec's thresholds verbatim", () => {
  const { reg, d } = registered();
  rmSync(d, { recursive: true });
  assert.deepEqual(reg.predictions.map((p) => p.id), ["P1", "P2", "P3", "P4"]);
  assert.equal(reg.predictions[0].confirmedIf,
    "pooled (uap + otel-go): Sonnet's excess \"alone\" count is not credibly larger than both gemma's and Qwen4's (the 95% paired-bootstrap interval of Sonnet's excess minus gemma's, or of Sonnet's minus Qwen4's, reaches 0 or below)");
  assert.match(reg.predictions[2].confirmedIf, /pass-1 verdicts/);
  assert.match(reg.predictions[3].confirmedIf, /pass-1 canary accuracy/);
  assert.match(reg.decisionRule, /paired bootstrap/);
  assert.equal(reg.predictions[3].source, "mine: the capability gap should show here");
  assert.deepEqual(reg.counts, { demo: { replies: 4, canaries: 2 } });
  assert.equal(reg.judges.sonnet.model, "claude-sonnet-x");
  assert.match(reg.inputsHash, /^[0-9a-f]{64}$/);
  assert.equal(PREDICTIONS.length, 4);
});

test("assertRegistered passes on unchanged inputs", () => {
  const { p, d } = registered();
  try {
    assert.doesNotThrow(() => assertRegistered({ registrationPath: p, items: items(), nullbenchJudgeSource: SRC, siblings: SIB }));
  } finally { rmSync(d, { recursive: true }); }
});

test("a changed reply is named as an inputsHash mismatch", () => {
  const { p, d } = registered();
  try {
    const changed = items();
    changed[0] = { ...changed[0], reply: changed[0].reply + "!" };
    assert.throws(() => assertRegistered({ registrationPath: p, items: changed, nullbenchJudgeSource: SRC, siblings: SIB }),
      (e) => e instanceof RegistrationMismatch && /inputsHash/.test(e.message));
  } finally { rmSync(d, { recursive: true }); }
});

test("a different nullbench commit is named", () => {
  const { p, d } = registered();
  try {
    assert.throws(() => assertRegistered({ registrationPath: p, items: items(), nullbenchJudgeSource: SRC, siblings: { ...SIB, nullbench: "c".repeat(40) } }),
      /siblings\.nullbench/);
  } finally { rmSync(d, { recursive: true }); }
});

test("a dropped suite is named as counts", () => {
  const { p, d } = registered();
  try {
    assert.throws(() => assertRegistered({ registrationPath: p, items: [], nullbenchJudgeSource: SRC, siblings: SIB }), /counts/);
  } finally { rmSync(d, { recursive: true }); }
});

test("a missing registration refuses with a clear message", () => {
  assert.throws(() => assertRegistered({ registrationPath: join(tmpdir(), "nope.json"), items: items(), nullbenchJudgeSource: SRC, siblings: SIB }),
    /no registration/);
});

import { gemmaSamplingFrom, GEMMA_PUBLISHED } from "../src/register.mjs";

test("gemma sampling comes from the GGUF's defaults, with no note when they match Google's", () => {
  const props = { default_generation_settings: { params: { temperature: 1, top_k: 64, top_p: 0.95, min_p: 0 } } };
  assert.deepEqual(gemmaSamplingFrom(props), { sampling: { temperature: 1, top_k: 64, top_p: 0.95, min_p: 0 }, note: null });
  assert.deepEqual(GEMMA_PUBLISHED, { temperature: 1.0, top_k: 64, top_p: 0.95, min_p: 0.0 });
});

test("when the GGUF's defaults differ from Google's, the GGUF wins and the note says which fields", () => {
  const props = { default_generation_settings: { params: { temperature: 0.8, top_k: 40, top_p: 0.95, min_p: 0.05 } } };
  const { sampling, note } = gemmaSamplingFrom(props);
  assert.equal(sampling.temperature, 0.8);
  assert.match(note, /temperature.*top_k.*min_p/);
});

test("every registered threshold and the decision rule appear verbatim in the spec", async () => {
  const { readFileSync } = await import("node:fs");
  const spec = readFileSync(new URL("../docs/superpowers/specs/2026-12-16-crossjudge-design.md", import.meta.url), "utf8").replace(/\s+/g, " ");
  for (const p of PREDICTIONS) assert.ok(spec.includes(p.confirmedIf), `${p.id} threshold not in the spec`);
  assert.ok(spec.includes(DECISION_RULE), "decision rule not in the spec");
});
