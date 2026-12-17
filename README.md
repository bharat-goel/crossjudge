# crossjudge

Re-grades the replies [skill-audit](https://github.com/bharat-goel/skill-audit) already
collected with judges from two other model families (gemma, Qwen4) running locally, plus a
second Sonnet pass, and measures whether Sonnet's disagreements are Claude-specific or
ordinary judge noise. It turns nullbench's `FAILURES.md` entry 3 from a disclosure into a
number. Design: [`docs/superpowers/specs/2026-12-16-crossjudge-design.md`](docs/superpowers/specs/2026-12-16-crossjudge-design.md).

Needs [nullbench](https://github.com/bharat-goel/nullbench) and skill-audit checked out as
sibling directories (override with `NULLBENCH_DIR` / `SKILL_AUDIT_DIR`). Node ≥ 22, no
dependencies.
