/* 1 April: whoever hoots on the walk says "cuckoo". In Scotland the day is "hunt the gowk": gowk is a cuckoo
   and a fool, and a fool is sent on with a letter from one to the next, as the call goes on through the forest.
   A cuckoo's voice is so plain, two soft notes a third apart with hardly an overtone, that it is made here
   instead of recorded: nothing to load, nothing to license. */

/** Hz and s: a real one sings about 678 and 565 Hz, in April mostly a minor third; here a major one, on F and
 *  D flat, the key of the day's tune (sumer.mp3) */
const CALLS = { high: 698.5, low: 554.4, notes: [{ at: 0, long: .16 }, { at: .3, long: .32 }], every: 1.15, times: 2 } as const;
const ECHO = { after: .21, kept: .24, times: 5 };   // the forest's answer: s, the share left each time
const LEVEL = .37;                                  // as loud as the owls' recordings (−18.5 LUFS)

/** "cuckoo, cuckoo", mono */
export function cuckoo(rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.ceil(rate * (CALLS.every * CALLS.times + ECHO.after * ECHO.times)));
  for (let call = 0; call < CALLS.times; call++) CALLS.notes.forEach(({ at, long }, second) => {
    const from = Math.round((call * CALLS.every + at) * rate), n = Math.round(long * rate);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const k = i / n, swell = Math.sin(Math.PI * Math.min(1, k / .3) / 2) * Math.cos(Math.PI * Math.max(0, (k - .45) / .55) / 2);
      // each note sinks a little as its breath runs out
      phase += 2 * Math.PI * (second ? CALLS.low : CALLS.high) * (1.015 - .03 * k) / rate;
      out[from + i] += LEVEL * swell * swell * (Math.sin(phase) + .08 * Math.sin(2 * phase) + .03 * Math.sin(3 * phase)) * (second ? 1 : .85);
    }
  });
  const gap = Math.round(ECHO.after * rate);
  for (let i = gap; i < out.length; i++) out[i] += out[i - gap] * ECHO.kept;
  return out;
}
