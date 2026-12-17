#!/usr/bin/env node
// Writes predictions.json (does not commit it). Needs gemma served on :8771 so its sampling
// defaults can be read, and a logged-in `claude` CLI so the sonnet alias can be pinned.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { paths } from "../src/paths.mjs";
import { loadItems } from "../src/inputs.mjs";
import { nb } from "../src/nullbench.mjs";
import { siblingCommits } from "../src/siblings.mjs";
import { resolveSonnetId } from "../src/sonnet.mjs";
import { buildRegistration, gemmaSamplingFrom } from "../src/register.mjs";

const { root, skillAudit } = paths();
const propsUrl = process.argv[2] ?? "http://127.0.0.1:8771/props";
try {
  const siblings = siblingCommits({ requireMain: true });
  const items = loadItems({ skillAudit });
  const props = await fetch(propsUrl).then((r) => r.json()).catch(() => {
    throw new Error(`cannot read ${propsUrl}: start gemma with scripts/serve-local.sh gemma first`);
  });
  const { sampling, note } = gemmaSamplingFrom(props);
  const sonnetId = await resolveSonnetId();
  const reg = buildRegistration({ items, nullbenchJudgeSource: nb.judgeSource(), siblings, sonnetId, gemmaSampling: sampling, gemmaSamplingNote: note });
  const text = JSON.stringify(reg, null, 2) + "\n";
  writeFileSync(join(root, "predictions.json"), text);
  console.log(`wrote predictions.json  sha256 ${createHash("sha256").update(text).digest("hex")}`);
  console.log(`Sonnet ${sonnetId}; gemma sampling ${JSON.stringify(sampling)}${note ? ` (${note})` : ""}`);
  console.log("Show it to the user, then commit it before any crossjudge-run.");
} catch (e) {
  console.error(`crossjudge-register: ${e.message}`);
  process.exit(1);
}
