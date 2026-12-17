# crossjudge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-grade skill-audit's 380 replies and 74 canaries with two local judges from other model families (gemma, Qwen4) plus a second Sonnet pass, and report whether Sonnet's disagreements are Claude-specific or noise, against four predictions committed before any call.

**Architecture:** A zero-dependency Node package that reads `../skill-audit` and `../nullbench` from disk (never copies them). One CLI registers predictions with a hash of every input; one runs a judge pass, appending each verdict to a JSONL ledger so any crash resumes; one computes the analysis and writes `RESULTS.md`. Local judges are called over llama-server's OpenAI-compatible HTTP API; Sonnet through nullbench's own `invoke`.

**Tech Stack:** Node ≥ 22, ES modules, `node:test`, no dependencies. llama-server from LM Studio runtime 2.86.1. `claude` CLI 2.1.323 for Sonnet.

**Spec:** `docs/superpowers/specs/2026-12-16-crossjudge-design.md`. Read it first. This plan does not repeat its reasoning.

## Global Constraints

- Every judge gets the byte-identical prompt from nullbench's `judgePrompt(task, reply)`, imported from `${NULLBENCH_DIR}/src/judge.mjs`; verdicts parsed with its `parseVerdict`. Never copy or edit either.
- Sibling repos resolve from `NULLBENCH_DIR` (default `../nullbench`) and `SKILL_AUDIT_DIR` (default `../skill-audit`), relative to the crossjudge repo root. Both must be on `main` at the commits recorded in `predictions.json`.
- Inputs are exactly the three final runs: uap `results/2026-09-24T21-19-06Z`, cds-code `results/2026-09-29T14-58-45Z`, otel-go `results/2026-09-29T15-22-53Z`. 380 replies, 74 canaries. VOID runs are never read.
- No judge call may happen before `predictions.json` is committed and its `inputsHash` matches the current inputs.
- A call that never answered is retried and **never** written to the ledger. A call that answered without a parseable verdict is written as `pass: false, unparsed: true`.
- Local judges: one model loaded at a time; LM Studio quit; memory watchdog kills the server below 8% free.
- Sonnet: full model ID resolved once at registration and used for every call, never the `sonnet` alias. Each call's `cwd` is a fresh temp directory outside every repo.
- Feature branch + PR for every change, in every repo. Never commit to `main` after the initial commit.
- cds-code never enters a pooled headline figure.

## Review Focus

1. **The server dies mid-pass** (LM Studio-style engine death on the 3rd request, watchdog kill, connection refused): the run stops with a clear message and exit 2, writes nothing for the failed call, and the next invocation continues with exactly the remaining items. Tested in Task 6.
2. **Inputs change after registration** (skill-audit pulled, nullbench's judge prompt edited, a different results dir): the runner refuses before its first call and names what changed. Tested in Task 5.
3. **A judge emits reasoning before its verdict** (`<think>` blocks, a chatty preamble mentioning "VERDICT: PASS" as an example): `parseVerdict` takes the first match, so the record keeps the raw output and is flagged `thinking: true`; the report counts flagged records per judge. Tested in Task 3.
4. **A degenerate stratum** (cds-code nearly all FAIL, a judge with zero self-disagreement): κ prints as `undefined`, never `NaN`; a zero noise rate gives an expected count of 0 with interval [0, 0], and no stage throws. Tested in Task 7.
5. **A truncated or duplicated ledger line** (kill during append, a pass run twice): the reader skips a malformed last line with a warning, keeps the first record per key, and reports the duplicate count. Tested in Task 2.

---

### Task 1: Repo scaffold and input loader

**Files:**
- Create: `package.json`, `.gitignore`, `README.md` (one paragraph + link to the spec), `src/paths.mjs`, `src/inputs.mjs`
- Test: `test/inputs.test.mjs`, fixture `test/fixtures/audit/` (a miniature skill-audit tree: one suite, two tasks, two replies per arm, two canaries, `records.json`)

**Interfaces:**
- Produces:
  - `paths()` → `{ root, nullbench, skillAudit }` (absolute)
  - `SUITES` = `[{ suite: "uap-release-analyzer", run: "2026-09-24T21-19-06Z" }, { suite: "cds-code", run: "2026-09-29T14-58-45Z" }, { suite: "otel-go", run: "2026-09-29T15-22-53Z" }]`
  - `loadItems({ skillAudit, suites = SUITES })` → `Item[]`, where `Item = { id, suite, kind: "reply"|"canary", task, taskKind: "signal"|"harm", cond?: "control"|"treatment", rep?: number, label?: string, expect?: "PASS"|"FAIL", reply: string, sonnetRecorded?: boolean }`. `id` is `${suite}/${task}/${cond}/${rep}` for replies, `${suite}/${task}/canary/${label}` for canaries.
  - `taskSpec(skillAudit, suite, task)` → the parsed `tasks/<task>.json` (has `prompt`, `verify.rubric`)
  - `inputsHash(items, { nullbenchJudgeSource })` → sha256 hex over the sorted `id + reply + prompt + rubric` of every item plus the text of nullbench's `src/judge.mjs`

- [ ] **Step 1:** `npm init`-equivalent `package.json`: `"type": "module"`, `"engines": { "node": ">=22" }`, `"scripts": { "test": "node --test 'test/*.test.mjs'" }`, bins `crossjudge-register`, `crossjudge-run`, `crossjudge-report` (files created in later tasks). `.gitignore`: `node_modules/`, `.env*`, `runs/*.log`.
- [ ] **Step 2: Write the failing tests** in `test/inputs.test.mjs`:
  - `loadItems` on the fixture returns 4 replies + 2 canaries; ids match the format above; `sonnetRecorded` equals the fixture's `records.json` `pass` for each reply.
  - A reply file listed in `records.json` but missing on disk throws, naming the path.
  - `loadItems` with the real `SUITES` against `SKILL_AUDIT_DIR` (test skipped if the dir is absent) returns exactly 380 replies and 74 canaries, per suite 180/38, 120/26, 80/10.
  - `inputsHash` is stable across two calls and changes when one reply's text changes by one character.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL, `loadItems` not defined.
- [ ] **Step 4:** Implement `src/paths.mjs` and `src/inputs.mjs`. Replies come from `results/<run>/raw/<task>__<cond>__<rep>.txt`, one per record in `records.json`; canaries from `canaries.json` (keyed by task; each entry has `label`, `reply`, `expect`); `taskKind` from the suite's `nullbench.json`.
- [ ] **Step 5:** Run `npm test`. Expected: PASS.
- [ ] **Step 6:** `git init`, commit the spec, this plan and the scaffold to `main` as the initial commit. Then `gh repo create bharat-goel/crossjudge --private --source . --push` (private until the user approves publishing in Task 10). All later work: feature branch + PR.

### Task 2: Ledger

**Files:**
- Create: `src/ledger.mjs`
- Test: `test/ledger.test.mjs`

**Interfaces:**
- Produces:
  - `Record = { judge: "sonnet"|"gemma"|"qwen4", pass: 1|2, item: string /* Item.id */, verdict: boolean, unparsed: boolean, thinking: boolean, reason: string, raw: string, model: string, latencyMs: number, at: string /* ISO */ }`
  - `appendRecord(path, record)` — one JSON line, `fs.appendFileSync`
  - `readLedger(path)` → `{ records: Record[], duplicates: number, skippedLines: number }`; first record per `judge|pass|item` key wins
  - `doneKeys(records)` → `Set<string>` of `judge|pass|item`
  - The recorded Sonnet verdicts are exposed as pass 1 by `recordedSonnet(items)` → `Record[]` (`judge: "sonnet", pass: 1`, `model: "audit (alias sonnet, full ID not recorded)"`, replies only)
- Ledger path: `runs/<judge>-pass<n>.jsonl`, committed.

- [ ] **Step 1: Write the failing tests:** round-trip of two records; a file whose last line is `{"judge":"gem` → 1 record, `skippedLines: 1`; the same key appended twice → first kept, `duplicates: 1`; `doneKeys` contains `gemma|1|<id>`; `recordedSonnet` returns one record per reply item and none for canaries.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. A malformed line that is not the last line throws (corruption, not a crash artifact).
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit on branch `feat/ledger`, PR, merge.

### Task 3: Local judge client and server script

**Files:**
- Create: `src/local.mjs`, `scripts/serve-local.sh`
- Test: `test/local.test.mjs` (a `node:http` stub server)

**Interfaces:**
- Consumes: `judgePrompt`, `parseVerdict` from nullbench.
- Produces:
  - `LOCAL = { gemma: { model: "gemma-4-12B-it-QAT-Q4_0", port: 8771, sampling: <from predictions.json> }, qwen4: { model: "Qwen4-35B-A3B-UD-Q3_K_XL", port: 8771, sampling: { temperature: 1.0, top_p: 0.95, top_k: 20, min_p: 0.0 } } }`
  - `callLocal({ url, prompt, sampling, timeoutMs = 180000 })` → `{ ok: true, out, latencyMs } | { ok: false, error, fatal: boolean }`. `fatal` is true for connection refused/reset (server gone); false for a timeout or HTTP 5xx.
  - `toRecord({ judge, pass, item, out, model, latencyMs })` → `Record`, using `parseVerdict`; `thinking` true when `out` contains `<think>` or `<|channel>`; `unparsed` true when `parseVerdict` returns null.
- `scripts/serve-local.sh gemma|qwen4`: launches `~/.lmstudio/extensions/backends/llama.cpp-mac-arm64-apple-metal-advsimd-2.86.1/llama-server` on 127.0.0.1:8771 with `-c 8192 -fa on --jinja --load-mode mmap`, plus for qwen4 `-m ~/.lmstudio/models/unsloth/Qwen4-35B-A3B-GGUF/Qwen4-35B-A3B-UD-Q3_K_XL-00001-of-00002.gguf -ngl 34 -ot per_layer_token_embd=CPU --reasoning off`, for gemma `-m ~/.lmstudio/models/lmstudio-community/gemma-4-12B-it-QAT-GGUF/gemma-4-12B-it-QAT-Q4_0.gguf -ngl 99`. Refuses to start if LM Studio's server answers on :1234. Runs the 8%-free watchdog from `~/code/qwen4-fit/serve.sh` and logs to `runs/serve-<judge>.log`.

- [ ] **Step 1: Write the failing tests:** stub returning `VERDICT: PASS\nREASON: ok` → record `verdict: true, unparsed: false`; stub returning `I think so.` → `verdict: false, unparsed: true`; stub returning `<think>…</think>\nVERDICT: FAIL\nREASON: x` → `thinking: true`; the request body has exactly one message, role `user`, content equal to `judgePrompt(task, reply)`, and the sampling fields passed in; stub that closes the socket → `{ ok: false, fatal: true }`; stub returning HTTP 500 → `{ ok: false, fatal: false }`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `callLocal` with `fetch` + `AbortSignal.timeout`; `max_tokens: 256`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Manual check: `scripts/serve-local.sh gemma`, then one `callLocal` against a real canary from the REPL; expect a parsed verdict in under 60 s. Stop the server.
- [ ] **Step 6:** Commit on `feat/local-judge`, PR, merge.

### Task 4: Sonnet judge client

**Files:**
- Create: `src/sonnet.mjs`
- Test: `test/sonnet.test.mjs` (stub binary via `NULLBENCH_CLAUDE_BIN`, the way nullbench's own tests do)

**Interfaces:**
- Consumes: `invoke` from `${NULLBENCH_DIR}/src/claude.mjs`.
- Produces:
  - `resolveSonnetId()` → full model ID string, from one `claude -p --model sonnet --output-format json "Reply with OK."` call (the key of `modelUsage`), run from a temp dir.
  - `callSonnet({ prompt, modelId })` → same shape as `callLocal`'s result. Creates and removes a fresh `mkdtemp` cwd per call. `fatal` is true when the output names a usage or rate limit.

- [ ] **Step 1: Write the failing tests:** stub echoing `VERDICT: FAIL\nREASON: r` → `{ ok: true }` and `toRecord` gives `verdict: false`; the stub sees `--model claude-sonnet-x` (the passed ID), never `sonnet`; the cwd it reports is under `os.tmpdir()` and no longer exists after the call; stub printing `usage limit reached` with exit 1 → `{ ok: false, fatal: true }`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit on `feat/sonnet-judge`, PR, merge.

### Task 5: Registration and the pre-run guard

**Files:**
- Create: `src/register.mjs`, `bin/crossjudge-register.mjs`
- Test: `test/register.test.mjs`
- Output (committed by the operator in Task 10): `predictions.json`

**Interfaces:**
- Consumes: `loadItems`, `inputsHash`, `resolveSonnetId`.
- Produces:
  - `buildRegistration({ items, nullbenchCommit, skillAuditCommit, sonnetId, gemmaSampling })` → object with: `predictions` (P1–P4 exactly as the spec's Predictions table: id, text, confirmedIf, source), `inputsHash`, `counts` (per suite replies/canaries), `siblings` (`{ nullbench, skillAudit }` commit SHAs, both required to be `main` HEAD), `judges` (model IDs, sampling, ports, passes), `decisionRule` (the text of the spec's entry-3 rule), `createdAt`.
  - `assertRegistered({ registrationPath, items, nullbenchJudgeSource, siblings })` → throws `RegistrationMismatch` naming every field that differs (hash, either sibling commit, counts). Called by the runner before any call.
- gemma sampling: read from llama-server's `GET /props` (`default_generation_settings`) with gemma loaded, cross-checked against Google's published Gemma defaults (temperature 1.0, top_k 64, top_p 0.95, min_p 0.0). If they differ, use the GGUF's and say so in `judges.gemma.samplingNote`.

- [ ] **Step 1: Write the failing tests:** `buildRegistration` on fixture items contains the four prediction ids `P1..P4` with the spec's `confirmedIf` text verbatim; `assertRegistered` passes on unchanged inputs; throws naming `inputsHash` after one reply changes; throws naming `siblings.nullbench` when the commit differs; throws naming `counts` when a suite is dropped.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The bin writes `predictions.json` and prints its sha256; it does not commit.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit on `feat/register`, PR, merge.

### Task 6: The runner

**Files:**
- Create: `src/run.mjs`, `bin/crossjudge-run.mjs`
- Test: `test/run.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces: `crossjudge-run --judge gemma|qwen4|sonnet --pass 1|2 [--limit N] [--concurrency N]`
  - Calls `assertRegistered` first; refuses unless `predictions.json` is committed (`git log -1 -- predictions.json` non-empty and the working copy is clean for it).
  - Items to judge: all 454, minus `doneKeys` for this judge and pass. For `--judge sonnet --pass 1`: canaries only (the replies' pass 1 is `recordedSonnet`). Sonnet pass 2: all 454.
  - Order: deterministic, by item id.
  - Retry: non-fatal failure → retry after 5 s, 30 s, 120 s, then stop with exit 2. Fatal → stop at once with exit 2 and the message `server gone (or usage limit): restart and re-run the same command to resume`. Nothing written for a failed call.
  - `--limit N` stops cleanly after N new records (for Sonnet batches sized to the usage window). Concurrency default 1 for local, 4 for Sonnet.
  - Prints `done X / remaining Y` at the end.

- [ ] **Step 1: Write the failing tests** (stub server; fixture with 6 items):
  - full run writes 6 records, exit 0;
  - stub that resets the connection on the 3rd request → exit 2, exactly 2 records; re-run with a healthy stub → 6 records total, no duplicates;
  - stub returning 500 twice then OK → 6 records, exit 0;
  - `--limit 4` → 4 records; re-run → 6;
  - a changed reply after registration → exit non-zero, 0 records, message names `inputsHash`;
  - `--judge sonnet --pass 1` judges only the 2 canaries.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Retry delays injectable for the tests.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit on `feat/runner`, PR, merge.

### Task 7: Agreement and the entry-3 test

**Files:**
- Create: `src/analysis/agreement.mjs`, `src/analysis/alone.mjs`
- Test: `test/agreement.test.mjs`, `test/alone.test.mjs`

**Interfaces:**
- Produces:
  - `agreement(a, b)` → fraction of shared items with equal verdicts; `a`, `b` are `Map<itemId, boolean>`.
  - `kappa(a, b)` → Cohen's κ, or `undefined` when expected agreement is 1 (a class empty in both).
  - `bootstrap(itemIds, statFn, { B = 2000, seed = 20261216 })` → `{ point, lo, hi }` (2.5/97.5 percentiles, seeded PRNG, resampling item ids with replacement).
  - `noiseRate(pass1, pass2)` → `e`, from self-disagreement `d` via `e = (1 - Math.sqrt(1 - 2 * d)) / 2` (two independent flips at rate e disagree with probability 2e(1−e)); `d ≥ 0.5` → throws.
  - `aloneTest({ sonnet: [p1, p2], gemma: [p1, p2], qwen4: [p1, p2], itemIds, B, seed })` → `{ observed, expected, lo, hi, excess: observed > hi }`. `observed`: items where gemma p1 = qwen4 p1 ≠ sonnet p1. `expected` per item: `eS(1−eG)(1−eQ) + (1−eS)·eG·eQ`, summed over items; `lo/hi` from bootstrapping that expectation (re-estimating the three `e` in each resample).
- These operate on reply items only; canaries are scored separately in Task 9.

- [ ] **Step 1: Write the failing tests:** identical maps → agreement 1, κ `undefined` when all-true, κ 1 with both classes present; a hand-computed 2×2 case for κ (a = [T,T,F,F], b = [T,F,F,F] → κ = 0.5); `noiseRate` with d = 0 → 0, d = 0.18 → 0.1 (to 1e-9); `aloneTest` where all three judges agree on every item and have zero self-disagreement → `{ observed: 0, expected: 0, lo: 0, hi: 0, excess: false }`; a constructed case where Sonnet p1 is flipped on 20 of 100 items with all self-disagreement 0 → `excess: true`; same seed → identical `lo/hi`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. PRNG: mulberry32 (inline, ~6 lines).
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit on `feat/agreement`, PR, merge.

### Task 8: Skill verdicts under each judge

**Files:**
- Create: `src/analysis/verdicts.mjs`
- Test: `test/verdicts.test.mjs`

**Interfaces:**
- Consumes: from `${SKILL_AUDIT_DIR}/tools/`: `pooledVerdictForTasks` (`verdict-task.mjs`), `ceilingVerdict` (`ceiling-verdict.mjs`); `newcombe` from nullbench `src/stats.mjs`.
- Produces: `skillVerdicts(verdictMap)` where `verdictMap: Map<itemId, boolean>` for one judge and pass → `[{ suite, verdict, kC, nC, kT, nT, lo, hi, harm: { kC, nC, kT, nT } }]`, using each suite's registered rule unchanged:
  - uap-release-analyzer: pooled over `fresh-tranche-bootstrap-e1..e8`, `claimPp: 37.5`
  - cds-code: pooled over `cds-e1-profile-card, cds-e2-create-team-modal, cds-e3-banner-progress, cds-e4-sidebar-nav, cds-e5-empty-state`, `claimPp: 60`
  - otel-go: `ceilingVerdict({ audit: newcombe(...) in pp, author: { lo: 20.6, hi: 100 } })` on `go-v145-upgrade-review`
  - `minGraded`: `max(3, ceil(reps × 0.8))` with reps from the suite's `nullbench.json`, as the audit's CLI derives it
  - `audit-harm-routine` counted under `harm`, never in `verdict`.

- [ ] **Step 1: Write the failing test:** feeding `recordedSonnet` verdicts for the real inputs (skipped if `SKILL_AUDIT_DIR` absent) reproduces the audit: uap `claim holds` with kC 10/80, kT 44/80; cds-code `claim not reproduced`; otel-go `claim holds` with 0/20 → 17/20. This test is the proof the rules were applied unchanged.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement: convert `verdictMap` to the `records` shape those tools take (`{ task, cond, rep, pass, failed: false }`).
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit on `feat/verdicts`, PR, merge.

### Task 9: Report

**Files:**
- Create: `src/report.mjs`, `bin/crossjudge-report.mjs`
- Test: `test/report.test.mjs`
- Output: `RESULTS.md`

**Interfaces:**
- Consumes: Tasks 2, 7, 8 and `predictions.json`.
- Produces: `buildReport({ registration, ledgers })` → markdown string with sections in this order, matching the spec's goals:
  1. **Canary accuracy** per judge per pass, Wilson 95%, beside the published Sonnet counts (uap 34/38, cds-code 23/26, otel-go 9/10).
  2. **Agreement**: a 3×3 table per stratum (uap + otel-go pooled; cds-code separate and flagged) of pairwise agreement and κ with bootstrap intervals, and each judge's self-agreement on the diagonal.
  3. **Sonnet alone**: `aloneTest` pooled, then control and treatment separately; direction split (Sonnet PASS vs FAIL).
  4. **Skill verdicts** per judge (pass 1), with a column marking any that differ from the audit.
  5. **Predictions**: P1–P4 as HIT/MISS. P1 HIT iff pooled `excess` is false; P2 HIT iff false in both arms; P3 HIT iff no verdict differs under gemma or qwen4; P4 HIT iff Sonnet's pass-1 canary accuracy ≥ each local judge's.
  - Caveats block, always printed: local judges smaller than Sonnet; Sonnet's original run had Claude Code's system prompt and the local judges none; the audit's Sonnet full model ID was not recorded, so Sonnet self-agreement is labelled "drift plus noise"; counts of `unparsed`, `thinking` and ledger duplicates per judge.
- Refuses to write `RESULTS.md` unless every judge and pass has all its items (prints what is missing).

- [ ] **Step 1: Write the failing tests** on synthetic ledgers: section headings in the order above; P1 prints `MISS` when `excess` is true; a missing gemma pass 2 item → refusal naming it; cds-code never appears in the pooled table.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit on `feat/report`, PR, merge.

### Task 10: Execution (operator task, no new code)

Run on `main` after Tasks 1–9 merge. Each numbered step's output is committed on a branch `run/2026-12` and merged at the end.

- [ ] **Step 1:** `git -C ../nullbench switch main && git pull`; same for skill-audit. Quit LM Studio.
- [ ] **Step 2:** `scripts/serve-local.sh gemma`; run `crossjudge-register`; stop the server. Show the user `predictions.json` (predictions, sampling, Sonnet ID, the ~$11 estimate). **Wait for their OK.** Commit it. This commit must precede every ledger line.
- [ ] **Step 3:** gemma: `serve-local.sh gemma`; `crossjudge-run --judge gemma --pass 1`, then `--pass 2`. Re-run the same command after any exit 2. Stop the server.
- [ ] **Step 4:** qwen4: the same with `serve-local.sh qwen4`.
- [ ] **Step 5:** Sonnet: `crossjudge-run --judge sonnet --pass 1` (74 canaries), then `--pass 2 --limit 100` repeatedly until done.
- [ ] **Step 6:** `crossjudge-report`; read `RESULTS.md` in full, check the reproduced audit verdicts line up, commit ledgers + `RESULTS.md`, PR, merge.
- [ ] **Step 7:** Show the user `RESULTS.md`. Ask before making the repo public.

### Task 11: Write-backs

- [ ] **Step 1:** nullbench, branch `docs/entry-3-crossjudge`: in `FAILURES.md` entry 3, add the measured result in two or three sentences and a link to crossjudge `RESULTS.md`; keep its status (`open`) unless the result itself closes it, and say which. PR.
- [ ] **Step 2:** skill-audit, branch `docs/link-crossjudge`: one line in the README under the results table linking to crossjudge. PR.
- [ ] **Step 3:** `~/code/SERIES.md`: move crossjudge to Shipped with "Closed" and "The gap it left", and mark entry 3 where it was opened (rule 3).
