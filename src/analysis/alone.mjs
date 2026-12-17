// FAILURES.md entry 3, as a number. A judge is "alone" on a reply when the other two agree
// with each other and it differs. Every judge is alone sometimes: from random flips (which
// self-disagreement measures) and from stable quirks of its own (which it does not). So an
// excess over the noise expectation, by itself, says nothing about the Claude family; only
// Sonnet standing alone clearly more than the other judges do is Claude-specific.
import { mulberry32 } from "./agreement.mjs";

const JUDGES = ["sonnet", "gemma", "qwen4"];
const disagree = (a, b, ids) => ids.filter((id) => a.get(id) !== b.get(id)).length / ids.length;

/** Two independent flips at rate e disagree with probability 2e(1-e); invert for e. */
export function noiseRate(pass1, pass2, ids = [...pass1.keys()]) {
  const d = disagree(pass1, pass2, ids);
  if (d > 0.5) throw new Error(`self-disagreement ${d.toFixed(3)} is above 0.5: not a judge, a coin (got ${d})`);
  return (1 - Math.sqrt(1 - 2 * d)) / 2;
}
// For the statistics: a judge past d = 0.5 is treated as a coin (e = 0.5) instead of aborting.
const rateOrHalf = (p1, p2, ids) => Math.min(0.5, (1 - Math.sqrt(Math.max(0, 1 - 2 * disagree(p1, p2, ids)))) / 2);

const others = (j) => JUDGES.filter((k) => k !== j);
const isAlone = (j, J, id) => { const [a, b] = others(j); return J[a][0].get(id) === J[b][0].get(id) && J[j][0].get(id) !== J[a][0].get(id); };

/** Observed minus expected "alone" count for every judge, on a (possibly resampled) id list. */
function excesses(J, ids) {
  const e = Object.fromEntries(JUDGES.map((j) => [j, rateOrHalf(J[j][0], J[j][1], ids)]));
  const out = {};
  for (const j of JUDGES) {
    const [a, b] = others(j);
    const observed = ids.filter((id) => isAlone(j, J, id)).length;
    const expected = ids.length * (e[j] * (1 - e[a]) * (1 - e[b]) + (1 - e[j]) * e[a] * e[b]);
    out[j] = { observed, expected, excess: observed - expected };
  }
  return { out, e };
}

/**
 * Paired bootstrap over replies: each draw resamples the replies, then recomputes every
 * observed count, every noise rate and every expectation on that draw.
 * @param {{sonnet:[Map,Map], gemma:[Map,Map], qwen4:[Map,Map], itemIds:string[], B?:number, seed?:number}} j
 * @returns {{judges: Record<string,{observed:number, expected:number, excess:number, lo:number, hi:number, direction:{pass:number, fail:number}}>,
 *   vs: {gemma:{point:number, lo:number, hi:number}, qwen4:{point:number, lo:number, hi:number}},
 *   claudeSpecific: boolean, rates: Record<string, number>}}
 */
export function aloneTest({ sonnet, gemma, qwen4, itemIds, B = 2000, seed = 20261216 }) {
  const J = { sonnet, gemma, qwen4 };
  const point = excesses(J, itemIds);
  const rand = mulberry32(seed);
  const draws = { sonnet: [], gemma: [], qwen4: [], vsGemma: [], vsQwen4: [] };
  for (let b = 0; b < B; b++) {
    const s = Array.from({ length: itemIds.length }, () => itemIds[Math.floor(rand() * itemIds.length)]);
    const { out } = excesses(J, s);
    for (const j of JUDGES) draws[j].push(out[j].excess);
    draws.vsGemma.push(out.sonnet.excess - out.gemma.excess);
    draws.vsQwen4.push(out.sonnet.excess - out.qwen4.excess);
  }
  const ci = (xs) => {
    xs.sort((x, y) => x - y);
    const q = (p) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
    return { lo: q(0.025), hi: q(0.975) };
  };
  const judges = {};
  for (const j of JUDGES) {
    const aloneIds = itemIds.filter((id) => isAlone(j, J, id));
    judges[j] = { ...point.out[j], ...ci(draws[j]),
      direction: { pass: aloneIds.filter((id) => J[j][0].get(id)).length, fail: aloneIds.filter((id) => !J[j][0].get(id)).length } };
  }
  const vs = {
    gemma: { point: point.out.sonnet.excess - point.out.gemma.excess, ...ci(draws.vsGemma) },
    qwen4: { point: point.out.sonnet.excess - point.out.qwen4.excess, ...ci(draws.vsQwen4) },
  };
  return { judges, vs, claudeSpecific: vs.gemma.lo > 0 && vs.qwen4.lo > 0, rates: point.e };
}
