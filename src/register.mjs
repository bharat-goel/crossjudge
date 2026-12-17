// Pre-registration: the predictions, and a fingerprint of every input, committed before
// the first judge call. The runner refuses to start if anything it would read differs.
import { readFileSync, existsSync } from "node:fs";
import { inputsHash } from "./inputs.mjs";
import { LOCAL } from "./local.mjs";

/** The spec's Predictions table, verbatim. */
export const PREDICTIONS = [
  { id: "P1", text: "Sonnet's disagreements with outside judges are noise, not family bias",
    confirmedIf: "pooled (uap + otel-go): Sonnet's excess \"alone\" count is not credibly larger than both gemma's and Qwen4's (the 95% paired-bootstrap interval of Sonnet's excess minus gemma's, or of Sonnet's minus Qwen4's, reaches 0 or below)",
    source: "user" },
  { id: "P2", text: "No arm-specific Sonnet bias",
    confirmedIf: "the same holds separately for control and for treatment",
    source: 'user, by implication: a bias in one arm is what would make Sonnet "not fine" for a delta' },
  { id: "P3", text: "No audit verdict flips",
    confirmedIf: "each skill's verdict (holds / not reproduced), from each judge's pass-1 verdicts, is the same under gemma and under Qwen4 as under Sonnet",
    source: "user, by implication" },
  { id: "P4", text: "Sonnet is the most accurate judge on canaries",
    confirmedIf: "Sonnet's pass-1 canary accuracy is at least each local judge's pass-1 canary accuracy (point estimate)",
    source: "mine: the capability gap should show here" },
];

export const DECISION_RULE =
  "A judge stands alone on a reply when the other two judges agree with each other and it differs. For each judge, " +
  "its self-disagreement rate (pass 1 vs pass 2) is its noise rate; assuming the three judges err independently at " +
  "those rates, compute each judge's expected alone count, and its excess: observed minus expected. Every judge has " +
  "stable quirks that self-disagreement cannot see, so an excess alone is not evidence about the Claude family. " +
  "Claude-specific grading = Sonnet's excess is larger than both gemma's and Qwen4's, each difference with a 95% " +
  "paired bootstrap interval over replies (every draw recomputes all observed counts, noise rates and expectations) " +
  "whose lower bound is above 0. Otherwise not distinguishable from generic judge disagreement. Same test split by arm.";

export class RegistrationMismatch extends Error {}

function countsOf(items) {
  const c = {};
  for (const i of items) {
    c[i.suite] ??= { replies: 0, canaries: 0 };
    c[i.suite][i.kind === "reply" ? "replies" : "canaries"]++;
  }
  return c;
}

export function buildRegistration({ items, nullbenchJudgeSource, siblings, sonnetId, gemmaSampling, gemmaSamplingNote = null }) {
  return {
    predictions: PREDICTIONS,
    decisionRule: DECISION_RULE,
    inputsHash: inputsHash(items, { nullbenchJudgeSource }),
    counts: countsOf(items),
    siblings,
    judges: {
      sonnet: { model: sonnetId, passes: { replies: ["recorded", 2], canaries: [1, 2] } },
      gemma: { ...LOCAL.gemma, sampling: gemmaSampling, samplingNote: gemmaSamplingNote, reasoning: "off", passes: [1, 2] },
      qwen4: { ...LOCAL.qwen4, reasoning: "off", passes: [1, 2] },
    },
    createdAt: new Date().toISOString(),
  };
}

/** Throws RegistrationMismatch naming every field that differs. */
export function assertRegistered({ registrationPath, items, nullbenchJudgeSource, siblings }) {
  if (!existsSync(registrationPath)) throw new RegistrationMismatch(`no registration at ${registrationPath}: run crossjudge-register and commit it first`);
  const reg = JSON.parse(readFileSync(registrationPath, "utf8"));
  const diffs = [];
  if (reg.inputsHash !== inputsHash(items, { nullbenchJudgeSource })) diffs.push("inputsHash");
  for (const k of ["nullbench", "skillAudit"]) if (reg.siblings?.[k] !== siblings[k]) diffs.push(`siblings.${k}`);
  if (JSON.stringify(reg.counts) !== JSON.stringify(countsOf(items))) diffs.push("counts");
  if (diffs.length) throw new RegistrationMismatch(`inputs differ from the registration: ${diffs.join(", ")}`);
  return reg;
}

/** Google's published sampling defaults for Gemma instruct models. */
export const GEMMA_PUBLISHED = { temperature: 1.0, top_k: 64, top_p: 0.95, min_p: 0.0 };

/** From llama-server's GET /props with gemma loaded. The GGUF's own defaults win; a difference is noted. */
export function gemmaSamplingFrom(props) {
  const p = props.default_generation_settings?.params ?? props.default_generation_settings ?? {};
  const sampling = Object.fromEntries(Object.keys(GEMMA_PUBLISHED).map((k) => [k, p[k] ?? GEMMA_PUBLISHED[k]]));
  const differ = Object.keys(GEMMA_PUBLISHED).filter((k) => Math.abs(sampling[k] - GEMMA_PUBLISHED[k]) > 1e-9);
  return {
    sampling,
    note: differ.length ? `GGUF defaults differ from Google's published ones on ${differ.join(", ")}; the GGUF's are used` : null,
  };
}
