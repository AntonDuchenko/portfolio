import { expect, test } from '@playwright/test';
import { cuckoo } from '../src/audio/cuckoo';

/* 1 April's call (src/audio/cuckoo.ts), no browser: it is told from an owl by its two notes, a third apart. */

const RATE = 48_000;

/** Hz between two moments, by the zero crossings */
function pitch(wave: Float32Array, from: number, to: number): number {
  let ups = 0;
  for (let i = Math.round(from * RATE); i < to * RATE; i++) if (wave[i] < 0 && wave[i + 1] >= 0) ups++;
  return ups / (to - from);
}

test('two notes, falling by a third, twice, without clipping', () => {
  const wave = cuckoo(RATE);
  for (const call of [0, 1.15]) {
    const high = pitch(wave, call + .03, call + .13), low = pitch(wave, call + .36, call + .56);
    expect(high).toBeGreaterThan(650); expect(high).toBeLessThan(740);
    expect(low).toBeGreaterThan(520); expect(low).toBeLessThan(590);
  }
  const peak = wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  expect(peak).toBeGreaterThan(.2); expect(peak).toBeLessThan(.7);
  expect(Math.abs(wave[wave.length - 1])).toBeLessThan(.001);   // the echo has died away
});
