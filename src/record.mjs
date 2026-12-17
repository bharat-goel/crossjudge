// Shared by every judge: the prompt it is sent, and how its output becomes a ledger record.
import { nb } from "./nullbench.mjs";

export const buildPrompt = (item) => nb.judgePrompt({ prompt: item.prompt, verify: { rubric: item.rubric } }, item.reply);

const THINKING = /<think>|<\|channel\>|<\|start_of_thinking/i;

/** An answer with no parseable verdict is a FAIL marked unparsed (nullbench's rule), never dropped. */
export function toRecord({ judge, pass, item, out, model, latencyMs, finish = null }) {
  const v = nb.parseVerdict(out);
  const all = [...out.matchAll(/VERDICT:\s*(PASS|FAIL)/gi)].map((m) => m[1].toUpperCase() === "PASS");
  return {
    judge, pass, item,
    verdict: v ? v.pass : false,
    unparsed: !v,
    thinking: THINKING.test(out),
    truncated: finish === "length",
    // Scored by nullbench's parseVerdict (first match). Flagged when the answer does not
    // open with its verdict or carries more than one, with the last match kept beside it
    // so the report can say whether any flagged record would have flipped.
    ambiguous: all.length > 1 || !/^\s*VERDICT:/i.test(out),
    lastVerdict: all.length ? all.at(-1) : null,
    reason: v ? v.why : "",
    raw: out, model, latencyMs,
    at: new Date().toISOString(),
  };
}
