# Tavern Portfolio

Cinematic 3D entry into a developer portfolio. Night forest path → tavern door opens →
camera flies to a WANTED poster on a wooden post → poster becomes the resume page.

## Current state

`docs/prototype/tavern-scene.html` is the **behavioural spec**, not the codebase.
Single file, three.js r128 UMD, all geometry is primitives, audio inlined as base64.
It works and the direction is approved — timing, camera, audio mix and transitions are final.
Geometry is placeholder and gets replaced by real assets.

Detailed numbers and reasoning: `docs/scene-spec.md`. Read it before touching the scene.

The port lives in `src/` (Vite + TypeScript, three 0.186, ES modules): `npm install`,
`npm run dev`, `npm run build` (typecheck + bundle), `npm run lint`, `npm run typecheck`
(app + tests), `npm test` (after a build), `npm run assets` (rebuild models).

Repository:

- `src/` — the app (below). `public/` — only files the page loads (models, audio, CV, icons).
- `assets-src/` — raw sources, committed but never shipped: `kits/` (Quaternius glTF
  exports incl. `Character/`), `refined/` (kit models with rounded edges, made by `scripts/assets/bevel.py`), `flora/` and `animals/` (made by Blender scripts), `audio/` (original freesound recordings).
  See its README.
- `scripts/` — build tools (`assets/`, `audio/` (the lute's tunes for the holidays, played by code), `voice/`, `portrait/`). `docs/` — spec, prototype, voice script.

`src/` layout:

- `scene/` — `stage` (renderer, scene, fog), `lights` (global lights, flickering fires,
  legacy → physical conversion), `assets` (kit loading, cloning, instancing),
  `kitbox` (boxes wearing kit materials), `sky` (dome: gradient, stars, moon), `terrain`
  (ground + the path painted in its shader, `pathX` meander, the windows' and the open door's light painted on it), `forest` (walk trees + the
  static grove around the tavern; broadleaf trees where a theme colours them; one model per plant at every distance: a swap was seen), `ground` (path
  dressing), `foliage` (leaf-card materials lit from above; `leafy`: light through the leaves), `leaves` (a theme's falling leaves, petals or snow), `snow` (snow on up-facing surfaces, in patches where a theme's `thaw` melts it; `outdoors` for the materials the facade shares with the hall), `evergreen` (fir sprigs, bows, parcels: two materials), `xmas` (garland, wreath, yard tree; the hall's dressing, hidden until the door opens), `flowers` (in families by the track: spring's daffodils, the snowdrops' places), `easter` (the hare's nest, the eggs along the walk, the hung tree, the basket, the table), `notice` (1 April: the hare's WANTED for the hunter, by the track), `sweethearts` (St Valentine's: the rose, petals, the heart on the gable, snowdrops) and `footprints` (the couple's steps, painted by the terrain shader), `harvest` (autumn's crates, set on their supports by rays), `waylights` (winter's and spring's lantern posts along the walk, in the facade's batch), `grade` (the building kits' night colours, fading out inside), `windows` (the curtained window shader), `shadows` (every contact shadow, one mesh of patches laid over the ground), `shadowMaps` (the moon's and the lamps' cast shadows, baked once behind the gate: nothing that casts one may move; `castsNone` for what lies on the ground), `rocks` (the stones' material), `turf` (short grass along the track, near patches only), `wind` (plants sway on the audible gusts, each bough by itself; wood shares its leaves' `Sway`), `hearth` (the fire, hidden until the door opens), `frost` (winter's icicles and snow banks), `brookShape` (the brook's course: pure functions the terrain, the dressing and the water share) and `brook` (its water, humpback footbridge — the walk climbs it — and banks; ice with open windows and steam in winter, leaves in autumn), `undergrowth` (bushes,
  ferns, tall grass, mushrooms; bushes and ferns leaf by leaf, on low as cards, `standing` in `forest`), `fireflies`, `tavern` (facade with the jettied upper
  storey, the side wing on the right — `JETTY`/`WING` in `config.ts` — yard), `hall` (the
  room behind the door: timber bays, lanterns over the front tables, hearth, bar; `revealHall`), `patrons`
  (the keeper and four guests who notice the visitor; at Easter two tap eggs; on 1 April one sits on the ceiling (`hall`'s `ceiling`, a group turned over) and the hare keeps the bar; |x| > .52: the poster is DOM, always on top),
  `animals` (the hare's and the owl's models, the light on fur and feathers), `owl` (on the bridge's rail; the first hoot is hers; on St Valentine's with her mate, who calls first; on 1 April in the clock), `clock` (1 April: a cuckoo clock by the bridge, its doors, the pendulum and the hand that runs backwards),
  `hare` (its fur is grown in the shader: 22 thin shells over the skin, 10 on low; what is finer than a pixel is averaged, or the coat
  crawls with dots from afar; a pair on St Valentine's — male and female differ as in nature, `docs/themes.md`; on 1 April it runs ahead to the tavern), `wildlife` (eyes in the bushes, moths), `post`. The animals follow from the time and the camera, so a replay
  needs no reset; whatever leaves its place is `castsNone` (a baked shadow would stay).
  Anything placed near the tavern (trees, undergrowth, terrain yard) checks `WING` too. Trees and
  bushes also keep off the holiday's yard tree and the view of it (`offYard`, `byTree`).
  Anything standing on the ground uses `surfaceY` (the rendered triangles), never the smooth
  height function: on the old 5 m grid ~40 % of stones and grass floated (up to 0.8 m) and
  the ground rose through the path. The grid is dense along the path and flat under it.
- `camera/` — `timeline` (walk → hold → open → fly → done), `easing`. The timeline only
  moves the camera and advances phases; what a phase does to the page, sound and door is
  wired in `app.ts` (`TimelineHooks`). Keep DOM and audio out of it.
- `portal/` — DOM projection of the poster, door mask, resume crossfade; `falseSheet` (1 April: the hare's WANTED over the
  real one, a sheet of paper in a small WebGL canvas of its own above the poster, as the poster is DOM; drawn to the poster's own
  measures and styles) and `curl` (pure: how the wind lifts its corner, four times, and tears it off).
- `audio/` — `engine` (context, master/mute, bed bus + ducking, one-shots, voice),
  `scene` (typed sound names, loading, beds, positional sources, script events, walk
  narration), `narration` (the site innkeeper), `cuckoo` (1 April: the owls' call, made by code).
- `ui/` — DOM refs, voice lines, tune panel (dev only, or `?debug` in a build), `fps` (dev only,
  bottom left: frames per second and each second's longest frame), `sound` (the sound control, see below).
- Full screen (`ui/fullscreen.ts`) is for the scene only: entered by the "Take the trail" and
  "Back to the tavern" clicks (a user gesture is required — it cannot start on load), left
  automatically on landing. During the scene the corner button and F toggle it; hidden
  where the browser does not allow it for a page (iPhone Safari).
- Skip (`Skip the walk →`) shortens the walk only and then disappears: the door and the
  flight into the poster always play.
- `theme/` — seasons and holidays (`docs/themes.md`): `calendar` (pure: date → season,
  holiday, April 1; `tests/calendar.spec.ts`), `theme` (this visit's theme, overrides
  `?date=YYYY-MM-DD`, `?season=`, `?holiday=…|none`, `?fools=1|0`, `data-*` on `<html>`),
  `themes` (what each theme brings — scene and sound read it there, never the date; an
  optional `ambience` loop and `music` per theme). Branch flow: `claude/theme-<name>` → `staging` → `main`.
- `version.ts` — stale caches after a deploy: GitHub Pages lets browsers keep every file 10
  minutes (headers cannot be set), so a visitor got the old page, or new code with old models.
  Model and sound URLs carry the build id (`asset()`, `?v=`; the id is defined in
  `vite.config.ts`, which also writes `version.json`). An old page with the new models failed on the
  enter button ("model … not found") while it reloaded; so the script in `index.html`'s head asks
  `version.json`, past the cache, on load and again before it shows any error, and moves to `?v=<build>`
  if another build is live (`tests/version.spec.ts`). New fetches of files in `public/` go through `asset()`.
- `state.ts` — the run state; `resetRun()` is the one place a replay resets it.
- `random.ts` — the scene's own seeded generators; `?seed=<n>` pins them. `random`/`rand`/
  `side` for placement, `jitter` for per-frame variation (flicker, sounds) so frame count
  cannot move the layout. Never use `Math.random` for layout or variation: three.js draws from it for
  every object's uuid, so the forest moved whenever the code created more objects.
- `loaders/gltf.ts` — `GLTFLoader` with meshopt (no Draco: nothing uses it, 1.3 MB of wasm). `loadExtra`: for models the
  scene can do without (animals, guests); neither a failed nor a stalled request keeps the gate shut.
- `scripts/assets/build.mjs` — packs the kits into `public/models/{village,props}.glb`
  (one file per kit, models as named root nodes): simplification to budget, 1K WebP
  textures, meshopt. Fails the build if a budget is exceeded. Writes `manifest.json`
  (tris + bounds per model) — use it for placement numbers.
- `scripts/assets/bevel.py` — rounds the edges of the building's and furniture's models in
  Blender (headless, the command is in the file) into `assets-src/refined/`, committed; the build
  takes the geometry from there and fails if a model's bounds moved by more than 2 cm.
- `scripts/assets/{flora_sheet,flora,stones}.py` — every plant and stone, made in Blender from code (headless, ≈10 s each, the
  commands are in the files): `flora_sheet.py` models boughs, leaves and the ground's litter and photographs them onto one sheet
  with alpha and two seamless tiles, `flora.py` builds the plants from tubes and cards cut from the sheet, `stones.py` bakes a
  sculpted relief onto light models. Into `assets-src/flora/`, committed; `flora.mjs` packs `public/models/forest.glb` (in
  `npm run assets`, no Blender needed). Resize the sheet's channels one by one (`webp()`): sharp mixed the alpha up.
- `scripts/assets/spring.py` — spring's cherries and daffodils and all of Easter's models (eggs, nest, basket, loaf, the hung
  tree), the same way, ≈8 s; `spring.mjs` packs `public/models/{spring,easter}.glb`, which load for their theme only
  (`loadThemeKits` in `assets.ts`: late or missing, the scene opens without them).
- `scripts/assets/clock.py` — 1 April's cuckoo clock, after Black Forest ones of the 1860s–80s, the same way, ≈5 s; `clock.mjs`
  packs `public/models/clock.glb`, for that day only.
- `scripts/assets/patrons.mjs` — the hall's people from the Character pack: posed (no clips left), clothes
  repainted, one vertex-coloured primitive each → `public/models/patrons.glb`. Runs after the build in `npm run assets`.
- `scripts/assets/{hare,owl}.py` — the animals, sculpted in Blender from code (headless, the command is in the
  files): `flesh.py` blends masses on bones into one skin and carries it from pose to pose (the poses are morph
  targets), `feathers.py` paints the owl's feather sheet, `owl.py` lays ~1500 feathers along her body. Into
  `assets-src/animals/`, committed; `animals.mjs` packs them into `public/models/animals.glb` (in `npm run assets`, no Blender
  needed). `flesh.write_glb` writes the file itself: Blender's exporter recomputes the poses' normals.
- `scripts/portrait/engrave.mjs` — the WANTED portrait (`public/portrait.webp`: the poster's
  face box and the hero frame, one file so the handover stays seamless) engraved from Anton's
  photo: line hatching bent round the form, cross-hatching in the shadows, an oval vignette.
  `node scripts/portrait/engrave.mjs <photo> [--preview <png>]`. The photo is never committed
  or published (his choice: a drawing made from it, not the photo). `og.jpg` has no generator:
  the same engraving was composited into its poster's frame by hand. `--far` makes
  `portrait-far.webp` from the engraving (`--hare`: 1 April's, from `assets-src/portrait/hare.jpg`), its lines melted into tone: far away Chrome's downscale turned
  the hatching into stripes, so `portal.ts` (`drawPortrait`) fades from this copy to the lines as the face grows.
- `scripts/voice/` — `generate.mjs` synthesised the placeholder voices (Kokoro, offline);
  `elevenlabs.mjs` voices the innkeeper through the ElevenLabs API. Own `package.json`, so
  CI never installs them. **Both overwrite the real recordings** (`generate` writes the walk
  AND the innkeeper files) — do not run them unless a line is being replaced on purpose.
- `.github/workflows/deploy.yml` — every push to `main`, `staging` or `claude/**` builds and
  runs the smoke test. `main` publishes `dist/` to the root of `gh-pages` (the live site; GitHub
  Pages, Source: Deploy from a branch → gh-pages); `staging` and `claude/**` publish a preview
  to `preview/<branch>/` (noindex, analytics off) and never touch the live page. A
  failing test stops the deploy (report uploaded as an artifact).
- `tests/` — Playwright smoke test (`npm test`, after `npm run build`; runs `vite preview`):
  gate, scene → page with the virtual clock (`helpers.ts`), 1 April's sheet (and how it bends, `curl.spec.ts`), a device too slow for the scene, no-WebGL fallback, linked files.
- `main.ts` is a tiny bootstrap: checks WebGL2, then lazy-loads `app.ts` (the scene and
  three.js). Without WebGL2 the site is shown directly (`ui/fallback.ts`), and also with a
  software renderer (`webglSupport()` in `quality.ts`: `failIfMajorPerformanceCaveat` +
  the renderer name) — with graphics acceleration off the scene ran at a few fps and the
  flight stalled. `?softgl` lets software rendering through (the tests: SwiftShader).
- `quality.ts` — tier `low` (touch + small screen, or ≤ 4 GB / ≤ 4 cores) or `high`;
  override `?quality=low|high`. Low: pixel ratio 1, no MSAA, half forest and mist,
  `public/models/low/` (512 textures, no normal maps — built by `npm run assets`).
- `scene/merge.ts` — static batching: building and props merged per material after build
  (door leaves, sprites, the sign and mirrored meshes excluded).
- `scene/spriteBatch.ts` — glow sprites (flames, candles, mist, smoke) drawn as one instanced
  quad per texture/blending; the `Sprite`s stay as invisible proxies (layer 31) that the
  rest of the code moves and flickers. Walk 86 → 47 draw calls, hall 37 → 31. After the
  night retune (sky, undergrowth, fireflies, grove, yard): walk 58 calls, 722k tris high /
  427k low (was 49, 539k / 333k); with the exterior rework (jetty, side wing, boards),
  whole (unsimplified) bushes with contact shadows, path rocks and 30 dead trees
  (was 80): 61 calls, 706k / 420k; autumn theme 66 calls, 842k / 496k; winter 55, 684k / 407k; Christmas 63, 691k / 413k; after the theme polish (`docs/themes.md`) autumn 67, winter 56–57, Christmas 62 / 720k / 423k; after the scene pass summer 64 (the swinging sign +3), autumn 70, winter 61, Christmas 67; with the brook (+3: water, reeds, stones) summer 67, autumn 73, winter 64; after the shadows, rounded models and turf summer 62 calls / 1.04M tris high / 599k low, autumn 68 / 1.16M, Christmas 62 / 976k (the hall stays hidden until the door opens); with the animals and the hall's guests (+5–6 calls walking, five in the hall; the contact shadows' patches +30k tris) summer 68 / 1.08M / 626k low, autumn 74 / 1.21M, winter 63 / 1.0M, Christmas 69 / 1.02M; with the sculpted hare and owl the first 25 m (the hare's fur, until it runs off) summer 71 / 1.28M / 719k low, winter 65 / 1.17M, then as before +10k; GPU time unchanged; with our own forest, one model per plant (`docs/themes.md`) summer 72 / 3.8M / 810k low, autumn 78 / 4.0M, Christmas 73 / 3.3M, GPU 1.5–3.3 ms (low 0.6–0.9); St Valentine's 80 / 3.7M / 937k low while its two hares are in sight; spring 81 / 4.1M, Easter 85 / 4.1M / 898k low; 1 April 85 / 4.2M / 877k low — check FPS on a phone.
- FPS guard (`app.ts`): below 28 fps in 2 s windows lowers the pixel ratio (−25 %/step,
  floor 0.5); below 12 fps at the floor lands on the site. `?noguard` for tests.
- Dev only: `window.__tavern` exposes scene/camera/renderer/state for numeric checks.
- The door's stalls (0.13–0.19 s each in Chrome, first visit): the page's first raster as the door began to
  open — it is drawn at opacity .002 behind the gate now (`warmPage`) — and the poster's nails: for a
  gradient inside the paper's torn `clip-path` Chrome built a shader as they came into view; shaded by an inset
  shadow now. One run in three shows it: count several (whole-pixel mask edges in `maskDoor` make it certain).
- Transition cost. Measured on a phone (a temporary `?perf` frame-time overlay, since removed): the fade ran at 8 fps (everything else
  53–60). Reproduced in the container with xvfb + real time + CPU ×4 (screenshot-driven
  traces mislead: each screenshot repaints the whole document). Bisection: hiding the page
  changed nothing, hiding the poster 5 → 19 fps — the sheet, scaled past the screen, was
  re-rastered every frame (no single property: shadow, clip-path, background all equal).
  Fix: `#pane.settled` (`will-change: transform`) from the moment it covers the screen —
  rastered once, scaled by the compositor; fade 5 → 14 fps. Only from cover: set during
  the approach it rasters at a tiny scale and turns visibly soft. Also: `#site` is its own
  layer during the scene, the hero name inks without blur, 3D frames are skipped while
  the poster covers the screen. Second phone run: fade 8 → 47 fps, ratio stays 1.00.
  Then: the page stays at an invisible opacity .002 (rastered before the walk, not on the
  first fade frame); the avatar compiles its shaders with
  `compileAsync` and mounts ~1.5 s after landing (was a 0.3 s frame on the phone).
- All user-facing content is in English (any audience).
- SEO (`index.html` head): canonical URL, description, Open Graph, JSON-LD (`ProfilePage` →
  `Person`: job, employer, schools, skills, profiles) — keep it in step with the CV text.
  The name is findable in Cyrillic too: `Антон Дученко` in the title, description,
  `alternateName` and visibly in the footer (search engines match only text they can see).
  The `google-site-verification` meta tag verifies the Search Console property
  (`https://antonduchenko.github.io/portfolio/`, URL prefix) — never remove it.
  `public/sitemap.xml` (update `lastmod` on content changes; submit it in Search Console).
  No robots.txt: crawlers only read one at the domain root, which this project site
  (a sub-path of antonduchenko.github.io) does not own. One `<h1>` (the hero name); the
  poster is `aria-hidden`. Without JavaScript `<noscript>` styles show the CV directly
  (it sat at opacity 0 behind the gate) — `tests/no-js.spec.ts` guards it.
- Analytics (`src/analytics.ts`): PostHog, EU cloud — page views, the scene → page funnel
  (`track()` events, listed in the file), chapters reached, conversion clicks (CV, contacts,
  projects), autocapture + heatmaps. No cookies or storage (`persistence: 'memory'`), no
  session recordings, no consent banner. Off in dev and on localhost; loaded on idle. PostHog
  ignores headless browsers — to check events locally, mask `navigator.webdriver` and the UA.
- Sound control (`ui/sound.ts`): one control in two places with one state — the scene's
  top corner (`#volume`) and the site nav (`#sound`; phones show the speaker only). The
  speaker mutes/unmutes, the slider sets the master level (moving it unmutes), `M` toggles;
  shown when the visitor entered with sound; level and mute remembered in localStorage.
  The scene always STARTS with sound (reload, "Back to the tavern"): the remembered mute
  applies from landing (`setOnSite`); a mute clicked during the walk carries onto the page.
- Voices are real recordings now, not placeholders (texts: `docs/voice-script.md`):
  - Walk (`public/audio/voice/line0–3.mp3`): Anton's own voice — SteelSeries headset,
    Audacity, levelled by him to −24.8 LUFS, silence trimmed to 0.16 s before the first word
    and 0.3–0.4 s after the last (short fades). Mono 24 kHz. `WALK_VOICE_BOOST` (+5 dB,
    `audio/scene.ts`): a natural voice sits under the forest bed at the level the TTS
    placeholder sounded fine at. The walk length follows the recordings' durations.
  - Innkeeper (`public/audio/narrator/*.mp3`): ElevenLabs (Eleven v3, audio tags like
    `[warmly]` in the prompt text only), −18…−20 LUFS; `INNKEEPER_TRIM` (−6.5 dB,
    `audio/narration.ts`) levels him with the walk narration.
  - Every voice goes through a safety limiter (`engine.ts`, −3 dBFS, the spec's makeup
    gain taken back): nothing below the threshold changes, boosted peaks don't clip.
  - Replacing a recording: same file name, mono; check LUFS/peaks and trim the silence
    (ffmpeg `ebur128` + an RMS envelope), then balance with the constants above.

Decisions (keep them unless the look is retuned on purpose):

- **Scale:** the building follows the Village kit grid 1:1 (chosen over scaling the kit
  up to the prototype's 3.6 × 4.6 door). Door 1.79 × 2.4, hall 6 × 14 × 6.24, post at
  `d = 10`. Timeline durations are unchanged; the flight is simply shorter in metres.
- **Night look (retuned on purpose, from references):** moonlit mist lighter than the
  trees (`FOG_OUT`, `cfg.fog` .032), a sky dome with stars and a moon, the path a dark
  rutted track close to the ground's value, warm points leading to the door (lanterns,
  fireflies, window halos; glowing mushrooms were tried and removed). Numbers and reasons: `docs/scene-spec.md`.
- **Colour:** sRGB pipeline (three defaults) — the kit textures need it. The prototype's
  hex values were linear numbers; light colours keep those linear values (`legacyColor`),
  ground/path are ×3, forest materials get a cold night tint (the kit is painted for day).
- **Light units:** intensities are written in prototype (legacy) units. Ambient/hemisphere/
  directional ×π (exact). Point lights (`RescaledPointLight`) are physical 1/d² and match
  the prototype at a reference distance `dRef`. The prototype's nearly flat falloff lit
  the textured walls evenly and read as daylight.
- **Tests:** swiftshader in the cloud container needs ~1–3 s per frame; drive the timeline
  with a virtual clock (replace `performance.now`/`requestAnimationFrame`, 50 ms steps —
  the `dt` clamp) rather than Playwright's clock, which can run `performance.now` backwards.
  Pin the layout with `?seed=1` (the smoke test does). Compare frames against a build of
  the previous commit, never against numbers from an older session (narration length
  moves the walk). A Python `http.server` keeps serving its directory — rebuild in place.
  Waiting on an IntersectionObserver (the innkeeper) needs a real frame: headless Chrome
  draws them rarely once the page is still (3–9 s locally, 30 s+ on CI) — move the pointer
  while polling. The intro line starts on landing without the observer for that reason
  (CI once waited 30 s+ for its first callback). `?noavatar` skips the avatar, whose shader compile blocks swiftshader 30 s+.
  A fresh container may ship a different Chromium build than the pinned Playwright: point
  `launchOptions.executablePath` at `/opt/pw-browsers/chromium` in a throwaway config
  (CI installs its own). `?softgl` is needed for the scene there (SwiftShader).
- **Lint:** ESLint 9 + typescript-eslint (type-aware) + `@stylistic` pinned to the house
  style (single quotes, semicolons, 2-space indent); no Prettier — it would reflow the
  compact scene code. Runs in CI before the build; `npm run lint -- --fix` for style.

## Hard rules (each one cost a debugging round)

1. **No coplanar surfaces.** Two surfaces closer than ~5 cm z-fight and read as a hole.
   The path ends 1 m before the facade; terrain sinks under the building.
2. **Every opening is cut through every layer.** The facade plinth once ran across the
   doorway as a 1.3 m stone wall — looked like a pit. Check openings numerically.
3. **Hanging objects must physically touch their support.** Verify chain/bracket/body
   extents with numbers, not by eye.
4. **Door mask uses real free-edge coordinates.** Doors open inward; the free edge moves
   deeper, so a door-plane formula lets the poster bleed over the leaves.
5. **Resume is a separate fixed layer**, never inside the scaled pane. The poster is
   portrait (1:1.9); the camera flies until it covers the viewport
   (`coverSc = 1.9 · aspect`), and the resume fades in only after full coverage.
6. **Positional audio must be mono.** Stereo buffers don't pan in `PositionalAudio`.
7. **Audio never blocks entry.** Decode with timeout + catch; enter without sound on failure.
8. **Declare before use.** A `let` referenced by earlier UI code threw a TDZ error and
   silently killed init. A global error handler prints init errors onto the enter button.
9. **Don't layer noisy loops.** Stacking copies stacks hiss. Denoise first.

## Next, in order

1. ~~Port (above).~~
2. ~~Assets — Quaternius CC0 kits~~ (done; the building on the kit grid. The forest is our own now). Path edges dressed with pebbles,
   rocks and grass (`scene/ground.ts`, 4 draw calls); the track is painted by the terrain shader.
3. ~~Voiceover + timeline inversion~~ (done: narration length sets the walk; real recordings now — see Voices).
4. ~~Mobile/perf~~ (done: draw calls walk 356 → 86, hall 167 → 37; low tier 278k tris
   and ¼ texture memory; FPS guard; no-WebGL fallback; sprites instanced). Not measured on
   a real phone — check FPS on a device.
5. ~~The site behind the poster~~ (done: content from the CV + tavern-themed UI).
   Markup in `index.html` `#site`, styles `src/site/site.css`, behaviour `src/site/site.ts`
   (loaded by the bootstrap, so it also runs without WebGL). The hero is the poster
   unfolded (same parchment → near-seamless crossfade; the name inks in via `inkHero()`
   when the page takes over). Chapters: Tale, Quest Board, Journeys, Armoury, Guild
   Records, Send a Raven. Motion is native CSS scroll timelines with an
   IntersectionObserver fallback (`html.no-sda`); transform/opacity/filter only;
   `prefers-reduced-motion` turns it all off. Section ids are hooks for the narrator.
6. ~~Avatar narrating site sections~~ (done).
   `src/site/narrator.ts`: the innkeeper (third person, ElevenLabs recordings, lines in
   `src/site/narration.json` → `public/audio/narrator/<chapter>.mp3`) speaks when a chapter
   crosses the middle of the screen, once per visit; a newer chapter interrupts; a click
   on him skips. Beds duck to ⅓ while he talks. Without audio: bubbles only.
   `src/site/avatar.ts`: `Viking_Male` from `assets-src/kits/Character/` (Ultimate Animated Character Pack,
   CC0) packed as `public/models/narrator.glb` (Idle only, 6.3k tris). The pack faces +Z
   and has no facial rig: speech is head nods / torso sway / right-hand gesture driven by
   the voice RMS, layered on Idle; the neck follows the pointer; a nod greets on the intro.
   The hand is a second pose (`aim`, `src/rig.ts`, shared with the hall's guests), held through a
   phrase: hanging, it is below the round frame. three drops the dots of bone names (`UpperArmR`).
   Offsets are removed before each mixer update — Idle does not rewrite every bone, and
   additive offsets on those bones accumulated until the head left the portrait.
   Swap the character: `CHARACTER.src` in `scripts/assets/build.mjs`, then `npm run assets`.
   Loading is kept off the landing frames: the glb and the lines are fetched and decoded
   4 s into the walk (`preloadNarrator`), the avatar's renderer is created on idle after
   landing. Lines to record for a real voice: `docs/voice-script.md`.

Tried and dropped: Poly Haven's realistic
trees, rocks and grass (a look test, `docs/themes.md`): a fir realized from its geometry nodes is
~12M triangles. The forest is our own instead (`scripts/assets/flora.py`).

## Open decisions

- Tone of copy: poster text is a placeholder.
- Scene in vanilla three vs React Three Fiber; site framework.
- Debug panel (sliders, layer toggles) must be hidden in production — done: dev only or `?debug`.
