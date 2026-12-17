// Sonnet as a judge, through nullbench's own invoke() -- the same `claude` CLI path the
// audit's judge took, so it carries the same Claude Code system prompt the original did.
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { nb } from "./nullbench.mjs";

// Stop at once: retrying cannot fix a spent usage window or an expired login.
const FATAL = /usage limit|rate limit|limit reached|\b429\b|failed to authenticate|auth login|invalid api key/i;
// The CLI prints API errors as its "reply". Never let one be parsed as a verdict.
const NOT_AN_ANSWER = /^(API Error|Error:|Failed to authenticate)/i;

async function inTempDir(fn) {
  const cwd = mkdtempSync(join(tmpdir(), "crossjudge-sonnet-"));
  try { return await fn(cwd); } finally { rmSync(cwd, { recursive: true, force: true }); }
}

/** The full model ID the `sonnet` alias resolves to today, from one tiny call. */
export async function resolveSonnetId() {
  const { out, code } = await inTempDir((cwd) => nb.invoke({ prompt: "Reply with OK.", cwd, model: "sonnet", streamJson: true }));
  for (const line of out.split("\n").reverse()) {
    try {
      const ids = Object.keys(JSON.parse(line).modelUsage ?? {});
      if (ids.length) return ids.find((id) => /sonnet/i.test(id)) ?? ids[0];
    } catch { /* not JSON */ }
  }
  throw new Error(`could not resolve the sonnet alias (exit ${code}): ${out.slice(0, 200)}`);
}

/** Same result shape as callLocal. fatal = a usage/rate limit or an expired login: stop and resume later. */
export async function callSonnet({ prompt, modelId }) {
  const t0 = Date.now();
  const { out, err, code } = await inTempDir((cwd) => nb.invoke({ prompt, cwd, model: modelId }));
  // Only look for a limit where the CLI reports one: stderr, or an output that is not a
  // verdict. A judge REASON may legitimately discuss HTTP 429 or rate limits.
  const answered = code === 0 && /VERDICT:/i.test(out);
  if (FATAL.test(err) || (!answered && FATAL.test(out))) return { ok: false, error: (out || err).slice(0, 200), fatal: true };
  if (code !== 0 || !out || NOT_AN_ANSWER.test(out)) return { ok: false, error: `exit ${code}: ${(err || out).slice(0, 200)}`, fatal: false };
  return { ok: true, out, finish: null, latencyMs: Date.now() - t0 };
}
