/* The tavern's music for St Valentine's: Greensleeves (16th century, public domain) on a lute,
   played by code — plucked strings (a delay line each, after Karplus and Strong), a wooden body, a small room. No recording is
   used, so there is nothing to license.

     node scripts/audio/greensleeves.mjs        → public/audio/greensleeves.mp3 (needs ffmpeg)

   A seamless loop: the piece is rendered round a circle, so the last notes ring into the first bar.
   Levelled to the usual tune (music.mp3, −15.2 LUFS). */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RATE = 44100, EIGHTH = .315, BARS = 16, LUFS = -15.2;   // s per eighth: a slow lilt in 6/8
const LENGTH = Math.round(BARS * 6 * EIGHTH * RATE);
const OUT = new URL('../../public/audio/greensleeves.mp3', import.meta.url);

/* ── the tune: [note, eighths]; the last A is the next round's upbeat ── */
const A = 'C5 2 D5 1 E5 1.5 F#5 .5 E5 1 | D5 2 B4 1 G4 1.5 A4 .5 B4 1';
const B = '| C5 2 A4 1 A4 1.5 G#4 .5 A4 1 | B4 2 G#4 1 E4 2';
const CLOSE = '| C5 1.5 B4 .5 A4 1 G#4 1.5 F#4 .5 G#4 1';
const HIGH = '| G5 3 G5 1.5 F#5 .5 E5 1 | D5 2 B4 1 G4 1.5 A4 .5 B4 1';
const TUNE = [A, B, 'A4 1 |', A, CLOSE, '| A4 3 A4 3', HIGH, B, 'E4 1', HIGH, CLOSE, '| A4 5 A4 1'].join(' ');
/* ── the lute's own hand, a half bar each: bass, then two notes of the chord ── */
const CHORDS = { Am: ['A2', 'E3', 'C4'], G: ['G2', 'D3', 'B3'], E: ['E2', 'B2', 'G#3'], C: ['C3', 'G3', 'E4'], F: ['F2', 'C3', 'A3'] };
const HARMONY = 'Am Am G G Am F E E Am Am G G Am E Am Am C C G G Am F E E C C G G Am E Am Am'.split(' ');

const SEMITONE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const LOWER = 5;                                     // semitones: written in A minor, played in E minor — through the shut door only the lows come
const hz = note => 440 * 2 ** ((SEMITONE[note.slice(0, -1)] + 12 * (+note.slice(-1) - 4) - 9 - LOWER) / 12);
let seed = 20270214;
const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };

const left = new Float64Array(LENGTH), right = new Float64Array(LENGTH);

/** one string, drawn aside by a finger and let go: its shape goes round a delay line, duller each
 *  time; `pan` −1…1. (Set off by a burst of noise, as is usual, every note had another timbre.) */
function pluck(at, freq, seconds, gain, pan) {
  const period = RATE / freq - .5, n = Math.floor(period), frac = period - n;   // the averaging filter delays half a sample
  const allpass = (1 - frac) / (1 + frac), line = new Float64Array(n);
  const where = .17 * n;                              // plucked near the rose: a corner there, brighter than mid-string
  for (let i = 0; i < n; i++) line[i] = (i < where ? i / where : (n - i) / (n - where)) - .5 + (random() - .5) * .12;   // the finger's skin
  const loss = Math.exp(-6.9 / (freq * seconds)), total = Math.round(seconds * RATE), start = Math.round(at * RATE);
  let i = 0, before = 0, apIn = 0, apOut = 0;
  for (let t = 0; t < total; t++) {
    const now = line[i], low = loss * (now * .5 + before * .5); before = now;
    apOut = allpass * (low - apOut) + apIn; apIn = low;
    line[i] = apOut; i = (i + 1) % n;
    const fade = Math.min(1, t / 130) * Math.min(1, (total - t) / 2000), v = now * gain * fade, k = ((start + t) % LENGTH + LENGTH) % LENGTH;
    left[k] += v * (1 - pan * .5); right[k] += v * (1 + pan * .5);
  }
}
/** a course: two strings a hair apart, the second a moment later */
function course(at, note, seconds, gain, pan) {
  const f = hz(note), late = at + (random() - .5) * .014;
  pluck(late, f * 1.0006, seconds, gain, pan - .12); pluck(late + .006, f * .9992, seconds, gain * .7, pan + .12);
}

const tokens = TUNE.replaceAll('|', ' ').trim().split(/\s+/);
let beat = 0;
for (let i = 0; i < tokens.length; i += 2) {
  const eighths = +tokens[i + 1], strong = beat % 6 === 0 ? 1 : beat % 3 === 0 ? .88 : .74;
  course(beat * EIGHTH, tokens[i], Math.max(1.6, eighths * EIGHTH * 2.4), .5 * strong, .1);
  beat += eighths;
}
if (beat !== BARS * 6) throw new Error(`the tune is ${beat} eighths long, not ${BARS * 6}`);
if (HARMONY.length !== BARS * 2) throw new Error(`${HARMONY.length} half bars of harmony, not ${BARS * 2}`);
HARMONY.forEach((name, half) => CHORDS[name].forEach((note, j) =>
  course((half * 3 + j) * EIGHTH, note, j ? 1.8 : 2.8, (j ? .24 : .46) * (half % 2 ? .85 : 1), -.2)));

/* ── the body's wood and the room, both round the circle too ── */
/** a resonance (RBJ peaking filter), run twice so that it starts as it ends */
function resonance(x, freq, q, db) {
  const a = 10 ** (db / 40), w = 2 * Math.PI * freq / RATE, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al / a;
  const b0 = (1 + al * a) / a0, b1 = -2 * c / a0, b2 = (1 - al * a) / a0, a2 = (1 - al / a) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const y = new Float64Array(x.length);
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** gut strings and a soft room: the highs roll off from `cut` Hz, 6 dB an octave */
function mellow(x, cut) {
  const k = 1 - Math.exp(-2 * Math.PI * cut / RATE), y = new Float64Array(x.length);
  let v = 0;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < x.length; i++) y[i] = v += k * (x[i] - v);
  return y;
}
/** a timbered room, 0.9 s: combs with soft highs, then two allpasses */
function room(x, spread) {
  const wet = new Float64Array(x.length);
  for (const ms of [29.7, 37.1, 41.1, 43.7]) {
    const d = Math.round(ms * RATE / 1000) + spread, line = new Float64Array(d), g = 10 ** (-3 * ms / 900);
    let low = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < x.length; i++) {
      const j = i % d, v = line[j];
      low = v * .6 + low * .4; line[j] = x[i] + low * g;
      if (pass) wet[i] += v / 4;
    }
  }
  let out = wet;
  for (const ms of [5, 1.7]) {
    const d = Math.round(ms * RATE / 1000), line = new Float64Array(d), y = new Float64Array(out.length);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < out.length; i++) { const j = i % d, v = line[j], s = out[i] + v * .7; line[j] = s; y[i] = v - s * .7; }
    out = y;
  }
  return out;
}
const body = x => mellow([[105, 1.4, 5], [215, 1.8, 5], [430, 2, 2.5]].reduce((y, [f, q, db]) => resonance(y, f, q, db), x), 3800);
const channels = [[left, 0], [right, 23]].map(([x, spread]) => { const b = body(x), w = room(b, spread); return b.map((v, i) => v + w[i] * .3); });

/* ── out: levelled, two passes of ffmpeg; it hears three rounds and keeps the middle one, so that the
      limiter is as busy at the loop's start as at its end ── */
const peak = channels.reduce((m, c) => c.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0);
const pcm = new Float32Array(LENGTH * 2);
for (let i = 0; i < LENGTH; i++) { pcm[i * 2] = channels[0][i] / peak * .5; pcm[i * 2 + 1] = channels[1][i] / peak * .5; }
const raw = ['-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', 'pipe:0'];
function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...raw, ...args], { input: Buffer.concat(Array(3).fill(Buffer.from(pcm.buffer))), maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.error?.message ?? r.stderr}`);
  return String(r.stderr);
}
const loud = +ffmpeg(['-af', 'ebur128', '-f', 'null', '-']).match(/Integrated loudness:\s+I:\s+(-?[\d.]+)/)[1];
// plucked notes peak higher than the usual tune's: the limiter takes the tips off
ffmpeg(['-af', `volume=${(LUFS - loud).toFixed(2)}dB,alimiter=limit=0.84:level=false:attack=2:release=60:latency=1,atrim=start_sample=${LENGTH}:end_sample=${2 * LENGTH},asetpts=PTS-STARTPTS`, '-c:a', 'libmp3lame', '-b:a', '96k', fileURLToPath(OUT)]);
console.info(`greensleeves.mp3: ${(LENGTH / RATE).toFixed(2)} s, ${loud} LUFS, levelled to ${LUFS} before the limiter`);
