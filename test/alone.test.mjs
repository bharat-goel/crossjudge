import { test } from "node:test";
import assert from "node:assert/strict";
import { noiseRate, aloneTest } from "../src/analysis/alone.mjs";

const ids = Array.from({ length: 100 }, (_, i) => `i${i}`);
const map = (f) => new Map(ids.map((id, i) => [id, f(i)]));
const truth = (i) => i % 2 === 0;

test("noiseRate inverts 2e(1-e): d 0 -> 0, d 0.18 -> 0.1", () => {
  assert.equal(noiseRate(map(truth), map(truth)), 0);
  const p2 = map((i) => (i < 18 ? !truth(i) : truth(i)));
  assert.ok(Math.abs(noiseRate(map(truth), p2) - 0.1) < 1e-9);
});

test("noiseRate refuses a judge that disagrees with itself more than half the time", () => {
  assert.throws(() => noiseRate(map(truth), map((i) => (i < 60 ? !truth(i) : truth(i)))), /0\.6/);
});

test("all judges agree and never waver: nothing alone, nothing expected", () => {
  const same = [map(truth), map(truth)];
  const r = aloneTest({ sonnet: same, gemma: same, qwen4: same, itemIds: ids, B: 200, seed: 1 });
  assert.deepEqual({ observed: r.observed, expected: r.expected, lo: r.lo, hi: r.hi, excess: r.excess },
    { observed: 0, expected: 0, lo: 0, hi: 0, excess: false });
});

test("Sonnet consistently differing on 20 of 100, with no judge wavering, is an excess", () => {
  const s = map((i) => (i < 20 ? !truth(i) : truth(i)));
  const r = aloneTest({ sonnet: [s, s], gemma: [map(truth), map(truth)], qwen4: [map(truth), map(truth)], itemIds: ids, B: 200, seed: 1 });
  assert.equal(r.observed, 20);
  assert.equal(r.expected, 0);
  assert.equal(r.excess, true);
  assert.equal(r.direction.sonnetPass + r.direction.sonnetFail, 20);
});

test("the same seed gives the same interval", () => {
  const wobble = (k) => map((i) => (i % k === 0 ? !truth(i) : truth(i)));
  const args = { sonnet: [map(truth), wobble(7)], gemma: [map(truth), wobble(9)], qwen4: [map(truth), wobble(11)], itemIds: ids, B: 300, seed: 42 };
  const a = aloneTest(args), b = aloneTest(args);
  assert.deepEqual([a.lo, a.hi], [b.lo, b.hi]);
  assert.ok(a.expected > 0);
});
