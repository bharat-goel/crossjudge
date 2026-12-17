import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReport, completeness } from "../src/report.mjs";
import { PREDICTIONS } from "../src/register.mjs";

// 40 uap replies, 10 cds replies, 6 canaries (all in uap).
const items = [];
for (let i = 0; i < 40; i++) items.push({ id: `uap-release-analyzer/t/${i % 2 ? "treatment" : "control"}/${i}`, suite: "uap-release-analyzer", kind: "reply", task: "t", taskKind: "signal", cond: i % 2 ? "treatment" : "control", rep: i, sonnetRecorded: i % 3 === 0 });
for (let i = 0; i < 10; i++) items.push({ id: `cds-code/t/control/${i}`, suite: "cds-code", kind: "reply", task: "t", taskKind: "signal", cond: "control", rep: i, sonnetRecorded: false });
for (let i = 0; i < 6; i++) items.push({ id: `uap-release-analyzer/t/canary/c${i}`, suite: "uap-release-analyzer", kind: "canary", task: "t", label: `c${i}`, expect: i % 2 ? "PASS" : "FAIL" });

const truth = (it) => (it.kind === "canary" ? it.expect === "PASS" : it.sonnetRecorded);
const rec = (judge, pass, it, verdict) => ({ judge, pass, item: it.id, verdict, unparsed: false, thinking: false, truncated: false, reason: "", raw: "", model: judge, latencyMs: 1, at: "x" });

/** Every judge agrees with Sonnet's recorded verdict, except `flip` lets a test disagree. */
function ledgers(flip = () => false) {
  const L = {};
  for (const judge of ["sonnet", "gemma", "qwen4"]) for (const pass of [1, 2]) {
    L[`${judge}|${pass}`] = items
      .filter((it) => !(judge === "sonnet" && pass === 1 && it.kind === "reply"))
      .map((it) => rec(judge, pass, it, flip(judge, pass, it) ? !truth(it) : truth(it)));
  }
  return L;
}
const registration = { predictions: PREDICTIONS, judges: { sonnet: { model: "claude-sonnet-x" }, gemma: { model: "g" }, qwen4: { model: "q" } } };
const verdictsFn = async () => [{ suite: "uap-release-analyzer", verdict: "claim holds", kC: 1, nC: 2, kT: 2, nT: 2, lo: 1, hi: 2, harm: { kC: 0, nC: 0, kT: 0, nT: 0 } }];
const build = (L) => buildReport({ registration, ledgers: L, items, verdictsFn, B: 200 });

test("sections appear in the spec's goal order", async () => {
  const md = await build(ledgers());
  const order = ["## 1. Canary accuracy", "## 2. Agreement", "## 3. Who stands alone", "## 4. Skill verdicts", "## 5. Predictions", "## Caveats"];
  const at = order.map((h) => md.indexOf(h));
  assert.ok(at.every((x) => x >= 0), JSON.stringify(at));
  assert.deepEqual([...at].sort((a, b) => a - b), at);
});

test("when everyone agrees, P1 and P2 are HIT", async () => {
  const md = await build(ledgers());
  assert.match(md, /\| P1 \|[^\n]*\| HIT \|/);
  assert.match(md, /\| P2 \|[^\n]*\| HIT \|/);
});

test("outside judges consistently agreeing against Sonnet on 12 replies makes P1 a MISS", async () => {
  const md = await build(ledgers((judge, pass, it) => judge !== "sonnet" && it.kind === "reply" && it.suite === "uap-release-analyzer" && it.rep < 12));
  assert.match(md, /\| P1 \|[^\n]*\| MISS \|/);
  assert.match(md, /\| pooled \| 12 \/ 0\.0;/);
});

test("a missing gemma pass-2 item refuses, naming it", () => {
  const L = ledgers();
  L["gemma|2"] = L["gemma|2"].slice(1);
  assert.throws(() => completeness({ ledgers: L, items }), /gemma pass 2.*1 missing.*uap-release-analyzer\/t\/control\/0/s);
});

test("cds-code never enters the pooled figures: it gets its own flagged table", async () => {
  const md = await build(ledgers());
  assert.match(md, /### uap-release-analyzer \+ otel-go \(pooled\), n = 40/);
  assert.match(md, /### cds-code \(separate: most replies contain no code\), n = 10/);
});

test("kappa that is undefined prints as 'undefined', never NaN", async () => {
  const md = await build(ledgers());
  assert.doesNotMatch(md, /NaN/);
  assert.match(md, /undefined/); // cds-code: all FAIL in every judge
});

test("ledger duplicates and skipped lines are reported per pass", async () => {
  const md = await buildReport({ registration, ledgers: ledgers(), items, verdictsFn, B: 100,
    ledgerStats: { "gemma|2": { duplicates: 3, skippedLines: 1 } } });
  assert.match(md, /gemma pass 2:[^;]*3 duplicate records ignored, 1 truncated line skipped/);
});

test("I5: canary accuracy and agreement are also shown per suite, beside the published Sonnet counts", async () => {
  const md = await build(ledgers());
  assert.match(md, /\| sonnet \| 1 \| uap-release-analyzer \| 6\/6 \|[^\n]*\| 34\/38 \|/);
  assert.match(md, /### uap-release-analyzer, n = 40/);
});

test("I5: harm checks appear in the skill verdicts table", async () => {
  const md = await build(ledgers());
  assert.match(md, /\| Harm control \| Harm treatment \|/);
});

test("I2: the report counts ambiguous records whose last-match verdict differs", async () => {
  const L = ledgers();
  L["gemma|1"][0] = { ...L["gemma|1"][0], ambiguous: true, lastVerdict: !L["gemma|1"][0].verdict };
  const md = await build(L);
  assert.match(md, /gemma pass 1:[^;]*1 ambiguous \(1 would flip on the last VERDICT\)/);
});

test("C3: all three judges stably alone at the same rate is a P1 HIT (generic disagreement, not family bias)", async () => {
  const reps = items.filter((i) => i.kind === "reply" && i.suite !== "cds-code");
  const slice = (k) => new Set(reps.filter((_, i) => i % 10 === k).map((i) => i.id));
  const own = { sonnet: slice(0), gemma: slice(1), qwen4: slice(2) };
  // Sonnet's stable quirk must also be in its recorded pass 1, which comes from the items.
  const items2 = items.map((it) => own.sonnet.has(it.id) ? { ...it, sonnetRecorded: !it.sonnetRecorded } : it);
  const L = ledgers((judge, pass, it) => own[judge].has(it.id));
  const md = await buildReport({ registration, ledgers: L, items: items2, verdictsFn, B: 200 });
  assert.match(md, /\| P1 \|[^\n]*\| HIT \|/);
});

test("the caveats state the alone test's measured power, so a HIT is not read as 'no bias at all'", async () => {
  const md = await build(ledgers());
  assert.match(md, /31% of the time/);
});
