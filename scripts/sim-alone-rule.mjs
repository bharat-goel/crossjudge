// Simulation behind the decision rule (2026-12-17): false-positive rate under several no-bias
// scenarios, and power against a real Sonnet-only blind spot. Run: node scripts/sim-alone-rule.mjs (~2 min).
import { aloneTest } from "../src/analysis/alone.mjs";
import { mulberry32 } from "../src/analysis/agreement.mjs";
// scenario: [sonnet stable-quirk rate, gemma, qwen4, random flip rate, hard-item mode]
const scen = {
  "pure noise (null)":                  [0, 0, 0, 0.05, false],
  "equal stable quirks 6% (null, C3)":  [0.06, 0.06, 0.06, 0.03, false],
  "shared hard items (null)":           [0, 0, 0, 0, true],
  "locals quirkier 10%, Sonnet 4% (null)": [0.04, 0.10, 0.10, 0.03, false],
  "Sonnet 12% vs others 6% (bias)":     [0.12, 0.06, 0.06, 0.03, false],
  "Sonnet 18% vs others 6% (bias)":     [0.18, 0.06, 0.06, 0.03, false],
};
const N = 260, sims = 200; const rnd = mulberry32(7);
for (const [name, [qs, qg, qq, flip, hardMode]] of Object.entries(scen)) {
  let claude = 0, sonnetExcess = 0;
  for (let s = 0; s < sims; s++) {
    const ids = Array.from({ length: N }, (_, i) => "r" + i);
    const truth = new Map(ids.map((id) => [id, rnd() < 0.5]));
    const hard = new Map(ids.map((id) => [id, rnd() < 0.15]));
    const mk = (q) => { const quirk = new Map(ids.map((id) => [id, rnd() < q]));
      return () => new Map(ids.map((id) => { const t = truth.get(id);
        if (hardMode) return [id, rnd() < (hard.get(id) ? 0.35 : 0.02) ? !t : t];
        const b = quirk.get(id) ? !t : t; return [id, rnd() < flip ? !b : b]; })); };
    const S = mk(qs), G = mk(qg), Q = mk(qq);
    const r = aloneTest({ sonnet: [S(), S()], gemma: [G(), G()], qwen4: [Q(), Q()], itemIds: ids, B: 400, seed: s + 1 });
    if (r.claudeSpecific) claude++;
    if (r.judges.sonnet.lo > 0) sonnetExcess++;
  }
  console.log(`${name.padEnd(40)} Claude-specific ${(100 * claude / sims).toFixed(1)}%   Sonnet excess>0 ${(100 * sonnetExcess / sims).toFixed(1)}%`);
}
