#!/usr/bin/env node
// crossjudge-run --judge gemma|qwen4|sonnet --pass 1|2 [--limit N] [--concurrency N]
import { parseArgs } from "node:util";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { paths } from "../src/paths.mjs";
import { loadItems } from "../src/inputs.mjs";
import { nb } from "../src/nullbench.mjs";
import { siblingCommits } from "../src/siblings.mjs";
import { assertRegistered } from "../src/register.mjs";
import { runPass } from "../src/run.mjs";
import { callLocal, localUrl, assertServed } from "../src/local.mjs";
import { callSonnet } from "../src/sonnet.mjs";

const { values: a } = parseArgs({ options: { judge: { type: "string" }, pass: { type: "string" }, limit: { type: "string" }, concurrency: { type: "string" } } });
const judge = a.judge, pass = Number(a.pass);
if (!["gemma", "qwen4", "sonnet"].includes(judge) || ![1, 2].includes(pass)) {
  console.error("usage: crossjudge-run --judge gemma|qwen4|sonnet --pass 1|2 [--limit N] [--concurrency N]");
  process.exit(1);
}
const { root, skillAudit } = paths();
const registrationPath = join(root, "predictions.json");
const items = loadItems({ skillAudit });
let reg;
const guard = () => {
  const committed = execFileSync("git", ["-C", root, "log", "-1", "--format=%H", "--", "predictions.json"], { encoding: "utf8" }).trim();
  const dirty = execFileSync("git", ["-C", root, "status", "--porcelain", "--", "predictions.json"], { encoding: "utf8" }).trim();
  if (!committed || dirty) throw new Error("predictions.json must be committed, unchanged, before any judge call");
  reg = assertRegistered({ registrationPath, items, nullbenchJudgeSource: nb.judgeSource(), siblings: siblingCommits({ requireMain: true }) });
};
// Both local judges share one port, so check which one is actually loaded before any call.
const servedCheck = judge === "sonnet" ? async () => {} : () => assertServed(localUrl(reg.judges[judge].port), reg.judges[judge].alias);
const j = () => reg.judges[judge];
const call = judge === "sonnet"
  ? (prompt) => callSonnet({ prompt, modelId: j().model })
  : (prompt) => callLocal({ url: localUrl(j().port), prompt, sampling: j().sampling });

let r;
try { guard(); await servedCheck(); } catch (e) { console.error(`crossjudge-run: ${e.message}`); process.exit(1); }
r = await runPass({
  judge, pass, items, call,
  model: () => j().model,
  ledgerPath: join(root, "runs", `${judge}-pass${pass}.jsonl`),
  limit: a.limit ? Number(a.limit) : Infinity,
  concurrency: Number(a.concurrency ?? (judge === "sonnet" ? 4 : 1)),
});
if (r.code === 1) console.error(`crossjudge-run: ${r.message}`);
process.exit(r.code);
