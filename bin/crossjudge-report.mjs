#!/usr/bin/env node
// Writes RESULTS.md from predictions.json and every runs/<judge>-pass<n>.jsonl ledger.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { paths } from "../src/paths.mjs";
import { loadItems } from "../src/inputs.mjs";
import { readLedger } from "../src/ledger.mjs";
import { buildReport, JUDGES } from "../src/report.mjs";

const { root, skillAudit } = paths();
try {
  const registration = JSON.parse(readFileSync(join(root, "predictions.json"), "utf8"));
  const ledgers = {}, ledgerStats = {};
  for (const judge of JUDGES) for (const pass of [1, 2]) {
    const { records, duplicates, skippedLines } = readLedger(join(root, "runs", `${judge}-pass${pass}.jsonl`));
    ledgers[`${judge}|${pass}`] = records;
    ledgerStats[`${judge}|${pass}`] = { duplicates, skippedLines };
  }
  const md = await buildReport({ registration, ledgers, ledgerStats, items: loadItems({ skillAudit }) });
  writeFileSync(join(root, "RESULTS.md"), md);
  console.log("wrote RESULTS.md");
} catch (e) {
  console.error(`crossjudge-report: ${e.message}`);
  process.exit(1);
}
