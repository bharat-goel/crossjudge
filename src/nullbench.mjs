// nullbench's own judge prompt, verdict parser, statistics and CLI invoker, imported from
// the sibling checkout. Never copied: the point is that every judge sees the byte-identical
// prompt nullbench gave Sonnet.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { paths } from "./paths.mjs";

const dir = paths().nullbench;
const load = (rel) => import(pathToFileURL(join(dir, rel)).href);
const judge = await load("src/judge.mjs");
const stats = await load("src/stats.mjs");
const claude = await load("src/claude.mjs");

export const nb = {
  judgePrompt: judge.judgePrompt,
  parseVerdict: judge.parseVerdict,
  wilson: stats.wilson,
  newcombe: stats.newcombe,
  invoke: claude.invoke,
  judgeSource: () => readFileSync(join(dir, "src/judge.mjs"), "utf8"),
};
