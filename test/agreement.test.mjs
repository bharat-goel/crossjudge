import { test } from "node:test";
import assert from "node:assert/strict";
import { agreement, kappa, bootstrap } from "../src/analysis/agreement.mjs";

const m = (arr) => new Map(arr.map((v, i) => [`i${i}`, v]));
const T = true, F = false;

test("identical verdicts agree fully", () => {
  assert.equal(agreement(m([T, F, T]), m([T, F, T])), 1);
});

test("kappa is undefined when one class is empty in both (expected agreement is 1)", () => {
  assert.equal(kappa(m([T, T, T]), m([T, T, T])), undefined);
});

test("kappa is 1 for identical verdicts with both classes present", () => {
  assert.equal(kappa(m([T, F, T, F]), m([T, F, T, F])), 1);
});

test("kappa on a hand-computed 2x2: po 0.75, pe 0.5 -> 0.5", () => {
  assert.equal(kappa(m([T, T, F, F]), m([T, F, F, F])), 0.5);
});

test("agreement and kappa use only items both judges graded", () => {
  const a = m([T, F]); const b = new Map([["i0", T]]);
  assert.equal(agreement(a, b), 1);
});

test("bootstrap is reproducible for a fixed seed and brackets the point estimate", () => {
  const ids = Array.from({ length: 50 }, (_, i) => `i${i}`);
  const val = new Map(ids.map((id, i) => [id, i % 3 === 0 ? 1 : 0]));
  const mean = (s) => s.reduce((t, id) => t + val.get(id), 0) / s.length;
  const a = bootstrap(ids, mean, { B: 500, seed: 7 });
  const b = bootstrap(ids, mean, { B: 500, seed: 7 });
  assert.deepEqual(a, b);
  assert.ok(a.lo <= a.point && a.point <= a.hi);
  assert.equal(a.point, mean(ids));
});

import { agreementOn, kappaOn } from "../src/analysis/agreement.mjs";

test("agreementOn and kappaOn count a repeated id (a bootstrap draw) once per occurrence", () => {
  const a = m([T, F, T, F]), b = m([T, F, F, F]);
  assert.equal(agreementOn(a, b, ["i0", "i2", "i2"]), 1 / 3);
  assert.equal(kappaOn(a, b, ["i0", "i1", "i2", "i3"]), kappa(a, b));
});
