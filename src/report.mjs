// RESULTS.md: the spec's five goals, in order, then the caveats. Refuses to run on an
// incomplete set of passes rather than print a figure from part of the data.
import { agreementOn, kappaOn, bootstrap } from "./analysis/agreement.mjs";
import { aloneTest } from "./analysis/alone.mjs";
import { skillVerdicts } from "./analysis/verdicts.mjs";
import { recordedSonnet } from "./ledger.mjs";
import { nb } from "./nullbench.mjs";

export const JUDGES = ["sonnet", "gemma", "qwen4"];
export const POOLED = ["uap-release-analyzer", "otel-go"];
export const SEPARATE = ["cds-code"];
/** Sonnet's canary results as the audit published them (per-canary verdicts were not recorded). */
export const PUBLISHED_SONNET_CANARIES = { "uap-release-analyzer": [34, 38], "cds-code": [23, 26], "otel-go": [9, 10] };

const expectedFor = (judge, pass, items) =>
  judge === "sonnet" && pass === 1 ? items.filter((i) => i.kind === "canary") : items;

/** Throws naming every judge/pass with missing items. */
export function completeness({ ledgers, items }) {
  const problems = [];
  for (const judge of JUDGES) for (const pass of [1, 2]) {
    const have = new Set((ledgers[`${judge}|${pass}`] ?? []).map((r) => r.item));
    const missing = expectedFor(judge, pass, items).filter((i) => !have.has(i.id)).map((i) => i.id);
    if (missing.length) problems.push(`${judge} pass ${pass}: ${missing.length} missing (first: ${missing[0]})`);
  }
  if (problems.length) throw new Error(`incomplete, not writing RESULTS.md:\n  ${problems.join("\n  ")}`);
}

const pct = (x) => (x === undefined ? "undefined" : `${(100 * x).toFixed(1)}%`);
const num = (x, d = 2) => (x === undefined ? "undefined" : x.toFixed(d));
const iv = (b, f) => (b.lo === undefined ? "" : ` [${f(b.lo)}, ${f(b.hi)}]`);

export async function buildReport({ registration, ledgers, items, verdictsFn = skillVerdicts, B = 2000, seed = 20261216, ledgerStats = {} }) {
  completeness({ ledgers, items });
  const replies = items.filter((i) => i.kind === "reply");
  const canaries = items.filter((i) => i.kind === "canary");
  const toMap = (recs) => new Map(recs.map((r) => [r.item, r.verdict]));
  const V = {};
  for (const judge of JUDGES) for (const pass of [1, 2]) {
    const recs = [...(ledgers[`${judge}|${pass}`] ?? [])];
    if (judge === "sonnet" && pass === 1) recs.push(...recordedSonnet(items));
    V[`${judge}|${pass}`] = toMap(recs);
  }
  const L = [];
  const w = (s = "") => L.push(s);
  w("# crossjudge results");
  w();
  w(`Judges: Sonnet \`${registration.judges.sonnet.model}\` (pass 1 on replies = the audit's recorded verdicts), gemma \`${registration.judges.gemma.model}\`, Qwen4 \`${registration.judges.qwen4.model}\`. ${replies.length} replies, ${canaries.length} canaries.`);
  w();

  // 1. Canaries
  w("## 1. Canary accuracy");
  w();
  w("| Judge | Pass | Suite | Correct | Accuracy (95% Wilson) | Published Sonnet (audit) |");
  w("|---|---|---|---|---|---|");
  const acc = {};
  const suitesWithCanaries = [...new Set(canaries.map((c) => c.suite))];
  for (const judge of JUDGES) for (const pass of [1, 2]) {
    const m = V[`${judge}|${pass}`];
    for (const suite of [...suitesWithCanaries, "all"]) {
      const cs = suite === "all" ? canaries : canaries.filter((c) => c.suite === suite);
      const k = cs.filter((c) => m.get(c.id) === (c.expect === "PASS")).length;
      const n = cs.length;
      if (suite === "all") acc[`${judge}|${pass}`] = k / n;
      const wi = nb.wilson(k, n);
      const pub = judge === "sonnet" && PUBLISHED_SONNET_CANARIES[suite] ? PUBLISHED_SONNET_CANARIES[suite].join("/") : "";
      w(`| ${judge} | ${pass} | ${suite} | ${k}/${n} | ${pct(k / n)} [${pct(wi.lo)}, ${pct(wi.hi)}] | ${pub} |`);
    }
  }
  w("\nThe audit published Sonnet's canary totals only; a difference from the new count is reported, not reconciled.");
  w();

  // 2. Agreement
  w("## 2. Agreement");
  w();
  w("Off-diagonal: pass-1 agreement between two judges, then κ. Diagonal: the judge against itself (pass 1 vs pass 2), its noise floor. 95% bootstrap intervals over replies.");
  const strata = [
    [`uap-release-analyzer + otel-go (pooled)`, replies.filter((i) => POOLED.includes(i.suite))],
    ...POOLED.map((s) => [s, replies.filter((i) => i.suite === s)]),
    [`cds-code (separate: most replies contain no code)`, replies.filter((i) => SEPARATE.includes(i.suite))],
  ];
  for (const [name, its] of strata) {
    if (!its.length) continue;
    const ids = its.map((i) => i.id);
    w();
    w(`### ${name}, n = ${ids.length}`);
    w();
    w(`| | ${JUDGES.join(" | ")} |`);
    w(`|---|${JUDGES.map(() => "---").join("|")}|`);
    for (const a of JUDGES) {
      const cells = JUDGES.map((b) => {
        const [x, y] = a === b ? [V[`${a}|1`], V[`${a}|2`]] : [V[`${a}|1`], V[`${b}|1`]];
        const ag = bootstrap(ids, (s) => agreementOn(x, y, s), { B, seed });
        const ka = bootstrap(ids, (s) => kappaOn(x, y, s), { B, seed });
        return `${pct(ag.point)}${iv(ag, pct)}; κ ${num(ka.point)}${iv(ka, num)}`;
      });
      w(`| **${a}** | ${cells.join(" | ")} |`);
    }
  }
  w();

  // 3. Sonnet alone
  w("## 3. Who stands alone");
  w();
  w(registration.decisionRule ?? "");
  w();
  w("Each cell: observed / expected from noise, then observed minus expected with its 95% interval. The last columns compare Sonnet's excess with each other judge's (paired bootstrap).");
  w();
  w("| Replies | Sonnet alone | gemma alone | Qwen4 alone | Sonnet − gemma | Sonnet − Qwen4 | Claude-specific | Sonnet PASS / FAIL when alone |");
  w("|---|---|---|---|---|---|---|---|");
  const pooled = replies.filter((i) => POOLED.includes(i.suite));
  const alone = {};
  const cell = (r) => `${r.observed} / ${num(r.expected, 1)}; ${num(r.excess, 1)} [${num(r.lo, 1)}, ${num(r.hi, 1)}]`;
  const diff = (d) => `${num(d.point, 1)} [${num(d.lo, 1)}, ${num(d.hi, 1)}]`;
  for (const [name, its] of [["pooled", pooled], ["control", pooled.filter((i) => i.cond === "control")], ["treatment", pooled.filter((i) => i.cond === "treatment")], ["cds-code (separate)", replies.filter((i) => SEPARATE.includes(i.suite))]]) {
    if (!its.length) continue;
    const r = aloneTest({ sonnet: [V["sonnet|1"], V["sonnet|2"]], gemma: [V["gemma|1"], V["gemma|2"]], qwen4: [V["qwen4|1"], V["qwen4|2"]], itemIds: its.map((i) => i.id), B, seed });
    alone[name] = r;
    const S = r.judges.sonnet;
    w(`| ${name} | ${cell(S)} | ${cell(r.judges.gemma)} | ${cell(r.judges.qwen4)} | ${diff(r.vs.gemma)} | ${diff(r.vs.qwen4)} | ${r.claudeSpecific ? "**yes**" : "no"} | ${S.direction.pass} / ${S.direction.fail} |`);
  }
  if (alone.pooled) w(`\nNoise rates (pooled; 0.500 means the judge disagreed with itself at least half the time): Sonnet ${num(alone.pooled.rates.sonnet, 3)}, gemma ${num(alone.pooled.rates.gemma, 3)}, Qwen4 ${num(alone.pooled.rates.qwen4, 3)}.`);
  w();

  // 4. Skill verdicts
  w("## 4. Skill verdicts");
  w();
  w("Each suite's registered rule from skill-audit, unchanged, applied to each judge's pass-1 verdicts.");
  w();
  w("| Suite | Judge | Control | Treatment | 95% CI (pp) | Verdict | Differs from audit | Harm control | Harm treatment |");
  w("|---|---|---|---|---|---|---|---|---|");
  const base = Object.fromEntries((await verdictsFn(V["sonnet|1"], { items })).map((v) => [v.suite, v.verdict]));
  let flips = 0;
  for (const judge of JUDGES) {
    for (const v of await verdictsFn(V[`${judge}|1`], { items })) {
      const differs = v.verdict !== base[v.suite];
      if (differs && judge !== "sonnet") flips++;
      w(`| ${v.suite} | ${judge} | ${v.kC}/${v.nC} | ${v.kT}/${v.nT} | [${num(v.lo, 1)}, ${num(v.hi, 1)}] | ${v.verdict} | ${differs ? "**yes**" : "no"} | ${v.harm.kC}/${v.harm.nC} | ${v.harm.kT}/${v.harm.nT} |`);
    }
  }
  w();

  // 5. Predictions
  w("## 5. Predictions");
  w();
  w("Registered before the first judge call (`predictions.json`).");
  w();
  w("| # | Prediction | Confirmed if | Result |");
  w("|---|---|---|---|");
  const hit = {
    P1: alone.pooled ? !alone.pooled.claudeSpecific : undefined,
    P2: alone.control && alone.treatment ? !alone.control.claudeSpecific && !alone.treatment.claudeSpecific : undefined,
    P3: flips === 0,
    P4: acc["sonnet|1"] >= acc["gemma|1"] && acc["sonnet|1"] >= acc["qwen4|1"],
  };
  for (const p of registration.predictions) w(`| ${p.id} | ${p.text} | ${p.confirmedIf} | ${hit[p.id] === undefined ? "n/a" : hit[p.id] ? "HIT" : "MISS"} |`);
  w();

  // Caveats
  w("## Caveats");
  w();
  w("- Both local judges are much smaller than Sonnet. Outside judges agreeing against Sonnet is a pattern, not proof Sonnet was wrong; canaries are the only ground truth.");
  w("- Sonnet judged through the `claude` CLI, which carries Claude Code's own system prompt. The local judges got the identical judge prompt with no system prompt. That difference cannot be removed.");
  w("- Reasoning was off for every judge.");
  w("- The alone test is built not to cry wolf: in simulation at 260 replies it called Claude-specific grading in at most 1% of runs when no judge family was favoured, including when every judge had stable quirks of its own. The price is power: a Sonnet blind spot twice as large as the other judges' (12% of replies vs 6%) was caught only 31% of the time, three times as large (18%) 76.5% of the time. A HIT on P1 or P2 rules out a large Claude-specific effect, not a small one.");
  w("- The audit did not record Sonnet's full model ID, so Sonnet's self-agreement (recorded pass 1 vs a new pass 2) measures drift plus noise, not noise alone.");
  const flags = JUDGES.flatMap((judge) => [1, 2].map((pass) => {
    const rs = ledgers[`${judge}|${pass}`] ?? [];
    const st = ledgerStats[`${judge}|${pass}`] ?? { duplicates: 0, skippedLines: 0 };
    const amb = rs.filter((r) => r.ambiguous);
    const flip = amb.filter((r) => r.lastVerdict !== null && r.lastVerdict !== undefined && r.lastVerdict !== r.verdict).length;
    return `${judge} pass ${pass}: ${rs.filter((r) => r.unparsed).length} unparsed, ${rs.filter((r) => r.thinking).length} with reasoning text, ` +
      `${amb.length} ambiguous (${flip} would flip on the last VERDICT), ` +
      `${rs.filter((r) => r.truncated).length} truncated, ${st.duplicates} duplicate records ignored, ${st.skippedLines} truncated line skipped`;
  }));
  w(`- Per pass: ${flags.join("; ")}.`);
  return L.join("\n") + "\n";
}
