import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { callSonnet, resolveSonnetId } from "../src/sonnet.mjs";
import { toRecord } from "../src/record.mjs";

const STUB = join(dirname(fileURLToPath(import.meta.url)), "stubs/claude-stub.mjs");
let log;
beforeEach(() => {
  log = join(mkdtempSync(join(tmpdir(), "cj-stublog-")), "log.jsonl");
  process.env.NULLBENCH_CLAUDE_BIN = STUB;
  process.env.STUB_LOG = log;
  delete process.env.STUB_MODE;
});
const calls = () => readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("a Sonnet verdict comes back ok and parses", async () => {
  const r = await callSonnet({ prompt: "p", modelId: "claude-sonnet-x" });
  assert.equal(r.ok, true);
  assert.equal(toRecord({ judge: "sonnet", pass: 2, item: "i", out: r.out, model: "claude-sonnet-x", latencyMs: r.latencyMs }).verdict, false);
});

test("the pinned model ID is passed, never the alias", async () => {
  await callSonnet({ prompt: "p", modelId: "claude-sonnet-x" });
  const { args } = calls()[0];
  assert.equal(args[args.indexOf("--model") + 1], "claude-sonnet-x");
  assert.ok(!args.includes("sonnet"));
});

test("each call runs in a fresh temp dir outside every repo, removed afterwards", async () => {
  await callSonnet({ prompt: "p", modelId: "claude-sonnet-x" });
  const { cwd } = calls()[0];
  assert.ok(cwd.startsWith(realpathSync(tmpdir())), cwd);
  assert.equal(existsSync(cwd), false);
});

test("a usage limit is fatal", async () => {
  process.env.STUB_MODE = "limit";
  const r = await callSonnet({ prompt: "p", modelId: "claude-sonnet-x" });
  assert.deepEqual([r.ok, r.fatal], [false, true]);
});

test("a crash with no output is retryable, not fatal", async () => {
  process.env.STUB_MODE = "crash";
  const r = await callSonnet({ prompt: "p", modelId: "claude-sonnet-x" });
  assert.deepEqual([r.ok, r.fatal], [false, false]);
});

test("resolveSonnetId reads the full ID from modelUsage", async () => {
  process.env.STUB_MODE = "json";
  assert.equal(await resolveSonnetId(), "claude-sonnet-x-20261201");
  const { args } = calls()[0];
  assert.equal(args[args.indexOf("--model") + 1], "sonnet");
});

test("an expired login is fatal: retrying cannot fix it", async () => {
  process.env.STUB_MODE = "auth";
  const r = await callSonnet({ prompt: "p", modelId: "claude-sonnet-x" });
  assert.deepEqual([r.ok, r.fatal], [false, true]);
  assert.match(r.error, /authenticate/);
});

test("an API error printed with exit 0 is never treated as an answer", async () => {
  process.env.STUB_MODE = "api-error-exit0";
  const r = await callSonnet({ prompt: "p", modelId: "claude-sonnet-x" });
  assert.equal(r.ok, false);
});

test("I6: a verdict whose REASON mentions HTTP 429 or a rate limit is an answer, not a usage limit", async () => {
  process.env.STUB_MODE = "verdict-mentions-429";
  const r = await callSonnet({ prompt: "p", modelId: "claude-sonnet-x" });
  assert.equal(r.ok, true);
});
