import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Absolute paths to this repo and the two sibling repos it reads (never copies). */
export function paths() {
  return {
    root: ROOT,
    nullbench: resolve(ROOT, process.env.NULLBENCH_DIR ?? "../nullbench"),
    skillAudit: resolve(ROOT, process.env.SKILL_AUDIT_DIR ?? "../skill-audit"),
  };
}
