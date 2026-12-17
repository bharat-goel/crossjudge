// One JSON line per verdict, appended as it arrives, so a crash or a usage-limit stop
// loses nothing already graded and the next run resumes from doneKeys().
import { appendFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const keyOf = (r) => `${r.judge}|${r.pass}|${r.item}`;

export function appendRecord(path, record) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(record) + "\n");
}

/**
 * A malformed LAST line is what a kill mid-append leaves: skipped and counted. A malformed
 * line anywhere else is corruption and throws. The first record per key wins; later
 * ones are counted as duplicates, never silently merged.
 */
export function readLedger(path) {
  if (!existsSync(path)) return { records: [], duplicates: 0, skippedLines: 0 };
  const lines = readFileSync(path, "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  const seen = new Set();
  const records = [];
  let duplicates = 0, skippedLines = 0;
  lines.forEach((line, i) => {
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      if (i === lines.length - 1) { skippedLines++; return; }
      throw new Error(`${path}: malformed JSON on line ${i + 1} (not the last line, so not a crash artifact)`);
    }
    const k = keyOf(r);
    if (seen.has(k)) { duplicates++; return; }
    seen.add(k);
    records.push(r);
  });
  if (skippedLines) console.warn(`warning: ${path}: skipped a truncated last line`);
  return { records, duplicates, skippedLines };
}

export const doneKeys = (records) => new Set(records.map(keyOf));

/** Sonnet's verdicts from the audit itself, as pass 1. Replies only: per-canary verdicts were never recorded. */
export function recordedSonnet(items) {
  return items.filter((i) => i.kind === "reply").map((i) => ({
    judge: "sonnet", pass: 1, item: i.id, verdict: i.sonnetRecorded, unparsed: false, thinking: false,
    reason: "recorded by skill-audit", raw: "", model: "audit (alias sonnet, full ID not recorded)",
    latencyMs: 0, at: "2026-09-29T00:00:00Z",
  }));
}
