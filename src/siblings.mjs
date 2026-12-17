import { execFileSync } from "node:child_process";
import { paths } from "./paths.mjs";

const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();

/** HEAD of each sibling. With `requireMain`, refuses unless it is on main with a clean tree. */
export function siblingCommits({ requireMain = false } = {}) {
  const { nullbench, skillAudit } = paths();
  const out = {};
  for (const [k, dir] of Object.entries({ nullbench, skillAudit })) {
    if (requireMain) {
      const branch = git(dir, "rev-parse", "--abbrev-ref", "HEAD");
      if (branch !== "main") throw new Error(`${dir} is on ${branch}, not main`);
      if (git(dir, "status", "--porcelain", "--untracked-files=no")) throw new Error(`${dir} has uncommitted changes`);
    }
    out[k] = git(dir, "rev-parse", "HEAD");
  }
  return out;
}
