import { test } from "node:test";
import assert from "node:assert/strict";
import { noiseRate, aloneTest } from "../src/analysis/alone.mjs";

const ids = Array.from({ length: 200 }, (_, i) => `i${i}`);
const map = (f) => new Map(ids.map((id, i) => [id, f(i)]));
const truth = (i) => i % 2 === 0;
// A judge that is stably wrong on items [from, from+n): the same on both passes, so it never shows as noise.
const quirk = (from, n) => { const m = map((i) => (i >= from && i < from + n ? !truth(i) : truth(i))); return [m, m]; };
const run = (sonnet, gemma, qwen4, extra = {}) => aloneTest({ sonnet, gemma, qwen4, itemIds: ids, B: 400, seed: 1, ...extra });

test("noiseRate inverts 2e(1-e): d 0 -> 0, d 0.18 -> 0.1", () => {
  const short = new Map([...map(truth)].slice(0, 100));
  assert.equal(noiseRate(map(truth), map(truth)), 0);
  const p2 = new Map([...short].map(([id, v], i) => [id, i < 18 ? !v : v]));
  assert.ok(Math.abs(noiseRate(short, p2) - 0.1) < 1e-9);
});

test("all judges agree and never waver: nothing alone, nothing expected, no Claude-specific finding", () => {
  const r = run(quirk(0, 0), quirk(0, 0), quirk(0, 0));
  for (const j of ["sonnet", "gemma", "qwen4"]) assert.deepEqual(
    [r.judges[j].observed, r.judges[j].expected, r.judges[j].excess, r.judges[j].lo, r.judges[j].hi], [0, 0, 0, 0, 0]);
  assert.deepEqual([r.vs.gemma.lo, r.vs.gemma.hi, r.vs.qwen4.lo, r.vs.qwen4.hi], [0, 0, 0, 0]);
  assert.equal(r.claudeSpecific, false);
});

test("C3: every judge stably wrong on its own 15 items is excess for each, but not Claude-specific", () => {
  const r = run(quirk(0, 15), quirk(60, 15), quirk(120, 15));
  for (const j of ["sonnet", "gemma", "qwen4"]) {
    assert.equal(r.judges[j].observed, 15);
    assert.ok(r.judges[j].lo > 0, `${j} excess interval should exclude 0`);
  }
  assert.ok(r.vs.gemma.lo <= 0 && r.vs.qwen4.lo <= 0);
  assert.equal(r.claudeSpecific, false);
});

test("C3: Sonnet stably alone on 30 items while the others are alone on 2 each is Claude-specific", () => {
  const r = run(quirk(0, 30), quirk(60, 2), quirk(120, 2));
  assert.equal(r.judges.sonnet.observed, 30);
  assert.ok(r.vs.gemma.lo > 0 && r.vs.qwen4.lo > 0);
  assert.equal(r.claudeSpecific, true);
  assert.equal(r.judges.sonnet.direction.pass + r.judges.sonnet.direction.fail, 30);
});

test("C3: Sonnet clearly above gemma but not above Qwen4 is not Claude-specific (both comparisons must hold)", () => {
  const r = run(quirk(0, 30), quirk(60, 2), quirk(120, 30));
  assert.ok(r.vs.gemma.lo > 0);
  assert.ok(r.vs.qwen4.lo <= 0);
  assert.equal(r.claudeSpecific, false);
});

test("I1: the excess interval reflects the observed count's own sampling variability", () => {
  const r = run(quirk(0, 15), quirk(0, 0), quirk(0, 0));
  assert.equal(r.judges.sonnet.expected, 0);
  assert.ok(r.judges.sonnet.lo < 15 && r.judges.sonnet.hi > 15, `got [${r.judges.sonnet.lo}, ${r.judges.sonnet.hi}]`);
});

test("a judge that disagrees with itself more than half the time does not abort the stage", () => {
  const coin = [map(truth), map((i) => (i < 130 ? !truth(i) : truth(i)))];
  assert.doesNotThrow(() => run(coin, quirk(0, 0), quirk(0, 0)));
  assert.equal(run(coin, quirk(0, 0), quirk(0, 0)).rates.sonnet, 0.5);
});

test("the same seed gives the same intervals", () => {
  const wobble = (k) => [map(truth), map((i) => (i % k === 0 ? !truth(i) : truth(i)))];
  const a = run(wobble(7), wobble(9), wobble(11), { seed: 42 }), b = run(wobble(7), wobble(9), wobble(11), { seed: 42 });
  assert.deepEqual([a.vs.gemma.lo, a.vs.qwen4.hi, a.judges.sonnet.lo], [b.vs.gemma.lo, b.vs.qwen4.hi, b.judges.sonnet.lo]);
  assert.ok(a.judges.sonnet.expected > 0);
});
