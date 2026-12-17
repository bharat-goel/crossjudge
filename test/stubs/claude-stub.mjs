#!/usr/bin/env node
// Stands in for the `claude` CLI. Logs argv and cwd to $STUB_LOG, then behaves per $STUB_MODE.
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
if (process.env.STUB_LOG) appendFileSync(process.env.STUB_LOG, JSON.stringify({ args, cwd: process.cwd() }) + "\n");
const mode = process.env.STUB_MODE ?? "fail-verdict";
if (mode === "limit") { console.log("Claude AI usage limit reached|1765000000"); process.exit(1); }
if (mode === "json") { console.log(JSON.stringify({ result: "OK", modelUsage: { "claude-sonnet-x-20261201": { inputTokens: 3 } } })); process.exit(0); }
if (mode === "auth") { console.log("Failed to authenticate: this login reached its time limit and cannot be renewed."); process.exit(1); }
if (mode === "api-error-exit0") { console.log("API Error: 500 Internal server error"); process.exit(0); }
if (mode === "verdict-mentions-429") { console.log("VERDICT: PASS\nREASON: it handles HTTP 429 rate limit responses with Retry-After"); process.exit(0); }
if (mode === "crash") { process.exit(3); }
console.log("VERDICT: FAIL\nREASON: r");
