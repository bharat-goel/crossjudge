// The inputs: every graded reply and every canary from skill-audit's three final runs.
// Nothing here is copied out of skill-audit; it is read in place, and inputsHash() pins
// exactly what was read so a run can refuse to start if any of it changed.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

/** The final run of each suite: what the published findings rest on. VOID runs are excluded. */
export const SUITES = [
  { suite: "uap-release-analyzer", run: "2026-09-24T21-19-06Z" },
  { suite: "cds-code", run: "2026-09-29T14-58-45Z" },
  { suite: "otel-go", run: "2026-09-29T15-22-53Z" },
];

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

export function taskSpec(skillAudit, suite, task) {
  return readJson(join(skillAudit, "suites", suite, "tasks", `${task}.json`));
}

/**
 * @returns {Array<{id:string, suite:string, kind:"reply"|"canary", task:string,
 *   taskKind:"signal"|"harm", cond?:string, rep?:number, label?:string, expect?:"PASS"|"FAIL",
 *   reply:string, prompt:string, rubric:string, sonnetRecorded?:boolean}>}
 */
export function loadItems({ skillAudit, suites = SUITES }) {
  const items = [];
  for (const { suite, run } of suites) {
    const dir = join(skillAudit, "suites", suite);
    const kinds = Object.fromEntries(readJson(join(dir, "nullbench.json")).tasks.map((t) => [t.id, t.kind]));
    const specs = new Map();
    const spec = (task) => {
      if (!specs.has(task)) specs.set(task, taskSpec(skillAudit, suite, task));
      return specs.get(task);
    };
    const base = (task) => ({ suite, task, taskKind: kinds[task], prompt: spec(task).prompt, rubric: spec(task).verify.rubric });

    for (const r of readJson(join(dir, "results", run, "records.json")).records) {
      const file = join(dir, "results", run, "raw", `${r.task}__${r.cond}__${r.rep}.txt`);
      if (!existsSync(file)) throw new Error(`reply listed in records.json is missing on disk: ${file}`);
      items.push({
        id: `${suite}/${r.task}/${r.cond}/${r.rep}`, kind: "reply", ...base(r.task),
        cond: r.cond, rep: r.rep, reply: readFileSync(file, "utf8"), sonnetRecorded: r.pass,
      });
    }
    for (const [task, list] of Object.entries(readJson(join(dir, "canaries.json")))) {
      for (const c of list) {
        items.push({
          id: `${suite}/${task}/canary/${c.label}`, kind: "canary", ...base(task),
          label: c.label, expect: c.expect, reply: c.reply,
        });
      }
    }
  }
  return items;
}

/** sha256 over every item's id, reply, prompt and rubric, plus nullbench's judge source. */
export function inputsHash(items, { nullbenchJudgeSource }) {
  const h = createHash("sha256");
  for (const i of [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    h.update(JSON.stringify([i.id, i.reply, i.prompt, i.rubric, i.expect ?? null]));
    h.update("\n");
  }
  h.update(nullbenchJudgeSource);
  return h.digest("hex");
}
