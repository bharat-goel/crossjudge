import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

test("crossjudge-run with no committed registration refuses with a message, not a stack trace", { skip: existsSync(join(ROOT, "predictions.json")) }, () => {
  const r = spawnSync(process.execPath, [join(ROOT, "bin/crossjudge-run.mjs"), "--judge", "gemma", "--pass", "1"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /predictions\.json must be committed/);
  assert.doesNotMatch(r.stderr, /TypeError|at file:/);
});
