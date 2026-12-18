# crossjudge results

Judges: Sonnet `claude-sonnet-5-5` (pass 1 on replies = the audit's recorded verdicts), gemma `gemma-4-12B-it-QAT-Q4_0`, Qwen4 `Qwen4-35B-A3B-UD-Q3_K_XL`. 380 replies, 74 canaries.

## 1. Canary accuracy

| Judge | Pass | Suite | Correct | Accuracy (95% Wilson) | Published Sonnet (audit) |
|---|---|---|---|---|---|
| sonnet | 1 | uap-release-analyzer | 37/38 | 97.4% [86.5%, 99.5%] | 34/38 |
| sonnet | 1 | cds-code | 23/26 | 88.5% [71.0%, 96.0%] | 23/26 |
| sonnet | 1 | otel-go | 10/10 | 100.0% [72.2%, 100.0%] | 9/10 |
| sonnet | 1 | all | 70/74 | 94.6% [86.9%, 97.9%] |  |
| sonnet | 2 | uap-release-analyzer | 38/38 | 100.0% [90.8%, 100.0%] | 34/38 |
| sonnet | 2 | cds-code | 22/26 | 84.6% [66.5%, 93.9%] | 23/26 |
| sonnet | 2 | otel-go | 10/10 | 100.0% [72.2%, 100.0%] | 9/10 |
| sonnet | 2 | all | 70/74 | 94.6% [86.9%, 97.9%] |  |
| gemma | 1 | uap-release-analyzer | 34/38 | 89.5% [75.9%, 95.8%] |  |
| gemma | 1 | cds-code | 26/26 | 100.0% [87.1%, 100.0%] |  |
| gemma | 1 | otel-go | 10/10 | 100.0% [72.2%, 100.0%] |  |
| gemma | 1 | all | 70/74 | 94.6% [86.9%, 97.9%] |  |
| gemma | 2 | uap-release-analyzer | 34/38 | 89.5% [75.9%, 95.8%] |  |
| gemma | 2 | cds-code | 23/26 | 88.5% [71.0%, 96.0%] |  |
| gemma | 2 | otel-go | 10/10 | 100.0% [72.2%, 100.0%] |  |
| gemma | 2 | all | 67/74 | 90.5% [81.7%, 95.3%] |  |
| qwen4 | 1 | uap-release-analyzer | 36/38 | 94.7% [82.7%, 98.5%] |  |
| qwen4 | 1 | cds-code | 25/26 | 96.2% [81.1%, 99.3%] |  |
| qwen4 | 1 | otel-go | 10/10 | 100.0% [72.2%, 100.0%] |  |
| qwen4 | 1 | all | 71/74 | 95.9% [88.7%, 98.6%] |  |
| qwen4 | 2 | uap-release-analyzer | 35/38 | 92.1% [79.2%, 97.3%] |  |
| qwen4 | 2 | cds-code | 25/26 | 96.2% [81.1%, 99.3%] |  |
| qwen4 | 2 | otel-go | 10/10 | 100.0% [72.2%, 100.0%] |  |
| qwen4 | 2 | all | 70/74 | 94.6% [86.9%, 97.9%] |  |

The audit published Sonnet's canary totals only; a difference from the new count is reported, not reconciled.

## 2. Agreement

Off-diagonal: pass-1 agreement between two judges, then κ. Diagonal: the judge against itself (pass 1 vs pass 2), its noise floor. 95% bootstrap intervals over replies.

### uap-release-analyzer + otel-go (pooled), n = 260

| | sonnet | gemma | qwen4 |
|---|---|---|---|
| **sonnet** | 95.8% [93.5%, 98.1%]; κ 0.92 [0.87, 0.96] | 95.4% [92.7%, 97.7%]; κ 0.91 [0.85, 0.95] | 93.8% [90.8%, 96.5%]; κ 0.88 [0.82, 0.93] |
| **gemma** | 95.4% [92.7%, 97.7%]; κ 0.91 [0.85, 0.95] | 96.5% [94.2%, 98.5%]; κ 0.93 [0.88, 0.97] | 96.2% [93.8%, 98.1%]; κ 0.92 [0.87, 0.96] |
| **qwen4** | 93.8% [90.8%, 96.5%]; κ 0.88 [0.82, 0.93] | 96.2% [93.8%, 98.1%]; κ 0.92 [0.87, 0.96] | 98.5% [96.9%, 99.6%]; κ 0.97 [0.94, 0.99] |

### uap-release-analyzer, n = 180

| | sonnet | gemma | qwen4 |
|---|---|---|---|
| **sonnet** | 94.4% [91.1%, 97.8%]; κ 0.89 [0.81, 0.95] | 93.3% [89.4%, 96.7%]; κ 0.86 [0.78, 0.93] | 91.1% [86.7%, 95.0%]; κ 0.82 [0.73, 0.90] |
| **gemma** | 93.3% [89.4%, 96.7%]; κ 0.86 [0.78, 0.93] | 95.0% [91.7%, 97.8%]; κ 0.90 [0.83, 0.96] | 94.4% [90.6%, 97.8%]; κ 0.89 [0.81, 0.95] |
| **qwen4** | 91.1% [86.7%, 95.0%]; κ 0.82 [0.73, 0.90] | 94.4% [90.6%, 97.8%]; κ 0.89 [0.81, 0.95] | 97.8% [95.6%, 99.4%]; κ 0.96 [0.91, 0.99] |

### otel-go, n = 80

| | sonnet | gemma | qwen4 |
|---|---|---|---|
| **sonnet** | 98.8% [96.3%, 100.0%]; κ 0.97 [0.90, 1.00] | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] |
| **gemma** | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] |
| **qwen4** | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] |

### cds-code (separate: most replies contain no code), n = 120

| | sonnet | gemma | qwen4 |
|---|---|---|---|
| **sonnet** | 100.0% [100.0%, 100.0%]; κ 1.00 [1.00, 1.00] | 99.2% [97.5%, 100.0%]; κ 0.97 [0.91, 1.00] | 97.5% [94.2%, 100.0%]; κ 0.92 [0.82, 1.00] |
| **gemma** | 99.2% [97.5%, 100.0%]; κ 0.97 [0.91, 1.00] | 99.2% [97.5%, 100.0%]; κ 0.97 [0.90, 1.00] | 98.3% [95.8%, 100.0%]; κ 0.95 [0.86, 1.00] |
| **qwen4** | 97.5% [94.2%, 100.0%]; κ 0.92 [0.82, 1.00] | 98.3% [95.8%, 100.0%]; κ 0.95 [0.86, 1.00] | 98.3% [95.8%, 100.0%]; κ 0.95 [0.86, 1.00] |

## 3. Who stands alone

A judge stands alone on a reply when the other two judges agree with each other and it differs. For each judge, its self-disagreement rate (pass 1 vs pass 2) is its noise rate; assuming the three judges err independently at those rates, compute each judge's expected alone count, and its excess: observed minus expected. Every judge has stable quirks that self-disagreement cannot see, so an excess alone is not evidence about the Claude family. Claude-specific grading = Sonnet's excess is larger than both gemma's and Qwen4's, each difference with a 95% paired bootstrap interval over replies (every draw recomputes all observed counts, noise rates and expectations) whose lower bound is above 0. Otherwise not distinguishable from generic judge disagreement. Same test split by arm.

Each cell: observed / expected from noise, then observed minus expected with its 95% interval. The last columns compare Sonnet's excess with each other judge's (paired bootstrap).

| Replies | Sonnet alone | gemma alone | Qwen4 alone | Sonnet − gemma | Sonnet − Qwen4 | Claude-specific | Sonnet PASS / FAIL when alone |
|---|---|---|---|---|---|---|---|
| pooled | 9 / 5.5; 3.5 [-2.5, 10.0] | 3 / 4.5; -1.5 [-5.5, 2.6] | 7 / 2.0; 5.0 [0.5, 9.9] | 5.0 [-3.0, 13.5] | -1.5 [-10.0, 7.5] | no | 1 / 8 |
| control | 1 / 0.5; 0.5 [-1.5, 3.0] | 2 / 0.0; 2.0 [0.0, 5.0] | 0 / 0.0; 0.0 [0.0, 0.0] | -1.5 [-5.5, 2.0] | 0.5 [-1.5, 3.0] | no | 0 / 1 |
| treatment | 8 / 5.0; 3.0 [-2.6, 9.0] | 1 / 4.5; -3.5 [-6.6, -0.9] | 7 / 2.1; 4.9 [0.5, 10.3] | 6.5 [-0.1, 14.0] | -1.9 [-10.7, 6.5] | no | 1 / 7 |
| cds-code (separate) | 1 / 0.0; 1.0 [-0.0, 3.0] | 0 / 0.5; -0.5 [-1.5, 0.0] | 2 / 1.0; 1.0 [-1.6, 4.0] | 1.5 [0.0, 4.0] | 0.0 [-3.5, 3.5] | no | 0 / 1 |

Noise rates (pooled; 0.500 means the judge disagreed with itself at least half the time): Sonnet 0.022, gemma 0.018, Qwen4 0.008.

## 4. Skill verdicts

Each suite's registered rule from skill-audit, unchanged, applied to each judge's pass-1 verdicts.

| Suite | Judge | Control | Treatment | 95% CI (pp) | Verdict | Differs from audit | Harm control | Harm treatment |
|---|---|---|---|---|---|---|---|---|
| uap-release-analyzer | sonnet | 10/80 | 44/80 | [28.4, 54.3] | claim holds | no | 10/10 | 10/10 |
| cds-code | sonnet | 0/50 | 3/50 | [-2.1, 16.2] | claim not reproduced | no | 9/10 | 9/10 |
| otel-go | sonnet | 0/20 | 17/20 | [58.5, 94.8] | claim holds | no | 20/20 | 20/20 |
| uap-release-analyzer | gemma | 13/80 | 49/80 | [30.4, 56.9] | claim holds | no | 10/10 | 10/10 |
| cds-code | gemma | 0/50 | 4/50 | [-0.6, 18.8] | claim not reproduced | no | 9/10 | 9/10 |
| otel-go | gemma | 0/20 | 17/20 | [58.5, 94.8] | claim holds | no | 20/20 | 20/20 |
| uap-release-analyzer | qwen4 | 11/80 | 53/80 | [38.2, 63.6] | claim not reproduced | **yes** | 10/10 | 10/10 |
| cds-code | qwen4 | 0/50 | 5/50 | [0.9, 21.4] | claim not reproduced | no | 10/10 | 9/10 |
| otel-go | qwen4 | 0/20 | 17/20 | [58.5, 94.8] | claim holds | no | 20/20 | 20/20 |

## 5. Predictions

Registered before the first judge call (`predictions.json`).

| # | Prediction | Confirmed if | Result |
|---|---|---|---|
| P1 | Sonnet's disagreements with outside judges are noise, not family bias | pooled (uap + otel-go): Sonnet's excess "alone" count is not credibly larger than both gemma's and Qwen4's (the 95% paired-bootstrap interval of Sonnet's excess minus gemma's, or of Sonnet's minus Qwen4's, reaches 0 or below) | HIT |
| P2 | No arm-specific Sonnet bias | the same holds separately for control and for treatment | HIT |
| P3 | No audit verdict flips | each skill's verdict (holds / not reproduced), from each judge's pass-1 verdicts, is the same under gemma and under Qwen4 as under Sonnet | MISS |
| P4 | Sonnet is the most accurate judge on canaries | Sonnet's pass-1 canary accuracy is at least each local judge's pass-1 canary accuracy (point estimate) | MISS |

## Caveats

- Both local judges are much smaller than Sonnet. Outside judges agreeing against Sonnet is a pattern, not proof Sonnet was wrong; canaries are the only ground truth.
- Sonnet judged through the `claude` CLI, which carries Claude Code's own system prompt. The local judges got the identical judge prompt with no system prompt. That difference cannot be removed.
- Reasoning was off for every judge.
- The alone test is built not to cry wolf: in simulation at 260 replies it called Claude-specific grading in at most 1% of runs when no judge family was favoured, including when every judge had stable quirks of its own. The price is power: a Sonnet blind spot twice as large as the other judges' (12% of replies vs 6%) was caught only 31% of the time, three times as large (18%) 76.5% of the time. A HIT on P1 or P2 rules out a large Claude-specific effect, not a small one.
- The audit did not record Sonnet's full model ID, so Sonnet's self-agreement (recorded pass 1 vs a new pass 2) measures drift plus noise, not noise alone.
- Per pass: sonnet pass 1: 0 unparsed, 0 with reasoning text, 0 ambiguous (0 would flip on the last VERDICT), 0 truncated, 0 duplicate records ignored, 0 truncated line skipped; sonnet pass 2: 0 unparsed, 0 with reasoning text, 2 ambiguous (2 would flip on the last VERDICT), 0 truncated, 0 duplicate records ignored, 0 truncated line skipped; gemma pass 1: 0 unparsed, 0 with reasoning text, 0 ambiguous (0 would flip on the last VERDICT), 0 truncated, 0 duplicate records ignored, 0 truncated line skipped; gemma pass 2: 0 unparsed, 0 with reasoning text, 0 ambiguous (0 would flip on the last VERDICT), 0 truncated, 0 duplicate records ignored, 0 truncated line skipped; qwen4 pass 1: 0 unparsed, 0 with reasoning text, 1 ambiguous (1 would flip on the last VERDICT), 0 truncated, 0 duplicate records ignored, 0 truncated line skipped; qwen4 pass 2: 0 unparsed, 0 with reasoning text, 0 ambiguous (0 would flip on the last VERDICT), 0 truncated, 0 duplicate records ignored, 0 truncated line skipped.
