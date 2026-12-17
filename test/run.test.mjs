import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { runPass } from "../src/run.mjs";
import { callLocal } from "../src/local.mjs";
import { readLedger } from "../src/ledger.mjs";
import { loadItems } from "../src/inputs.mjs";
import { buildRegistration, assertRegistered } from "../src/register.mjs";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures/audit");
const items = () => loadItems({ skillAudit: FIX, suites: [{ suite: "demo", run: "R1" }] }); // 4 replies + 2 canaries
const NO_WAIT = [0, 0, 0];

/** behaviour(n) for the n-th request (1-based): "ok" | "reset" | "500" */
async function stub(behaviour) {
  let n = 0;
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      const b = behaviour(++n);
      if (b === "reset") return req.socket.destroy();
      if (b === "500") { res.writeHead(500); return res.end("terminated"); }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: "VERDICT: PASS\nREASON: ok" } }] }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/v1/chat/completions`;
  return { call: (prompt) => callLocal({ url, prompt, sampling: {} }), close: () => new Promise((r) => server.close(r)), count: () => n };
}
function ledger() { const d = mkdtempSync(join(tmpdir(), "cj-run-")); return { d, p: join(d, "gemma-pass1.jsonl") }; }
const run = (s, p, over = {}) => runPass({ judge: "gemma", pass: 1, items: items(), ledgerPath: p, call: s.call, model: "m", delays: NO_WAIT, quiet: true, ...over });

test("a full run writes one record per item and exits 0", async () => {
  const s = await stub(() => "ok"); const { d, p } = ledger();
  try {
    const r = await run(s, p);
    assert.equal(r.code, 0);
    assert.equal(readLedger(p).records.length, 6);
  } finally { await s.close(); rmSync(d, { recursive: true }); }
});

test("a server that dies on the 3rd request stops the run with exit 2; re-running resumes with no duplicates", async () => {
  const dying = await stub((n) => (n === 3 ? "reset" : "ok")); const { d, p } = ledger();
  try {
    const r = await run(dying, p);
    assert.equal(r.code, 2);
    assert.match(r.message, /restart and re-run the same command to resume/);
    assert.equal(readLedger(p).records.length, 2);
  } finally { await dying.close(); }
  const healthy = await stub(() => "ok");
  try {
    const r = await run(healthy, p);
    assert.equal(r.code, 0);
    assert.equal(healthy.count(), 4);
    const { records, duplicates } = readLedger(p);
    assert.equal(records.length, 6);
    assert.equal(duplicates, 0);
  } finally { await healthy.close(); rmSync(d, { recursive: true }); }
});

test("HTTP 500 twice is retried and the run completes", async () => {
  const s = await stub((n) => (n <= 2 ? "500" : "ok")); const { d, p } = ledger();
  try {
    const r = await run(s, p);
    assert.equal(r.code, 0);
    assert.equal(readLedger(p).records.length, 6);
  } finally { await s.close(); rmSync(d, { recursive: true }); }
});

test("retries run out after three non-fatal failures: exit 2, nothing written for that item", async () => {
  const s = await stub(() => "500"); const { d, p } = ledger();
  try {
    const r = await run(s, p);
    assert.equal(r.code, 2);
    assert.equal(s.count(), 4);
    assert.equal(readLedger(p).records.length, 0);
  } finally { await s.close(); rmSync(d, { recursive: true }); }
});

test("--limit stops cleanly and a second run finishes", async () => {
  const s = await stub(() => "ok"); const { d, p } = ledger();
  try {
    assert.equal((await run(s, p, { limit: 4 })).code, 0);
    assert.equal(readLedger(p).records.length, 4);
    await run(s, p);
    assert.equal(readLedger(p).records.length, 6);
  } finally { await s.close(); rmSync(d, { recursive: true }); }
});

test("a reply changed after registration refuses before any call", async () => {
  const s = await stub(() => "ok"); const { d, p } = ledger();
  try {
    const reg = buildRegistration({ items: items(), nullbenchJudgeSource: "src", siblings: { nullbench: "a", skillAudit: "b" }, sonnetId: "x", gemmaSampling: {} });
    const regPath = join(d, "predictions.json");
    writeFileSync(regPath, JSON.stringify(reg));
    const changed = items(); changed[0] = { ...changed[0], reply: "edited" };
    const guard = () => assertRegistered({ registrationPath: regPath, items: changed, nullbenchJudgeSource: "src", siblings: { nullbench: "a", skillAudit: "b" } });
    const r = await run(s, p, { items: changed, guard });
    assert.notEqual(r.code, 0);
    assert.match(r.message, /inputsHash/);
    assert.equal(s.count(), 0);
    assert.equal(readLedger(p).records.length, 0);
  } finally { await s.close(); rmSync(d, { recursive: true }); }
});

test("Sonnet pass 1 judges only the canaries (its reply verdicts are the recorded ones)", async () => {
  const s = await stub(() => "ok"); const { d, p } = ledger();
  try {
    await run(s, p, { judge: "sonnet" });
    const { records } = readLedger(p);
    assert.equal(records.length, 2);
    assert.ok(records.every((r) => r.item.includes("/canary/") && r.judge === "sonnet"));
  } finally { await s.close(); rmSync(d, { recursive: true }); }
});


test("I4: a judge client that throws is a clean stop with a message, not a crash", async () => {
  const { d, p } = ledger();
  try {
    const r = await runPass({ judge: "gemma", pass: 1, items: items(), ledgerPath: p, model: "m", delays: NO_WAIT, quiet: true,
      call: async () => { throw new Error("boom"); } });
    assert.equal(r.code, 1);
    assert.match(r.message, /boom/);
  } finally { rmSync(d, { recursive: true }); }
});
