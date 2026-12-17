# crossjudge — design

*2026-12-16 · project 4 in `~/code/SERIES.md` ("Measurements that lie")*

## Why

nullbench's `FAILURES.md` entry 3 says the judge shares a model family with the subject:
Sonnet grades Sonnet's replies. Today that is a disclosure with no number behind it. It
also shows up in practice: every skill-audit run is stamped EXPLORATORY because the Sonnet
judge misgraded some of its canaries (uap 4/38, cds-code 3/26, otel-go 1/10).

crossjudge re-grades the replies skill-audit already collected with judges from two other
model families, running locally, and measures where they disagree with Sonnet. The question
it answers: **when Sonnet's verdict differs from outside judges, is that Claude-specific,
or ordinary judge noise?**

## Goals

1. Each judge's accuracy on the 74 canaries (replies with a known correct verdict).
2. How often each pair of judges agrees, against how often each judge agrees **with itself**
   on a second pass. Without that noise floor, a disagreement rate means nothing.
3. **The entry-3 signal:** replies where the two outside judges agree with each other and
   Sonnet stands alone, beside how often each outside judge stands alone. Count them, give
   their direction (Sonnet more lenient or stricter), and check whether it depends on the arm. A Sonnet bias that is the same in both arms
   cancels out of the delta; one that differs by arm moves the delta.
4. Each skill's delta and verdict (claim holds / not reproduced) recomputed under each
   judge, so it is visible whether any audit conclusion depends on which judge graded it.
5. A short result that updates `FAILURES.md` entry 3 and `SERIES.md` (rule 3: mark the gap
   where it was opened, link forward).

## Non-goals

- New subject runs. Only the replies that exist are graded.
- Human grading. The user chose two local judges over blind-grading disagreements.
- Fixing the cds-code headless-write problem (entry 14) or trigger evaluation.
- A blog post. Possible later, not part of this.
- Changing nullbench's judge prompt.

## Anti-goals (would make this a failure even if it ran)

- **A majority vote presented as the truth.** Both local judges are much smaller than
  Sonnet. Two of them outvoting Sonnet is a pattern, not proof Sonnet was wrong. Canaries
  are the only ground truth, and the write-up says so.
- **A different prompt per judge.** Every judge gets the byte-identical prompt nullbench's
  `judgePrompt(task, reply)` builds, imported rather than copied.
- **Dropping unusable verdicts.** A judge that answers without a parseable verdict is a
  FAIL, per nullbench's own rule (`judge.mjs`), and the count is reported per judge. A
  call that never answered is retried, never counted.
- **Results before predictions.** Predictions are committed, with a hash of the inputs,
  before the first judge call. The same rule this series applies to everyone else.

## Inputs (all already on disk)

From skill-audit `main`, the final run of each suite:

| Suite | Run | Graded replies | Canaries |
|---|---|---|---|
| uap-release-analyzer | `results/2026-09-24T21-19-06Z` | 180 | 38 |
| cds-code | `results/2026-09-29T14-58-45Z` | 120 | 26 |
| otel-go | `results/2026-09-29T15-22-53Z` | 80 | 10 |
| **Total** | | **380** | **74** |

- Reply text: `raw/<task>__<cond>__<rep>.txt`. Sonnet's verdict: `records.json` (`pass`,
  `why`). Prompt and rubric: `suites/<suite>/tasks/<task>.json` (`prompt`, `verify.rubric`).
  Canaries: `suites/<suite>/canaries.json`, keyed by task, each with `reply` and `expect`.
- Replies are short: 1.1k–3.2k characters on average, 4.9k at most, so every prompt fits
  any context window used here.
- The earlier VOID runs are excluded: they are not what the findings rest on.

## Judges

| Judge | Family | How it runs | Passes |
|---|---|---|---|
| Sonnet | Anthropic | reply verdicts from `records.json`; new passes through nullbench's own `invoke` (the `claude` CLI), same as the audit | replies: 1 recorded + 1 new. Canaries: 2 new (per-canary verdicts were never recorded) |
| gemma-4-12b-qat (Q4_0 GGUF) | Google | llama-server, LM Studio runtime 2.86.1 | 2 |
| Qwen4-35B-A3B (UD-Q3_K_XL) | Alibaba | same llama-server; settings from `~/code/qwen4-fit/serve.sh` (≤34 GPU layers, `per_layer_token_embd` on CPU, mmap, reasoning off) | 2 |

That is 454 calls per local pass, four local passes (1,816 calls, free), plus 380 + 148 = 528
paid Sonnet calls (~$11 at nullbench's $0.02/call estimate).

## Decided

- **Two local judges, no human grading** (user's choice). Qwen4 was added specifically so
  "different family" is not confused with "one odd model".
- **Both local judges run through llama-server, not LM Studio.** One server for both, and
  it avoids LM Studio's engine dying on the third consecutive request (seen in qgate).
- **One model loaded at a time** (24 GB). Order: gemma pass 1, gemma pass 2, Qwen4 pass 1,
  Qwen4 pass 2. LM Studio is quit during the local passes.
- **The prompt is nullbench's**, imported from `../nullbench/src/judge.mjs` at a pinned
  commit, along with `parseVerdict`. Sent as a single user message, no system prompt.
- **A new public repo, `bharat-goel/crossjudge`**, a sibling of skill-audit and nullbench,
  reading both from disk like skill-audit reads nullbench. skill-audit itself is not
  edited except to link to the result from its README.

## My calls (correct any)

- **A second Sonnet pass (~$9).** Needed for Sonnet's own noise floor; without it the
  local judges have a self-agreement number and Sonnet does not. It runs through the same
  `claude` CLI path as the original, from an empty temp directory outside every repo, so
  it carries the same Claude Code system prompt the original judge had. The local judges
  have no such system prompt. That difference cannot be removed, and the write-up states it.
- **Sampling: each local model at its model card's recommended settings**, not temperature 0.
  Same stance as nullbench's adapter: repeated passes exist to see real variance.
- **Statistics.** Agreement as a percentage and Cohen's κ, each with a 95% bootstrap
  interval over replies; canary accuracy with a Wilson interval; per-skill deltas with
  nullbench's Wilson/Newcombe code. Reported per suite and pooled.
- **Checkpointing.** Every verdict is appended to a JSONL file as it arrives
  (judge, pass, suite, task, cond, rep or canary label, verdict, reason, raw output,
  latency). A crash or a usage-limit stop resumes where it left off. The Sonnet pass runs
  in batches sized to the plan's usage window.
- **Memory watchdog** from `qwen4-fit/serve.sh` (kill the server below 8% free) on both
  local passes.

## Settled after the builder check (my calls)

- **The entry-3 decision rule** (revised 2026-12-17, before registration, after the final
  review showed the first version could not tell Claude bias from any judge's stable quirks).
  A judge stands alone on a reply when the other two judges agree with each other and it differs. For each judge, its self-disagreement rate (pass 1 vs pass 2) is its noise rate; assuming the three judges err independently at those rates, compute each judge's expected alone count, and its excess: observed minus expected. Every judge has stable quirks that self-disagreement cannot see, so an excess alone is not evidence about the Claude family. Claude-specific grading = Sonnet's excess is larger than both gemma's and Qwen4's, each difference with a 95% paired bootstrap interval over replies (every draw recomputes all observed counts, noise rates and expectations) whose lower bound is above 0. Otherwise not distinguishable from generic judge disagreement. Same test split by arm.
  An excess in one arm only is the case that moves a delta.
  Measured by simulation (`scripts/sim-alone-rule.mjs`, 260 replies, 200 runs each): it
  calls Claude-specific grading in at most 1% of runs under every no-bias case tried (pure
  noise, equal stable quirks, shared hard items, quirkier local judges); the first version
  called it in 99.5% with equal stable quirks. Power is the price: a Sonnet-only blind spot
  of 12% against the others' 6% is caught 31% of the time, 18% against 6% 76.5%. A HIT
  rules out a large Claude-specific effect, not a small one, and the report says so.
- **Sonnet's canaries are judged twice, fresh.** The published counts (uap 34/38, cds-code
  23/26, otel-go 9/10) are a reference: the new accuracy is reported beside them and any
  difference is stated, not reconciled away. `uap-release-analyzer/canary-diagnostic.json`
  is from an earlier run and is not used.
- **cds-code is its own stratum, kept out of the pooled headline.** Most of its replies
  contain no code (entry 14), so every judge fails them and agreement is inflated. Its
  numbers are reported separately and flagged; κ is printed as undefined where one class
  is near-empty rather than as a misleadingly high or low number.
- **A skill's verdict under each judge uses that suite's own registered rule, unchanged:**
  the same claimed delta, pooling and interval check skill-audit used (`pooled-verdict.json`
  for uap, `DEVIATIONS.md` for cds-code, the ceiling rule for otel-go). Nothing re-derived.
  Harm tasks (`audit-harm-routine`) are reported as a check, not counted in the verdict,
  as in the audit.
- **Sonnet's model is pinned.** The new Sonnet passes record the full model ID and `claude`
  CLI version and use the full ID, not the moving `sonnet` alias. If the ID differs from the
  one the audit used (recorded where available), Sonnet self-agreement is reported as
  "drift plus noise", not noise.
- **gemma sampling:** the defaults Google publishes for Gemma 4 instruct models, read from
  the model card or the GGUF's embedded generation config and written into the
  predictions file before the run.
- **Updates to nullbench (`FAILURES.md` entry 3) go through a feature branch and a PR**, like
  everything else. `SERIES.md` is a local file and is edited directly.

## Predictions

The user's expectation, in their words (2026-12-16): **"Sonnet's mostly fine."** Turned into
checkable predictions below. The wording of each threshold is my translation and was shown
to the user before the design was approved. These go into the committed predictions file
unchanged, with a hash of the inputs, before the first judge call.

| # | Prediction | Counts as confirmed if | Source |
|---|---|---|---|
| P1 | Sonnet's disagreements with outside judges are noise, not family bias | pooled (uap + otel-go): Sonnet's excess "alone" count is not credibly larger than both gemma's and Qwen4's (the 95% paired-bootstrap interval of Sonnet's excess minus gemma's, or of Sonnet's minus Qwen4's, reaches 0 or below) | user |
| P2 | No arm-specific Sonnet bias | the same holds separately for control and for treatment | user, by implication: a bias in one arm is what would make Sonnet "not fine" for a delta |
| P3 | No audit verdict flips | each skill's verdict (holds / not reproduced), from each judge's pass-1 verdicts, is the same under gemma and under Qwen4 as under Sonnet | user, by implication |
| P4 | Sonnet is the most accurate judge on canaries | Sonnet's pass-1 canary accuracy is at least each local judge's pass-1 canary accuracy (point estimate) | mine: the capability gap should show here |

A miss on any of them is published as a miss, the same as skill-audit's MISS rows.

## Left to the builder

- Code layout, language (Node to match nullbench is the obvious pick), test strategy.
- The exact predictions file format, as long as it is committed and hashed before the
  first call.
- Report layout, as long as it has the five goals above, in that order.
- Retry/back-off details for a server that drops a request.
