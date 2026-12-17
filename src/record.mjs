// Shared by every judge: the prompt it is sent, and how its output becomes a ledger record.
import { nb } from "./nullbench.mjs";

export const buildPrompt = (item) => nb.judgePrompt({ prompt: item.prompt, verify: { rubric: item.rubric } }, item.reply);

const THINKING = /<think>|<\|channel\>|<\|start_of_thinking/i;

/** An answer with no parseable verdict is a FAIL marked unparsed (nullbench's rule), never dropped. */
export function toRecord({ judge, pass, item, out, model, latencyMs, finish = null }) {
  const v = nb.parseVerdict(out);
  return {
    judge, pass, item,
    verdict: v ? v.pass : false,
    unparsed: !v,
    thinking: THINKING.test(out),
    truncated: finish === "length",
    reason: v ? v.why : "",
    raw: out, model, latencyMs,
    at: new Date().toISOString(),
  };
}
