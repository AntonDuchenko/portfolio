import type { Holiday, Season } from './calendar';
import { theme } from './theme';

/* What each season and holiday brings. Filled in by the theme branches (docs/themes.md);
   the scene and the sound read it here instead of looking at the date themselves.
   A holiday is laid over its season: both entries apply, the holiday's on top. Anything
   left out keeps today's look — summer is the base. */

export interface Ambience {
  /** a mono loop in public/audio/ (no extension): plays outside, under the forest bed */
  file: string;
  /** level next to the forest bed (that one is 0.55) */
  gain: number;
}
type RGB = [number, number, number];
export interface Look {
  /** broadleaf trees among the pines; each crown takes one of these (sRGB) in turn */
  broadleaf?: number[];
  /** the plain bush's leaves: linear colour × the texture's brightness */
  bush?: RGB;
  /** the flowering bush's leaves: a multiplier of the plain one's (linear) */
  bloomLeaves?: RGB;
  /** extra linear multipliers on kit materials by name, after the night tint — e.g. Grass
   *  (above 1 to lighten: the night tint has darkened them) */
  tint?: Record<string, RGB>;
  /** kit materials by name repainted: the texture's value (its brightest channel) × this
   *  linear colour, in place of the night tint (for a change of hue a multiplier cannot
   *  make, e.g. green ferns to brown bracken, purple flowers to orange chrysanthemums) */
  recolor?: Record<string, RGB>;
  /** fallen leaves on the ground, 0…1 (terrain shader) */
  litter?: number;
  /** things falling around the walk at the high tier (low: half): leaves or snow */
  falling?: number;
  fall?: 'leaves' | 'snow';
  /** the short grass covering the ground (scene/turf.ts), linear; none under snow */
  turf?: RGB;
  /** snow on the ground and on whatever faces up, 0…1 */
  snow?: number;
  /** how far the snow has melted, 0…1 (the end of winter): the ground open in patches with the
   *  grass up in them, the track wet mud but for its packed middle, little left on the boughs
   *  and roofs (scene/snow.ts) */
  thaw?: number;
  /** undergrowth left out (by model key: fern, mushroom, tallgrass, bush, flowers) */
  hide?: string[];
  /** no fireflies (winter) */
  noFireflies?: boolean;
  /** lanterns on posts along the walk (scene/waylights.ts): the warm points instead of the
   *  fireflies */
  wayLights?: boolean;
  /** holiday decorations (scene/xmas.ts): garland under the jetty, wreath, a tree in the
   *  yard at [x, z] (facade coordinates); `hall`: inside too (the mantel, the chimney
   *  breast, a small tree by the bar) */
  decor?: { garland?: boolean; wreath?: boolean; tree?: [number, number]; hall?: boolean };
  /** the brook frozen (scene/brook.ts): snow on the ice, an open run down the middle */
  brook?: 'ice';
  /** the window boxes hold fir sprigs instead of flowers (scene/evergreen.ts), with red
   *  berries among them */
  boxes?: { berries?: boolean };
  /** the harvest in the yard and on the bar (scene/harvest.ts): apples and carrots */
  harvest?: boolean;
  /** two came before the visitor: their footprints (scene/footprints.ts), a rose on the
   *  bridge, petals, snowdrops and a heart of fir (scene/sweethearts.ts), ribbons on the lantern
   *  posts, a second owl and a second hare, the two behind a window and at a table in the hall */
  sweethearts?: boolean;
  /** chimney smoke, × today's opacity */
  smoke?: number;
  /** the outside mist, linear (default: config FOG_OUT) */
  fog?: RGB;
  /** the night's light: the moon, the sky's and the overall fill (the prototype's linear hex,
   *  scene/lights.ts), the moon's disc and the glow low in the sky behind the tavern (linear) */
  light?: { moon: number; sky: number; ambient: number; disc: RGB; glow: RGB };
  /** leaf colours (sRGB) for the litter and the falling leaves */
  leaves?: number[];
}
export interface Sound {
  /** the synthesised wind, × today's level */
  wind?: number;
  /** the forest bed (night insects), × today's level */
  forest?: number;
  /** the themes' ambience loops, × their level (a holiday calms its season's) */
  ambience?: number;
  /** footsteps from public/audio/<steps>/step0–5.mp3 instead of the gravel ones */
  steps?: string;
  /** the tavern's music from public/audio/<music>.mp3 instead of the usual tune */
  music?: string;
}
export interface ThemeData {
  look?: Look;
  sound?: Sound;
  ambience?: Ambience;
}

// orange and gold first: at night, in the blue mist, the deep reds turned mauve and the
// crowns read as cherry blossom
const AUTUMN_LEAVES = [0xc8701e, 0xd9a22e, 0xa8401a, 0x7a4a22, 0xb8581c];

export const SEASON_DATA: Record<Season, ThemeData> = {
  winter: {
    look: {
      snow: 1,
      hide: ['fern', 'mushroom', 'flowers'],         // flowers: the bushes and the window boxes
      noFireflies: true,
      wayLights: true,
      brook: 'ice',
      falling: 260,
      fall: 'snow',
      bush: [.13, .15, .135],                       // the few leaves left: dull, under snow
      // dead grass, bleached: the summer green under the night tint stood out of the snow
      // as black spikes
      recolor: { Grass: [.25, .21, .155] },
      boxes: {},                                    // fir sprigs where the flowers were
      smoke: 1.7,                                   // every hearth is lit
      fog: [.042, .05, .072]                        // colder, a touch lighter: snow light
    },
    // the forest bed's insects have no place in winter; a storm far off in the pines and
    // snow underfoot instead. Wind: freesound 505999 by DBlover (CC0), 240–283 s (its
    // steadiest stretch, 4 LU), cut below 50 Hz, a 40 s seamless loop at −26.7 LUFS. Steps:
    // freesound 611277 by xkeril (CC0), six steps cut at their onsets, 0.38 s like the
    // gravel ones, levelled to their RMS (−28 dB)
    sound: { wind: 1.2, forest: .35, steps: 'snow' },
    ambience: { file: 'winter', gain: .45 }
  },
  spring: {},
  summer: {},
  autumn: {
    look: {
      broadleaf: AUTUMN_LEAVES,
      bush: [.15, .068, .026],                      // rust
      bloomLeaves: [.6, 1.1, 1.1],                  // not turned yet: olive
      // bracken ferns, straw grass, chrysanthemums for the summer's violet flowers
      recolor: { Leaves: [.2, .085, .028], Grass: [.17, .13, .06], Flowers: [.42, .16, .035] },
      litter: .8,
      turf: [.075, .058, .026],                     // straw
      falling: 140,
      leaves: AUTUMN_LEAVES,
      harvest: true
    },
    sound: { wind: 1.3 },
    // wind through dry leaves: freesound 457318 by Stek59 (CC0), cut below 250 Hz (wind on
    // the microphone), a 40 s seamless loop at −30 LUFS (the forest bed: −22.4)
    ambience: { file: 'autumn', gain: .6 }
  }
};
export const HOLIDAY_DATA: Record<Holiday, ThemeData> = {
  // laid over winter (18 December – 6 January is all winter). Bells: freesound 244517 by
  // Cheeseheadburger (CC0), a distant church peal, 40 s seamless loop
  xmas: {
    look: { decor: { garland: true, wreath: true, tree: [-6.3, 3.4], hall: true }, boxes: { berries: true } },
    ambience: { file: 'xmas', gain: .5 }
  },
  // laid over winter (7–14 February), at its end: the snow melting, the brook open, a warmer
  // night with the first light behind the tavern, and the storm gone. The music: Greensleeves on
  // a lute, made by scripts/audio/greensleeves.mjs (the tune is from the 16th century, nobody's)
  valentine: {
    look: {
      sweethearts: true,
      thaw: .5,
      brook: undefined,                             // open water again
      falling: 0,
      bush: [.12, .135, .07],                       // in bud
      recolor: { Grass: [.2, .2, .085] },           // last year's straw, the first green in it
      turf: [.076, .078, .028],
      fog: [.06, .055, .058],
      light: { moon: 0xccbcb0, sky: 0x494c66, ambient: 0x2b2c38, disc: [2, 1.8, 1.55], glow: [.35, .17, .075] }
    },
    sound: { music: 'greensleeves', wind: .8, forest: .5, ambience: .45 }
  },
  easter: {}, midsummer: {}, halloween: {}
};

/** the data in force for this visit: the season's, then the holiday's */
export const active: ThemeData[] = [SEASON_DATA[theme.season], ...(theme.holiday ? [HOLIDAY_DATA[theme.holiday]] : [])];
/** the look in force: the holiday's fields over the season's */
export const look: Look = Object.assign({}, ...active.map(d => d.look ?? {})) as Look;
export const sound: Sound = Object.assign({}, ...active.map(d => d.sound ?? {})) as Sound;
