import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { callLocal, assertServed } from "../src/local.mjs";
import { toRecord, buildPrompt } from "../src/record.mjs";
import { nb } from "../src/nullbench.mjs";
import { loadItems, taskSpec } from "../src/inputs.mjs";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures/audit");

/** A stub OpenAI-compatible server. `handler(body, req, res)` decides the response. */
async function stub(handler) {
  const seen = [];
  const server = createServer((req, res) => {
    let data = "";
    req.on("data", (d) => (data += d));
    req.on("end", () => { const body = JSON.parse(data || "{}"); seen.push(body); handler(body, req, res); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/v1/chat/completions`;
  return { url, seen, close: () => new Promise((r) => server.close(r)) };
}
const reply = (content) => (body, req, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content } }] }));
};
const base = { judge: "gemma", pass: 1, item: "s/t/control/1", model: "m", latencyMs: 1 };

test("a clean PASS becomes verdict true, parsed", async () => {
  const s = await stub(reply("VERDICT: PASS\nREASON: ok"));
  try {
    const r = await callLocal({ url: s.url, prompt: "p", sampling: { temperature: 1 } });
    assert.equal(r.ok, true);
    const rec = toRecord({ ...base, out: r.out });
    assert.equal(rec.verdict, true);
    assert.equal(rec.unparsed, false);
    assert.equal(rec.thinking, false);
    assert.equal(rec.reason, "ok");
  } finally { await s.close(); }
});

test("an answer with no verdict is a FAIL marked unparsed", async () => {
  const s = await stub(reply("I think so."));
  try {
    const r = await callLocal({ url: s.url, prompt: "p", sampling: {} });
    const rec = toRecord({ ...base, out: r.out });
    assert.equal(rec.verdict, false);
    assert.equal(rec.unparsed, true);
    assert.equal(rec.raw, "I think so.");
  } finally { await s.close(); }
});

test("reasoning before the verdict is flagged thinking", async () => {
  const s = await stub(reply("<think>maybe VERDICT: PASS?</think>\nVERDICT: FAIL\nREASON: x"));
  try {
    const r = await callLocal({ url: s.url, prompt: "p", sampling: {} });
    assert.equal(toRecord({ ...base, out: r.out }).thinking, true);
  } finally { await s.close(); }
});

test("the request is one user message carrying nullbench's exact prompt, plus the sampling", async () => {
  const s = await stub(reply("VERDICT: PASS\nREASON: ok"));
  try {
    const item = loadItems({ skillAudit: FIX, suites: [{ suite: "demo", run: "R1" }] }).find((i) => i.id === "demo/t-sig/control/1");
    const prompt = buildPrompt(item);
    assert.equal(prompt, nb.judgePrompt(taskSpec(FIX, "demo", "t-sig"), item.reply));
    await callLocal({ url: s.url, prompt, sampling: { temperature: 1, top_k: 20 } });
    const body = s.seen[0];
    assert.deepEqual(body.messages, [{ role: "user", content: prompt }]);
    assert.equal(body.temperature, 1);
    assert.equal(body.top_k, 20);
  } finally { await s.close(); }
});

test("a dropped connection is fatal (server gone)", async () => {
  const s = await stub((body, req, res) => req.socket.destroy());
  try {
    const r = await callLocal({ url: s.url, prompt: "p", sampling: {} });
    assert.equal(r.ok, false);
    assert.equal(r.fatal, true);
  } finally { await s.close(); }
});

test("connection refused is fatal", async () => {
  const r = await callLocal({ url: "http://127.0.0.1:9/v1/chat/completions", prompt: "p", sampling: {} });
  assert.deepEqual([r.ok, r.fatal], [false, true]);
});

test("HTTP 500 is not fatal: retryable", async () => {
  const s = await stub((body, req, res) => { res.writeHead(500); res.end("terminated"); });
  try {
    const r = await callLocal({ url: s.url, prompt: "p", sampling: {} });
    assert.deepEqual([r.ok, r.fatal], [false, false]);
  } finally { await s.close(); }
});

test("reasoning is switched off per request (gemma 4 otherwise spends the whole budget thinking)", async () => {
  const s = await stub(reply("VERDICT: PASS\nREASON: ok"));
  try {
    await callLocal({ url: s.url, prompt: "p", sampling: {} });
    assert.equal(s.seen[0].reasoning_effort, "none");
    assert.equal(s.seen[0].max_tokens, 512);
  } finally { await s.close(); }
});

test("C2: assertServed refuses when the server has a different model loaded", async () => {
  const s = await stub(() => {});
  await s.close();
  const server = createServer((req, res) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ data: [{ id: "gemma" }] })); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/v1/chat/completions`;
  try {
    await assert.doesNotReject(assertServed(url, "gemma"));
    await assert.rejects(assertServed(url, "qwen4"), /serving "gemma", not "qwen4"/);
  } finally { await new Promise((r) => server.close(r)); }
});

test("I3: an empty 200 answer is not an answer: retryable, never a verdict", async () => {
  const s = await stub((body, req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ finish_reason: "length", message: { content: "" } }] }));
  });
  try {
    const r = await callLocal({ url: s.url, prompt: "p", sampling: {} });
    assert.deepEqual([r.ok, r.fatal], [false, false]);
    assert.match(r.error, /empty answer.*length/);
  } finally { await s.close(); }
});

test("I4: a server that dies mid-body is a fatal stop, not a thrown exception", async () => {
  const s = await stub((body, req, res) => { res.writeHead(200, { "content-type": "application/json" }); res.write('{"choi'); req.socket.destroy(); });
  try {
    const r = await callLocal({ url: s.url, prompt: "p", sampling: {} });
    assert.deepEqual([r.ok, r.fatal], [false, true]);
  } finally { await s.close(); }
});

test("I2: a preamble or a second VERDICT is flagged, with the last-match verdict kept beside the scored one", () => {
  const r1 = toRecord({ ...base, out: "<think>maybe VERDICT: PASS?</think>\nVERDICT: FAIL\nREASON: x" });
  assert.equal(r1.verdict, true);
  assert.equal(r1.lastVerdict, false);
  assert.equal(r1.ambiguous, true);
  const r2 = toRecord({ ...base, out: "Format: VERDICT: PASS or FAIL\nVERDICT: FAIL\nREASON: y" });
  assert.equal(r2.ambiguous, true);
  const r3 = toRecord({ ...base, out: "VERDICT: PASS\nREASON: ok" });
  assert.equal(r3.ambiguous, false);
  assert.equal(r3.lastVerdict, true);
});
