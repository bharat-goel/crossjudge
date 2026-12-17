// Agreement between two judges' verdicts (Map<itemId, boolean>), over the items both graded.

const shared = (a, b) => [...a.keys()].filter((k) => b.has(k));

/** Agreement over a list of ids; a repeated id (a bootstrap draw) counts once per occurrence. */
export const agreementOn = (a, b, ids) => ids.filter((k) => a.get(k) === b.get(k)).length / ids.length;

/** Cohen's kappa over a list of ids; undefined when chance agreement is 1 (a class empty in both), never NaN. */
export function kappaOn(a, b, ids) {
  const n = ids.length;
  const po = agreementOn(a, b, ids);
  const pa = ids.filter((k) => a.get(k)).length / n;
  const pb = ids.filter((k) => b.get(k)).length / n;
  const pe = pa * pb + (1 - pa) * (1 - pb);
  return pe === 1 ? undefined : (po - pe) / (1 - pe);
}

export const agreement = (a, b) => agreementOn(a, b, shared(a, b));
export const kappa = (a, b) => kappaOn(a, b, shared(a, b));

export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];

/** Percentile bootstrap over item ids. Resamples whose stat is undefined are skipped and counted. */
export function bootstrap(itemIds, statFn, { B = 2000, seed = 20261216 } = {}) {
  const rand = mulberry32(seed);
  const vals = [];
  let undefinedDraws = 0;
  for (let b = 0; b < B; b++) {
    const s = Array.from({ length: itemIds.length }, () => itemIds[Math.floor(rand() * itemIds.length)]);
    const v = statFn(s);
    if (v === undefined || Number.isNaN(v)) undefinedDraws++; else vals.push(v);
  }
  vals.sort((x, y) => x - y);
  return {
    point: statFn(itemIds),
    lo: vals.length ? quantile(vals, 0.025) : undefined,
    hi: vals.length ? quantile(vals, 0.975) : undefined,
    undefinedDraws,
  };
}

