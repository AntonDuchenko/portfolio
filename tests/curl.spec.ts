import { expect, test } from '@playwright/test';
import { GONE, GUSTS_AT, hangAt, stirs, strips, TEARS } from '../src/portal/curl';

/* How 1 April's sheet comes off the post (src/portal/curl.ts), no browser. */

const STEPS = 40, EVERY = .02;                        // s
const moments = Array.from({ length: Math.ceil(GONE / EVERY) }, (_, i) => i * EVERY);

test('paper does not stretch, and never goes through the post behind it', () => {
  let longest = 0, deepest = 0;                       // a strip against its own length; m behind the post
  for (const t of moments) {
    const hang = hangAt(t);
    if (!hang) throw new Error(`gone at ${t}`);
    const points = strips(hang, t, STEPS), strip = hang.loose / STEPS;
    for (const [i, p] of points.entries()) {
      deepest = Math.min(deepest, p.off);
      const before = points[i - 1];
      if (before) longest = Math.max(longest, Math.hypot(p.along - before.along, p.off - before.off) / strip);
    }
  }
  expect(deepest).toBe(0);
  expect(longest).toBeCloseTo(1, 6);
});

test('the corner lifts four times, higher each time, then the sheet is off', () => {
  expect(GUSTS_AT).toHaveLength(4);
  const highest = (from: number, to: number) => Math.max(...moments.filter(t => t >= from && t < to).map(t => {
    const hang = hangAt(t); return hang ? Math.max(...strips(hang, t, STEPS).map(p => p.off)) : 0;
  }));
  const lifts = GUSTS_AT.map((at, i) => highest(at, GUSTS_AT[i + 1] ?? TEARS));
  expect(lifts).toEqual([...lifts].sort((a, b) => a - b));
  expect(lifts[0]).toBeGreaterThan(highest(0, GUSTS_AT[0]) * 2);   // before the first it all but lies there
  expect(hangAt(GONE)).toBeNull();
});

test('each gust and the tear are heard once, in their order, however few frames there are', () => {
  for (const every of [1 / 60, .05, .4]) {
    const times = Array.from({ length: Math.ceil(GONE / every) + 1 }, (_, i) => i * every);
    expect(times.map((t, i) => stirs(times[i - 1] ?? GONE, t)).filter(i => i >= 0)).toEqual([0, 1, 2, 3, 4]);
  }
});
