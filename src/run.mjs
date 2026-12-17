// One judge pass over every item not already in its ledger. Each answer is appended the
// moment it arrives. A call that never answered is retried and never written; when the
// server is gone (or Sonnet's usage window is spent) the run stops so it can be resumed.
import { appendRecord, readLedger, doneKeys } from "./ledger.mjs";
import { toRecord, buildPrompt } from "./record.mjs";

export const RETRY_DELAYS = [5000, 30000, 120000];
const RESUME = "server gone (or usage limit): restart and re-run the same command to resume";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Items a pass must judge. Sonnet's pass-1 reply verdicts are the audit's recorded ones. */
export const itemsFor = (judge, pass, items) =>
  judge === "sonnet" && pass === 1 ? items.filter((i) => i.kind === "canary") : items;

/**
 * @returns {Promise<{code:0|1|2, message:string, written:number, remaining:number}>}
 */
export async function runPass({ judge, pass, items, ledgerPath, call, model, guard = () => {}, limit = Infinity,
  concurrency = 1, delays = RETRY_DELAYS, quiet = false }) {
  try { guard(); } catch (e) { return { code: 1, message: e.message, written: 0, remaining: NaN }; }
  // The registration (and so the model name) is only known once the guard has read it.
  if (typeof model === "function") model = model();

  try {
    return await runInner();
  } catch (e) {
    return { code: 1, message: `stopped: ${e.message}`, written: 0, remaining: NaN };
  }

  async function runInner() {
  const done = doneKeys(readLedger(ledgerPath).records);
  const todo = itemsFor(judge, pass, items)
    .filter((i) => !done.has(`${judge}|${pass}|${i.id}`))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  let written = 0, next = 0, stop = null;
  const log = (s) => quiet || console.log(s);

  async function judgeOne(item) {
    const prompt = buildPrompt(item);
    for (let attempt = 0; ; attempt++) {
      const r = await call(prompt);
      if (r.ok) {
        appendRecord(ledgerPath, toRecord({ judge, pass, item: item.id, out: r.out, finish: r.finish, model, latencyMs: r.latencyMs }));
        written++;
        return;
      }
      if (r.fatal) { stop ??= `${item.id}: ${r.error}. ${RESUME}`; return; }
      if (attempt >= delays.length) { stop ??= `${item.id}: gave up after ${delays.length} retries (${r.error}). ${RESUME}`; return; }
      log(`${item.id}: ${r.error}; retrying in ${delays[attempt] / 1000}s`);
      await sleep(delays[attempt]);
      if (stop) return;
    }
  }

  async function worker() {
    while (!stop && next < todo.length && next < limit) {
      await judgeOne(todo[next++]);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));

  const remaining = todo.length - written;
  const message = stop ?? `done ${written} / remaining ${remaining}`;
  log(message);
  return { code: stop ? 2 : 0, message, written, remaining };
  }
}
