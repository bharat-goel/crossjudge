// Each skill's verdict under one judge, using the rule skill-audit registered for that
// suite, imported from skill-audit itself and applied unchanged. The proof that nothing
// was re-derived: fed the audit's own Sonnet verdicts, this reproduces its findings.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { paths } from "../paths.mjs";
import { nb } from "../nullbench.mjs";

const { skillAudit } = paths();
const tool = (f) => import(pathToFileURL(join(skillAudit, "tools", f)).href);

/** The registered rules, from each suite's DEVIATIONS.md / findings. */
export const RULES = {
  "uap-release-analyzer": { kind: "pooled", claimPp: 37.5, tasks: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `fresh-tranche-bootstrap-e${n}`) },
  "cds-code": { kind: "pooled", claimPp: 60, tasks: ["cds-e1-profile-card", "cds-e2-create-team-modal", "cds-e3-banner-progress", "cds-e4-sidebar-nav", "cds-e5-empty-state"] },
  "otel-go": { kind: "ceiling", author: { lo: 20.6, hi: 100 }, task: "go-v145-upgrade-review" },
};

const arm = (records, tasks, cond) => {
  const rs = records.filter((r) => tasks.includes(r.task) && r.cond === cond);
  return { k: rs.filter((r) => r.pass).length, n: rs.length };
};

/**
 * @param {Map<string, boolean>} verdictMap one judge, one pass, keyed by Item.id
 * @param {{items: object[]}} ctx the reply items (for task/cond/rep)
 */
export async function skillVerdicts(verdictMap, { items }) {
  const { pooledVerdictForTasks } = await tool("verdict-task.mjs");
  const { ceilingVerdict } = await tool("ceiling-verdict.mjs");
  const out = [];
  for (const [suite, rule] of Object.entries(RULES)) {
    const records = items
      .filter((i) => i.suite === suite && i.kind === "reply" && verdictMap.has(i.id))
      .map((i) => ({ task: i.task, cond: i.cond, rep: i.rep, pass: verdictMap.get(i.id), failed: false }));
    const harmTasks = [...new Set(items.filter((i) => i.suite === suite && i.taskKind === "harm").map((i) => i.task))];
    const hC = arm(records, harmTasks, "control"), hT = arm(records, harmTasks, "treatment");
    const harm = { kC: hC.k, nC: hC.n, kT: hT.k, nT: hT.n };

    if (rule.kind === "pooled") {
      const reps = JSON.parse(readFileSync(join(skillAudit, "suites", suite, "nullbench.json"), "utf8")).reps;
      const minGraded = Math.max(3, Math.ceil(reps * 0.8));
      const v = pooledVerdictForTasks({ records, taskIds: rule.tasks, claimPp: rule.claimPp, newcombe: nb.newcombe, minGraded });
      out.push({ suite, verdict: v.verdict, kC: v.kC, nC: v.nC, kT: v.kT, nT: v.nT, lo: v.lo, hi: v.hi, harm });
    } else {
      const c = arm(records, [rule.task], "control"), t = arm(records, [rule.task], "treatment");
      const { lo, hi } = nb.newcombe(c.k, c.n, t.k, t.n);
      const audit = { lo: lo * 100, hi: hi * 100 };
      out.push({ suite, verdict: ceilingVerdict({ audit, author: rule.author }), kC: c.k, nC: c.n, kT: t.k, nT: t.n, ...audit, harm });
    }
  }
  return out;
}
