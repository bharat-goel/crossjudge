// FAILURES.md entry 3, as a number. "Sonnet alone" = both outside judges agree with each
// other and Sonnet differs. If each judge only ever flips at random, at the rate it
// disagrees with itself, how many of those would chance alone produce?
import { mulberry32 } from "./agreement.mjs";

const disagree = (a, b, ids) => ids.filter((id) => a.get(id) !== b.get(id)).length / ids.length;

/** Two independent flips at rate e disagree with probability 2e(1-e); invert for e. */
export function noiseRate(pass1, pass2, ids = [...pass1.keys()]) {
  const d = disagree(pass1, pass2, ids);
  if (d > 0.5) throw new Error(`self-disagreement ${d.toFixed(3)} is above 0.5: not a judge, a coin (got ${d})`);
  return (1 - Math.sqrt(1 - 2 * d)) / 2;
}
const rateOrHalf = (p1, p2, ids) => Math.min(0.5, (1 - Math.sqrt(Math.max(0, 1 - 2 * disagree(p1, p2, ids)))) / 2);

function expectedAlone(j, ids) {
  const eS = rateOrHalf(j.sonnet[0], j.sonnet[1], ids);
  const eG = rateOrHalf(j.gemma[0], j.gemma[1], ids);
  const eQ = rateOrHalf(j.qwen4[0], j.qwen4[1], ids);
  return ids.length * (eS * (1 - eG) * (1 - eQ) + (1 - eS) * eG * eQ);
}

/**
 * @param {{sonnet:[Map,Map], gemma:[Map,Map], qwen4:[Map,Map], itemIds:string[], B?:number, seed?:number}} j
 * @returns {{observed:number, expected:number, lo:number, hi:number, excess:boolean,
 *   direction:{sonnetPass:number, sonnetFail:number}, rates:{sonnet:number, gemma:number, qwen4:number}}}
 */
export function aloneTest({ sonnet, gemma, qwen4, itemIds, B = 2000, seed = 20261216 }) {
  const j = { sonnet, gemma, qwen4 };
  const aloneIds = itemIds.filter((id) => gemma[0].get(id) === qwen4[0].get(id) && sonnet[0].get(id) !== gemma[0].get(id));
  const rand = mulberry32(seed);
  const draws = [];
  for (let b = 0; b < B; b++) {
    const s = Array.from({ length: itemIds.length }, () => itemIds[Math.floor(rand() * itemIds.length)]);
    draws.push(expectedAlone(j, s));
  }
  draws.sort((x, y) => x - y);
  const q = (p) => draws[Math.min(draws.length - 1, Math.floor(p * draws.length))];
  const hi = q(0.975);
  return {
    observed: aloneIds.length,
    expected: expectedAlone(j, itemIds),
    lo: q(0.025),
    hi,
    excess: aloneIds.length > hi,
    direction: {
      sonnetPass: aloneIds.filter((id) => sonnet[0].get(id)).length,
      sonnetFail: aloneIds.filter((id) => !sonnet[0].get(id)).length,
    },
    rates: { sonnet: noiseRate(sonnet[0], sonnet[1], itemIds), gemma: noiseRate(gemma[0], gemma[1], itemIds), qwen4: noiseRate(qwen4[0], qwen4[1], itemIds) },
  };
}
