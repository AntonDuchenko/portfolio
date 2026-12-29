# Scene spec

Timing, camera, audio and transitions are from `docs/prototype/tavern-scene.html` and are
approved. The world layout below is the **asset version**: the building was rebuilt from
the Medieval Village kit at real scale (1:1, 2 m grid), so it is smaller than the
prototype's. Units are metres and seconds. The camera travels along −Z; `d` = metres
inside the tavern past the facade, `D(d) = GATE_Z − d`.

## World layout

| What | Value | Prototype |
|---|---|---|
| Facade plane | `GATE_Z = −132` (outside face of the wall) | same |
| Wall modules | 2 m wide, 3.12 per storey, solid from z 0 (outside) to −0.2 (inside) | — |
| Door opening | 1.79 wide × 2.4 high between kit posts, two leaves, open **inward**, hinges mid-wall (−0.1) | 3.6 × 4.6 |
| Facade | 3 modules = 6 wide, 2 storeys + gable; stone ground floor, plaster above | 18.8 × 9 |
| Jetty | upper storey, gable and roof front 0.5 forward (`JETTY`) on a plank deck (y 3.0–3.12), joists (none at x ±1: lantern arms) and corner brackets | — |
| Side wing | right, x 3…7, z `GATE_Z` −1.2…−5.2, walls 2.6 (kit ×0.83, sunk 0.1); `Roof_RoundTiles_4x4` ×0.62 high, ridge 4.91 along x, its left end at x 2.95 inside the hall wall; main eave above it ≥ 5.6 | — |
| Tavern hall | 6 wide × 14 deep × 6.24 high (open to the roof), one `Roof_RoundTiles_6x14` | 16 × 20 × 5.6 |
| Hall floor top | y = 0.06 (flush with the sill); floor starts at the inside face | same |
| Threshold sill | dark wood, top at 0.06 | same |
| Tie beams | every 2 m (`d = 2 … 12`) at y 4.6, ends 0.2 m inside the side walls | ceiling beams every 2.5 |
| Timber frame | a post under every tie-beam end (`Corner_Exterior_Wood`, on the module seams, 9 cm clear of the window frames), a curved brace (`Roof_Support2`) up to the beam; none behind the chimney breast | — |
| Post | at `d = 10`, 1.1 × 1.1, floor to the tie beam | `d = 13`, 1.35 |
| Poster | on the post's front face, centre y = 1.81, height 1.95, aspect 1 : 1.9 | same |
| Bar | cabinets across the back at `d = 12.2`, bottle shelves on the back wall, kegs in holders at both ends | `d ≈ 17.4` |
| Hearth | left wall at `d = 6`, under the chimney; a timber mantel shelf 0.3 above the opening | `d = 7` |
| Chandeliers | `d = 4, 8`, chain end 1 cm into the tie beam; candle flames, no light of their own | lanterns `d = 5, 10, 15` |
| Tables | 4 long tables along the walls with benches, aisle `|x| < 0.83` clear; candle, two plates, mugs | 6 round |
| Wall lanterns | `Lantern_Wall` over the front tables: left `d = 1`, right `d = 3` (solid wall, not a window); arm 2 cm under the storey rail (y 2.9), lantern 0.8 m out | — |

Kit placement numbers (bounds, tris) are in `scripts/assets/manifest.json`.
The chosen models and their budgets are listed in `scripts/assets/build.mjs`.

Terrain: `heightAt(x, z)` is one global function (`src/scene/terrain.ts`); things stand on
`surfaceY`, the rendered triangles. Flat for |x| < 2.2 in front of the door (the path),
hills beyond (amplitude 1.1), a flat yard around the building (relief returns over 10 m),
a rise behind it (0.07 per metre from 25 m back) and −0.5 under the building only — it
used to sink across the whole width behind the facade, which left the tavern on an empty
plain with a straight horizon. 4 static segments of 80 m, to 108 m past the facade.

The path is painted by the terrain shader, not a mesh: dark dirt, two ruts, moss along the
middle, ragged edges, a meander `pathX(z)` (≤ 0.6 m, straight for the last 16 m) around the
camera line. Pebbles, grass and rocks follow `pathX`, and so does the turf (`turf.ts`): thin
curved blades from the track's ragged edge to 11 m, drawn within 34 m; none under snow. No
stepping stones on the track: the
kit's pale `RockPath_*` slabs read as a cartoon pavement on the dark ruts (removed on review);
the stones are dark. All of them — field rocks, pebbles, the two boulders just off the track,
half sunk (laid by their origin, not their lowest point) — are made in code (`rocks.ts`):
worn, smooth, mossy on top. The kits' stones (Nature, KayKit) are 34–244 flat triangles and
showed every facet; the new ones fill the same boxes, so the layout did not move. KayKit's
rounded bushes were tried and rejected: smooth toy blobs next to the textured kits.

Forest: the walk's trees are recycled ahead of the camera and never pass `GATE_Z + 4`; a
static grove (same instanced meshes) frames the tavern and stands behind it. Nature kit:
`Pine_5`, `Pine_2` (trunk only: its 14 low bare branches, cut to budget, turned into crooked
sticks at eye level — the build keeps the bark's largest piece, `trunkOnly`), `DeadTree_3`,
and rocks (`Pine_5` whole, 1.6k tris: cut to budget, the trunks by the path showed their
corners; the others ≤ 1200, 6 draw calls). The dead
trees branch only from ~2/3 of their height: within a few metres of the path the frame cut
them into thick bare poles that read as broken trees (review), so the walk keeps 30 of them
(was 80) 10–24 m off the camera line, where the whole silhouette shows in the mist. And
undergrowth: `Bush_Common` (its red leaves repainted night green), `Bush_Common_Flowers`
(30 %), `Fern_1`, `Grass_Wispy_Tall`, `Mushroom_Common` (night-tinted; the glowing caps and
their halo sprites read as odd blobs and were removed on review), 7 draw calls
(with the bushes' contact shadows).
The bushes once read as black paper cut-outs, for two reasons: the build simplified them
(900 → 247 tris) until the leaf cards fused into flat stretched sheets — now kept whole —
and the cards facing away from the moon went black — now lit as if every leaf faced up (the
normal 85 % towards world up), matte. The two bush materials share one `onBeforeCompile`
source: three keys programs by that source, so each sets `customProgramCacheKey` (they
silently shared one shader, recolour included).
Then they looked like they floated (review), for four reasons, each fixed:
- they stood on their lowest vertex, 0.23 below the origin (1 % of the leaves): now on
  their origin, sunk 6 % of their height;
- on a slope the downhill edge hung: now at the lowest ground of five footprint samples;
- lit from above, the base was as bright as the crown: now it darkens to 30 % towards the
  roots (model height 0 → 0.8);
- they were the ground's value (~55 of 255 on a frame) next to ferns and pines at 25–30:
  now 32–35;
- and nothing was under them: a soft contact shadow (radius 1.6 × scale; a small grid
  laid over the ground: a flat disc dived under it and showed a jagged edge) — at 1.05 the bush hid its own shadow. Pines stand at least their crown
reach + 1.2 m from the camera line, so branches never cross the path.

Who lives here (the world was alive by ear only). Everything follows from the time and the
camera's place, nothing draws from the layout's random stream:
- **the owl** (`owl.ts`), an eagle owl feathered card by card, sits on the bridge's left handrail, at the crown. Her head follows the
  visitor, she blinks, bows as she hoots, and at 6.6 m drops off the rail and flies up the
  path ahead of them, over the tavern's roof and out of sight behind it (the wings open halfway first, then to their full reach). The
  path is the only way where no tree can stand: crowns keep 1.2 m off its line, and she once flew through a fir;
- **a hare** (`hare.ts`) sits side-on at the track's right edge 25 m into the walk, turns its head to the visitor
  at 17 m, crouches at 9 m and lopes across the track into the bushes: a half-bound posed after footage of a brown hare (2.4 strides a second,
  1.12 m each, 1.4 → 2.7 m/s). The poses follow the distance run, not the time, so a foot on the ground stays where it stands; it picks
  a way clear of trunks and boulders; white in winter, but for the ear tips;
- **eyes** in the bushes within 7.5 m of the track, a pair every 6 m or more, blinking, seen
  from 26 m and shut at 8. In bushes only: over open ground they were two floating dots;
- **moths** round the two lanterns at the door, not in winter;
- **the hall's people** (`patrons.ts`): the keeper wipes his counter, an elder and a
  redhead sit at the back tables, a hunter with a mug at the front one, a wizard on a bar stool. They
  turn to the opened door; one waves, one raises the mug. The hall is in view for 3–4 s, so each does one thing;
- **light behind the closed door**: the hall is hidden until the door opens, and the gratings
  showed the night behind the house; a warm plane stands there and fades as the leaves move.

## Camera timeline

| Phase | Behaviour |
|---|---|
| `walk` | 2.3 m/s ending at `STOP_AT = GATE_Z + 6`. **Length is set by the narration**: walk time = 2 s lead-in + lines with 1.6 s gaps + 5 s tail (≈ 32 s, ≈ 74 m with the current lines); the start is `STOP_AT + 2.3 · time`. Head bob: vertical at 2× stride freq, lateral at 1×. |
| `hold` | 1.3 s. Bob fades out in 0.6 s, slight upward look (pitch 0.04). |
| `open` | Leaves rotate to 1.75 rad over 3.6 s (cubic ease). `fly` starts at 55 %. |
| `fly` | 4.2 s. Ends at `POSTER_Z + fitDist / endSc`. Camera y rises from eye (1.62) to poster centre. |
| `done` | Scene hidden, resume layer becomes normal page flow. |

Fly easing — short ramp then long deceleration:

```
RAMP = 0.2, DECEL = 3.2
s = x < RAMP ? x² / (2·RAMP) : x − RAMP/2
e = 1 − (1 − min(1, s / (1 − RAMP/2)))^DECEL
```

Half the distance in the first quarter of the time; the last centimetres (where the
resume fades in) take roughly the last quarter.

Skip button: during `walk` jumps to the end of `hold` (and silences the narrator); later jumps straight to `done`.

Narration (`src/ui/voice.ts`, text in `src/ui/voice-lines.json`): each line starts its
voice file and subtitle together; the subtitle stays 1.2 s after the line ends. Without
audio, line lengths are estimated at 2.6 words/s so the pacing still holds.

## Portal

The poster and the resume are DOM, not textures.

- A world-space rectangle (poster height `SHEET_H` at `POSTER_Z`) is projected every frame;
  the pane gets `translate + scale` so it matches the projection.
- While the camera is in front of the facade, the portal is clipped to the gap between the
  leaves. Gap edges come from the leaves' real free-edge positions:
  `x = ±(W/2)(1 − cos α)`, `z = GATE_Z − (W/2) sin α`, projected.
- `coverSc = max(1.9 · aspect, 1.06)` — screen-height fraction at which the portrait
  sheet covers the full viewport width. `endSc = coverSc × 1.42` — where the flight ends.
- The portrait is two images: `portrait-far.webp` (the hatching melted into tone) until the face
  is 300 device px wide, the engraving from 480, a true crossfade (`plus-lighter`) between.
  Scaled down, the lines beat with the pixels: stripes across the face for the whole flight.
- Resume opacity = `easeInOut((sc − coverSc) / (endSc − coverSc))`.
- Near plane 0.15 because the camera ends ~0.4 m from the sheet on wide screens.

## Lighting and atmosphere

- Outside: moon (directional `#8aa4e0`, 1.2), a dim fill (0.3) from the visitor's side,
  hemisphere, cold ambient. The moon lights from the side it hangs on in the sky —
  ahead-right, (8, 11, −7) — and casts shadows across the path. It lit from behind the
  visitor before: everything flat, no shadow to see.
- Cast shadows (`src/scene/shadowMaps.ts`) are baked: every map is drawn once behind the
  entry gate, because nothing that casts one goes anywhere (animals, falling leaves and the
  door's leaves cast none), and again if the browser lost the graphics context. The moon has one map for the whole walk
  (2048 × 4096, low tier 1024 × 2048). The two lanterns at the door and the hearth have a
  cube map each on the high tier; the wall lanterns do not (each shadowed lamp is paid for by
  every pixel of the hall). The forest's shaders leave the lamps' lookups out. Leaves take
  only 50–70 % of a shadow, as if light came through them, or the crowns went black.
  Fog `FogExp2`, moonlit mist: linear (0.036, 0.046, 0.066), density 0.032 — lighter than
  the trees, so the forest fades in layers and the far end of the path glows (it was
  `#0d1626` / 0.028: everything faded to black). Retuned on purpose against references.
- Sky (`src/scene/sky.ts`): a dome at the far plane — fog colour at the horizon to a dark
  zenith, hashed twinkling stars, a moon disc with a halo ahead-right of the walk (it hides
  behind branches). Replaces the flat clear colour and the additive moon sprite.
- Warm cues: lantern glass emissive (the atlas' pale glass), halos in front of the lit
  windows, fireflies, a dim attic window behind the
  gable lattice, barrels, a crate and a bench in the yard.
- Exterior (references: a dark stone tavern with gold lettering, a jettied half-timbered
  house with a lower annex, a cluttered western porch): the jettied upper storey, a
  gold-lettered board over the door between the lanterns (bottom 7 cm above the opening —
  never over the doorway, the poster mask stays exact), the hanging sign rehung from the
  jetty, window boxes with flowers, open shutters upstairs, ivy, and the side wing with
  an arched door, a small lit window, a lantern without a light of its own, a kitchen
  chimney with smoke and a hand cart.
- Kit chimneys have a base cut for a roof slope falling to their −x (1.21 over 0.95). Seat
  them across a slope, never on a ridge (the wedge hangs over the tiles), and never stretch
  them in height (the cut steepens and its high edge lifts off the roof). The wing's chimney
  is turned down its back slope and widened ×1.25 along the cut to that roof's pitch (0.96).
  The hall's chimney sits near its ridge (x −1, d 6); from the path no chimney behind the
  front gable can show — the ridge's near end hides it. The sign and the board share one canvas (one merged
  face mesh; the old multi-material sign box was 6 draw calls). Walk pines on the right and
  undergrowth keep clear of the wing and the yard in front of it.
- A variable `inside` (0 → 1) drives the transition as the doors open and the camera enters:
  fog → `#1a1209` at 0.005, moon and the cold night fill out, warm ambient up, tavern fires
  up, street lanterns and mist out. The moon went down only 85 % at first: it had no shadows
  then, so it lit the hall through the roof and the walls read as by day (its fill still has none).
- The hall is lit in pools (interior references: lanterns over the tables, warm walls): a
  low warm fill (`0.12 · cfg.hall`, was 0.5), the hearth, the post's lanterns, the poster's
  light and two wall lanterns. The chandeliers gave their lights to the wall lanterns —
  lit from the middle of the room the walls read evenly, and every light costs every pixel
  (forest included), so the count stays at 9.
- Torch is carried at camera-space `(−0.34, +0.34, −1.15)`. On `fly` it detaches and
  stays at the threshold. Its glow sprite is drawn low-left `(−0.62, −0.46, −1)`, orange
  and faint: at the light's own spot and size it hung in the sky as a second moon.
- Prototype light values are r128 legacy units. The code keeps them as written and converts
  at the light (`src/scene/lights.ts`): ×π for ambient/hemisphere/directional; point lights
  are physical (1/d²) and match the prototype's brightness at a reference distance `dRef`
  (lanterns 1.5 m, hearth 2, torch 2).
- Checked against prototype frames (mean luminance, 0–255): forest 43 vs 42, ground 58 vs
  55, path 108 vs 104, at the door 76 vs 81. The hall read ~87–101 vs ~70–80, so the hall
  level `cfg.hall` went 1.3 → 0.75: hall frame 93 → 78. The poster's own light keeps the
  old level (`NOTICE_GLOW` in `app.ts`), so the handover to the page is unchanged.
  With the pooled light and the timber frame (GPU, 1280×720, `?seed=1`): the frame through
  the door 90 → 85, mid-flight 87 → 64, at the poster 98 → 76; draw calls unchanged,
  +12k tris.

## Audio

All files in `public/audio`, MP3. Everything positional is mono.

| File | Role | Mix |
|---|---|---|
| `forest.mp3` (stereo, 35 s loop) | Night bed | gain 0.55·(1−inside), lowpass 3.5 kHz — source is a tropical recording, the cut removes insects |
| — | Wind | Synthesised pink noise, bandpass 380 Hz Q 0.55, LFO 0.06 Hz ±230 Hz, gain 0.06·gust·(1−inside) |
| `music.mp3` (stereo, 5.3 s loop) | Tavern music | audible from 48 m, lowpass 380 Hz → 14 kHz (exponential) as doors open |
| `fire.mp3` (mono, 6 s loop) | Torch | positional, ref 1.1, rolloff 1.7, vol 0.8 — denoised, do not re-layer raw copies |
| `fire.mp3` | Hearth | positional, playback 0.72, ref 3.2, rolloff 1.1, vol 1.4·inside |
| `step0–5.mp3` | Footsteps | one per `floor(stride / π)`, never the same twice in a row, rate 0.92–1.08, gain 0.5–0.75, pan ±0.2 alternating |
| `owl0–2.mp3` | Distant owls | 3 per walk, first at 9 s then every 13–22 s, gain 0.32, pan ±0.7, lowpass 2.2 kHz; the first is the owl on the bridge: gain 0.42, pan −0.12, lowpass 3.6 kHz |
| `sign0–2.mp3` | Tavern sign creak | positional at the sign, every 3.5–8 s while outside |
| `door.mp3` | Latch + creak | positional at the door, on `open` start |
| `whoosh.mp3` | Fly accent | on `fly` start, delayed 0.55 s (its peak at 0.48 s meets max camera speed ~1 s in) |
| `paper.mp3` | Entering the poster | once, when the sheet covers the viewport |
| `voice/line<i>.mp3` (mono, 24 kHz) | Narration | dry, centred, gain 1.1; one line at a time. Placeholder synthesised with Kokoro (`scripts/voice`) |

Entry requires a click (browser autoplay policy). The gate also hides decoding time.

## Known placeholders

- Ground and path are procedural (terrain shader), no kit ground tiles.
- Custom boxes wearing kit materials (`src/scene/kitbox.ts`; the wooden ones have rounded
  edges): door lintel filler, sill,
  notice post, hearth and its mantel, bar top. The kits have no fireplace or notice board.
- Poster copy. (The resume content behind it is real, from the CV.)
- The tavern sign and the board over the door are canvas textures («TAVERN», «ALE · STEW · BEDS»).
- Narration is a synthesised placeholder (Kokoro `bm_george`); copy and voice are placeholders.
- Owls: first at 9 s, then every 13–22 s — with the ~32 s walk only two of the three play.
