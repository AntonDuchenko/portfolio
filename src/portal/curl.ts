/* How the hare's sheet comes off the post (falseSheet.ts): its lower right corner was never tacked, and the
   draught from the door plays with it, gust after gust, each with a stronger grip, until the sheet tears off.
   Paper bends one way at a time and does not stretch: past the line where it still lies on the post every
   strip of it keeps its length and only its angle to the post changes. Pure: seconds in, geometry out. */

/** towards the loose corner, across the line the paper bends along */
export const BENDS = { x: .64, y: -.768 } as const;
/** s since the door began to open; m from the corner to the bend; rad the corner turns up.
 *  Up to .62 m the lower left tack is not in the loose part. */
const GUSTS = [
  { at: 1, loose: .42, lift: 1.2 }, { at: 1.75, loose: .5, lift: 1.7 },
  { at: 2.4, loose: .57, lift: 2.1 }, { at: 3.05, loose: .62, lift: 2.5 }
] as const;
export const GUSTS_AT: readonly number[] = GUSTS.map(g => g.at);
export const TEARS = 3.5, GONE = TEARS + 1;
/** what begins between two moments: a gust (its number, from 0), the tear (the number after the last gust's); −1: nothing */
export const stirs = (before: number, t: number): number => [...GUSTS_AT, TEARS].findIndex(at => before < at && t >= at);
const RISE = .2, HOLD = .34, FALL = .3;              // s: a gust takes hold, holds, lets go
const WHOLE = 2.42;                                  // m: past the sheet's far corner (2.17 along BENDS), all of it is loose
const FLUTTER = 41, RIPPLE = 9;                      // rad/s, rad/m: the wave that runs to the edge

export interface Hang { loose: number; lift: number; wave: number; radius: number }

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };

/** `t` s after the door began to open; null: gone */
export function hangAt(t: number): Hang | null {
  if (t >= GONE) return null;
  const torn = smooth((t - TEARS) / .42), last = GUSTS.length - 1;
  let n = 0;
  while (n < last && t >= GUSTS[n + 1].at) n++;
  const { at, loose, lift } = GUSTS[n], since = t - at;
  const grip = smooth(since / RISE) * (n === last ? 1 : 1 - smooth((since - HOLD) / FALL));
  return {
    loose: loose + (WHOLE - loose) * torn,
    lift: lift * grip * (1 - .45 * torn) + .1 * (1 - grip),       // between gusts it does not lie quite flat
    wave: (.1 + .16 * grip) * (1 + .9 * torn),
    radius: .16 + .5 * torn
  };
}

/** The sheet from the bend to the loose corner, in `steps` strips: how far each point gets along BENDS, how
 *  far off the post, and the paper's angle there. */
export function strips({ loose, lift, wave, radius }: Hang, t: number, steps: number): { along: number; off: number; turn: number }[] {
  const ds = loose / steps, points = [{ along: 0, off: 0, turn: 0 }];
  let along = 0, off = 0;
  for (let i = 1; i <= steps; i++) {
    const s = (i - .5) * ds;
    const turn = lift * (1 - Math.exp(-s / radius)) + wave * (s / loose) * Math.sin(FLUTTER * t - RIPPLE * s);
    along += Math.cos(turn) * ds; off = Math.max(0, off + Math.sin(turn) * ds);       // the post is behind it
    points.push({ along, off, turn });
  }
  return points;
}
