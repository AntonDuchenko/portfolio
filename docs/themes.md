# Seasons and holidays

The scene follows the visitor's calendar: a look per season, and over it a holiday look
that starts a week before the holiday. The scene comes first (the walk outside shows it
best); the site's look and content follow later if the scene works out. Every theme gets
its own sound too — full immersion is the point.

Code: `src/theme/calendar.ts` (pure: date → season, holiday, April 1), `src/theme/theme.ts`
(this visit's theme, the overrides, `data-season` / `data-holiday` / `data-fools` on
`<html>`), `src/theme/themes.ts` (what each theme brings — the scene and the sound read
it there, never the date). Tests: `tests/calendar.spec.ts` (no browser) and the override
check in `tests/smoke.spec.ts`. PostHog gets `season`, `holiday`, `fools` as properties.

## Calendar

The visitor's local date. Windows include both ends.

| Theme | When |
|---|---|
| Winter | December – February |
| Spring | March – May |
| Summer | June – August |
| Autumn | September – November |
| Christmas and New Year (`xmas`) | 18 December – 6 January (Christmas on 25 December, as Ukraine keeps it since 2023 too; to Epiphany, the end of the Christmas season in most of the world) |
| Valentine's Day | 7–14 February |
| April Fools' | 1 April only, a joke laid over any theme (a week of it would wear the joke out; before the day it makes no sense) |
| Easter (`easter`) | both Easters, see below |
| Midsummer / Kupala night (`midsummer`) | 17–24 June (Kupala on 24 June after the calendar change, as in the rest of Europe) |
| Halloween | 24 October – 2 November (with All Saints' and the Day of the Dead) |

International holidays only — the ones people celebrate everywhere. Not taken: national
public holidays, St Patrick's (dropped), Lunar New Year (an Asian theme does not suit a
medieval tavern), Thanksgiving (US/Canada only).

**Easter.** Western and Orthodox Easter are both Sundays; the Orthodox one is the same
day or 1, 4 or 5 weeks later. Rule: the same day → the week before it; a week apart → one
window from the week before the earlier to the later (two weeks, each Easter gets its
week); four or five weeks apart → a week before each.

| Year | Western | Orthodox | Window(s) |
|---|---|---|---|
| 2027 | 28 March | 2 May | 21–28 March, 25 April – 2 May |
| 2028 | 16 April | 16 April | 9–16 April |
| 2029 | 1 April | 8 April | 25 March – 8 April (and April Fools' on Easter Sunday) |
| 2030 | 21 April | 28 April | 14–28 April |

A holiday lies over its season (winter + xmas, autumn + halloween). Windows do not
overlap with this list; if one ever did, the nearer holiday would win.

**Previews and tests:** `?date=2026-12-24` (as if it were that day), `?season=winter`,
`?holiday=xmas|none`, `?fools=1|0`.

## Done

**Autumn** (`claude/theme-autumn`): broadleaf trees among the pines (`CommonTree_3` and
`_5`, bark cut to 520 tris, leaves whole — cut, they fused into sheets; 24 + 5 of each on
the high tier), each crown in one of five leaf colours (instance colour on the foliage
material, lit from above like the bushes); rust bushes; ferns and grass repainted bracken
and straw (`recolor`: the texture's brightness × a colour); fallen leaves painted by the
terrain shader (three turned and scaled grids of pointed leaf shapes, in drifts, thin on
the track, none in the ruts — no draw call); falling leaves in a band around the camera
(`scene/leaves.ts`, one draw call). Sound: wind ×1.3 and a 40 s loop of wind in dry
leaves (freesound 457318 by Stek59, CC0; cut below 250 Hz, seam crossfaded, −30 LUFS).
Cost: 66 draw calls walking (summer 61), 842k tris high / 496k low (summer 723k / 420k).
The broadleaf models sit in `forest.glb` (+125 KB) for every visitor — they are meant to be
reused by spring and summer.

**Winter** (`claude/theme-winter`): snow on whatever faces up (`scene/snow.ts`: a shader
addition on the night-tinted forest materials, the foliage and the roof tiles — white from
a 60° slope up, roofs from 78°, as their tiles are stepped; the hall's materials never get
it), a snow blanket in the terrain shader with thin patches and a trodden track whose ruts
cut through to the mud, falling snowflakes (the falling-leaves module, `fall: 'snow'`),
a colder and lighter mist. Left out: ferns, mushrooms, flowers (bushes and window boxes),
fireflies. Sound: the forest bed's insects down to 35 %, wind ×1.2 and a 40 s loop of a
storm in the pines (freesound 505999 by DBlover, CC0; its steadiest stretch, 240–283 s,
−26.7 LUFS), footsteps in snow (freesound 611277 by xkeril, CC0; six steps cut at their
onsets, levelled to the gravel ones' RMS) in `public/audio/snow/`. Cost: 55 draw calls,
684k tris high / 407k low (less than summer: no ferns, flowers or fireflies). Summer
frames are pixel-identical to before.

**Christmas and New Year** (`claude/theme-xmas`, over winter; `scene/xmas.ts`): a string of
coloured bulbs under the jetty deck (hung at x ±3.15, ±2.05, ±1, 0 — it passes the lantern
posts at its hanging points, above their arms), a wreath with berries and a bow on the
upper storey, a decorated pine in the left yard (`pine_b` at 4.5 m, 46 bulbs on a golden-
angle spiral over the measured crown, a star 8 cm into the tip); the undergrowth keeps 3 m
clear round it. Bulbs: one instanced mesh; their glows one instanced mesh of camera-facing
additive quads coloured per bulb, twinkling; the wire one line. No draw from the layout's
random stream. Sound: a distant church peal (freesound 244517 by Cheeseheadburger, CC0;
40 s seamless loop, −28 LUFS) over the winter storm. Cost: 63 draw calls, 691k / 413k.

**Polish** (`claude/theme-polish`, over the three above), from a frame-by-frame review:

- Fixes. The falling band follows the camera into the hall: snow and leaves drifted between
  the tables during the flight — nothing falls under a roof now (`leaves.ts`, the hall and
  the wing). A flake that passed by the lens was a bright orb filling a corner: anything
  closer than 1.4 m shrinks away.
- Light, every season. The lit windows are unlit panes, so the ground in front of the
  house got nothing from them and on snow it stood on an even blue-white. Their light is
  painted by the terrain shader (`windowLight`: a pool in front of each window, widening
  as it goes out) as emission in proportion to the ground's own colour — faint on the dark
  earth, warm on snow; the open door pours the hall's light out with its angle
  (`doorSpill`). No light source: every light is paid for by every pixel.
- Winter. The tall grass stood out of the snow as black spikes: it is bleached straw now,
  lit from above like the bushes. Snow on what stands outside — barrels, the crate, the
  cart, the sign, the upper sills: the facade's kit materials are the hall's too, so
  `snowy(m, from, outdoors)` also reads the world position (none inside the hall, none
  under the jetty to 20 cm past its edge). Fir sprigs in the window boxes where the flowers
  were (an empty box read as a missing prop), chimney smoke ×1.7, and a soft dark band
  behind the subtitles (white on snow they faded).
- Winter, warm points on the walk (`scene/waylights.ts`): with the fireflies gone the walk had
  nothing warm between the torch and the windows. Seven lantern posts along it, ~10 m apart
  on alternating sides, 2.6 m off the path's centre (at 2 m they swept past the frame's edge,
  blazing in the torchlight): the kit's wall lantern on a tall post, its arm towards the
  walker, the glass lit, a flame and a halo in the mist, a warm pool on the snow (the
  terrain's `addGroundLight`, also the yard tree's glow). Laid in the facade's group: they
  merge into its batch, no draw call of their own; pebbles, rocks and grass keep clear of
  them (which reshuffles winter's random layout, as the yard tree did). Christmas ties a bow
  on every post.
- Christmas, models (`scene/evergreen.ts`): a fir sprig is two crossed cards of a branch
  (the spruces' own bough, from their sheet), alpha-cut and lit from above; berries, bows and parcels are one
  vertex-coloured material — so a whole set of decorations merges into two draw calls.
  The wreath is four rings of sprigs (the torus read as a plastic ring), the garland a fir
  rope with a bow at each hanging point (the bare wire was a 1 px line), the yard tree's
  bulbs sit on its needles (a ray from outside finds the crown; on a cone round the trunk a
  third hung between the tiers), a five-pointed star, parcels under the lowest boughs.
  Inside (`decor.hall`): a garland along the mantel, a wreath on the chimney breast, a 2 m
  tree by the bar with parcels — their own group, out of the hall's batch and hidden until
  the door opens (drawn behind the facade all the walk they cost five calls for nothing).
- Autumn. The broadleaf colours lead with orange and gold: the deep reds turned mauve in
  the blue mist and the crowns read as cherry blossom. `recolor` is the texture's value
  (its brightest channel) × the colour *in place of* the night tint, lit from above —
  multiplied by the tint as well, the bracken and the straw were black. Chrysanthemums for
  the violet flowers. The harvest (`scene/harvest.ts`): a barrel of apples among the yard's
  barrels, crates of apples and carrots stacked in front of them, on the corner crate and
  inside the door, each set on its support by rays down (Barrel_Apples, FarmCrate_Apple,
  FarmCrate_Carrot from the props kit, fruit cut to 500–700 tris: +78 KB to props.glb).

Cost (walking, high / low): Christmas 62 calls, 720k / 423k tris (hall 51 calls); winter
56–57; autumn 67, 846k (the fruit's vertex colours are a batch of their own); summer 61 as
before — its frames differ only by the window light on the ground.

**Scene pass** (same branch, every season unless named): from the review that followed.

- Night grade (`scene/grade.ts`): the Village and Props kits are painted for daylight, and
  by the lanterns the facade came out a saturated, evenly bright orange — a house pasted
  onto the night. Their materials lose a third of their saturation and darken to a cool
  grey outside; the materials are the hall's too, so the grade follows the visitor
  (1 − inside) and the room warms back to its own colours on the way in. The window boxes'
  plants are dimmed to match.
- Windows with curtains (`scene/windows.ts`): one shader for every pane (the glass meshes
  get 0…1 coordinates across the window): a warm room, brighter low, flickering; drapes
  from a pelmet, gathered by tie-backs, the light coming through the cloth; a window's
  colours and life come from a hash of its place on the grid — now and then someone walks
  past the gap.
- Contact shadows (`scene/shadows.ts`; the moon's and the lamps' cast shadows came later,
  baked: `docs/scene-spec.md`, Lighting): a soft patch under
  every tree (following the recycled ones), snag, rock and boulder, the bushes (moved in
  from undergrowth.ts), lantern posts, the yard's props and cart, the foot of the walls,
  the hall's tables, benches, counter and barrels. One draw call (the
  bushes' own disc mesh is gone); each patch follows the ground's triangles.
- Life: wind (`scene/wind.ts`) sways needles, leaves, bushes, ferns and grass, stronger
  towards the tips, its gusts on the same curve as the wind one hears; the hanging sign
  swings on them (its own pivot, out of the static batch: +3 draw calls); a shooting star
  crosses the sky in about half of every 11 s (sky.ts); people pass behind the curtains.
- The hearth (`scene/hearth.ts`): charred logs with embers glowing in their cracks, an
  ember bed, shader-drawn tongues of flame on crossed cards, sparks rising, and soot inside
  the recess (the fire light had blown the bare stone out to white, and the flames could
  not show against it). Hidden until the door opens, like the hall's Christmas dressing.
- Winter's frost (`scene/frost.ts`): icicles on the main roof's side eaves and the wing's
  front eave (each hung by a ray on the tile above it); low snow banks along both edges of the track,
  long and overlapping so they run together, and drifts against the hall's left wall and
  the wing's outer wall — lit by the windows' and lanterns' painted light like the ground
  (terrain.ts `groundLit`).
- Autumn's fallen leaves: four layers of many sizes and four colours, heaped in drifts and
  piled at the track's edges, dark and few on the track; where a leaf would be smaller than
  a few pixels the pattern gives way to its average tint (drawn, it shimmered as confetti).

Cost now (walk / hold / flight, high tier, `?seed=1`): summer 64 / 63 / 54 calls, 724k tris;
autumn 70 / 70 / 60, 850k; winter 61 / 60 / 52, 732k; Christmas 67 / 64 / 59, 750k.

**The brook** (`scene/brookShape.ts`, `scene/brook.ts`; every season): a small stream across
the walk halfway (z −90.75, where the path meets the camera line, so the bridge sits on the
track), wandering off into the forest both ways — the idea from a diorama render with a mill
and a plank bridge. The terrain cuts its channel into a level valley (rows every 0.3 m across
its band; `surfaceY` keeps the same cell split, so nothing moved elsewhere) and keeps the
painted track off its banks, the soil dark and wet at the water's edge. The water is one
lit ribbon: dark and glossy, rippled by noise flowing downstream, the misty sky reflected by
Fresnel and the moon as a glitter; autumn floats the season's leaves on it. Winter freezes
it the way a brook freezes (an open run down the whole middle was tried and read wrong): open
water only where the current is quickest — under the bridge and below two stones in riffles
(`ICE_WINDOWS`, ragged edges) — a white lip where the ice ends, a rim of clear dark ice round
each opening and patches swept bare (glossy, cracked), snow on the rest and on the banks down
to the ice; steam rising off the open water (mist sprites in the mist's batch, faint: it reads
against the dark trees, not the snow). The footbridge is a humpback (from a reference): its
deck a circular arc 0.5 m high over 5.4 m (`BRIDGE`, `deckY`), planks along the arc on two
stringers whose ends lie on the banks, handrails on posts — merged into the facade's batch,
taking the night grade and snow like the building. The walk climbs it (`walkRise`,
`placeCamera`): not along the deck itself — the arc meets the ground at 21° and the camera
jumped up on the first step and down on the last — but along a smootherstep bell from a metre
before the bridge to a metre after, level and straight at both ends, within 2 cm of the deck;
the eyes tilt a little with its slope. Reeds line the banks, stones lie on them and a
few in the stream. Trees standing in the water step onto the bank (after their random draws),
what is strewn along the path keeps dry, winter's snow banks stop at the bridge and a lantern
that would stand on a bank moves back along the path. Sound: a positional loop at the
crossing (freesound 363120 by TheWoodlandNomad, CC0, a trickle; mono, 30 s seamless,
−29 LUFS); in winter it comes from the open water under the bridge, duller and quieter. Cost: +3 draw calls (water, reeds, stones):
summer 67, autumn 73, winter 64.

**Shadows, rounded models, turf** (every season; `docs/scene-spec.md`): baked cast shadows,
stones made in code, timber with worn edges, short grass by the track (none under snow). The
moon lights from ahead now, so the leaves' night colours were matched again per season
(`themes.ts`). Walk at the bridge: summer 62 calls / 1.04M tris (low 599k), autumn 68 / 1.16M,
Christmas 62 / 976k; GPU at 1080p on a desktop card 1.3 → 1.45 ms, low tier unchanged.

**Look test, dropped**: Poly Haven's realistic models (rocks, grass, a chest, a fir, a
jacaranda) were exported from a Blender file and tried in the scene behind a flag. Rocks and
the chest sat well; the trees did not — a fir realized from its geometry nodes is ~12M
triangles (1.6M with a seventh of its twigs, still a bare pole at night next to the kit's
pines). The test is gone; the answer came later: our own plants, below.

**Living world** (every season; `docs/scene-spec.md`): an owl on the bridge, a hare (white in
winter), eyes in the bushes, moths at the lanterns (none in winter), the keeper and four
guests in the hall. Walk at the bridge: summer 68 calls / 1.08M tris (low 626k), autumn 74 / 1.21M,
winter 63 / 1.0M, Christmas 69 / 1.02M; hall 59–67 calls / 930k. GPU at 1080p on a desktop card: walk
1.0–1.5 ms (autumn up to 2.1), hall 1.5–1.8. The hare's fur adds ~170k tris (low ~75k) until it runs off, and no
measurable time.

**Our own forest** (every season; `docs/scene-spec.md`): spruces, broadleaf trees, snags, bushes,
ferns, grass, mushrooms, ivy and stones modelled in Blender from code, the ground's litter and
gravel, one model per plant at every distance. Winter: snow in heaps on the boughs, the banks along the track
fade into it (a hard line before), window boxes and garlands of the same spruce. Autumn: crowns
with an inside; the holiday's tree is a model of its own, young and full (`pine_yard`). At the
start of the walk, with the bushes and ferns modelled leaf by leaf: summer 72 calls / 3.8M tris (low
72 / 810k), autumn 78 / 4.0M (low 840k), Christmas 73 / 3.3M. GPU at 1080p on a desktop card:
walk 1.5–2.6 ms (autumn up to 3.3), hall 1.5; low tier 0.6–0.9. `forest.glb` 3.0 MB (low 0.8 MB).

**St Valentine's** (`claude/theme-valentine`, over winter; `scene/sweethearts.ts`, `scene/footprints.ts`):
"two came before you". One trail of footprints leads along the track, a second comes out of the
woods and joins it at the bridge, and side by side they go to the door. Everything else is theirs:
a rose on the planks where they met, petals from there to the door, ever more of them, bows on the
lantern posts, a heart of fir and berries on the gable, two silhouettes behind the right-hand
window and, at that very table inside, the two of them with a rose in a mug (on a phone held
upright that table is out of the frame: they sit at the one behind). Dark red and candlelight, no
pink.

- The thaw (`look.thaw`, 0…1): it is the last month of winter, and love is about spring. The snow
  lies in patches with wet rims, on the track in stretches between the ruts (unbroken from the
  first step to the door it was a strip of torn paper); more of it along the second trail, whose
  prints were dark on dark grass and nobody saw where the two met; less on boughs and roofs, none on the bridge; grass and snowdrops come through; the brook runs free and
  nothing falls. `look.light` warms the moon and the sky, with a low amber glow behind the tavern; the shade
  stays neutral — warmed as well, the snow in it was a lavender sheet. Winter's own shaders with other colours and thresholds, and a noise that
  cuts the snow into patches (`THAW_GLSL`): no second set of snow.
- The footprints are painted by the terrain shader (no draw call, nothing to z-fight), along the
  path as a formula of the position, out of the woods as a list of steps.
- The animals are pairs, male and female told apart the way real ones are, not one model twice.
  **Hares**: the doe is heavier (by 10–15 % in mountain hares, 6 % in length here) and turns brown
  in spring about two weeks before the buck (Flux 1970), the back first — hers has begun, he is all
  white. And it is the doe who boxes, to keep a suitor off (Holley & Greenwood, Nature 1984: brown
  hares; Flux disputed it in 1987): from 19 m to 11 m before the visitor she is up on her hind legs at him, before that
  they sit nose to nose (by the clock the bouts fell where nobody saw them); she runs first, he lets
  her pass, turns about in a hop and follows a length behind (level, they were one shape with four
  ears). **Eagle owls**: she is
  larger and a shade darker, her tufts laid back; his stand upright. They call in a duet, he low,
  she 2.3 s later and higher, and look at each other until the visitor is near. The poses are morph
  targets (`boxl`, `boxr`, `upright`: +54 KB in `animals.glb` for every visitor).
- Sound: Greensleeves on a lute instead of the tavern's tune, played by code
  (`scripts/audio/lute.mjs`: a delay line per string, seamless 30 s loop, as loud as the
  usual one; 364 KB, +299 on the holiday only; if it fails to load, the usual tune); winter's storm down to under a half.

Found on the way, in every theme: the forest's field stones did not keep off the hare, and could
stand where it sat (`buildForest`'s `clear`; the snowdrops are settled first and keep them off too),
and the owl turned her back within one frame as she took off: she turns about over half a second now.
A request for the animals or the guests that stalled kept the gate shut for good: the scene now opens
without them 6 s after the models it needs (`loadExtra`).

Cost at 1080p on a desktop card: with both hares in sight 80 calls / 3.7M tris (low 937k), at the
bridge 72 / 2.5M, at the door 62 / 1.8M; GPU 1.7–2.8 ms against plain winter's 1.6–2.5 in the same
run, low tier 0.8–0.9 against 0.7–0.9.

**Spring** (1 March; `scene/flowers.ts`): the winter is gone and the night is milder. Wild cherries in
bloom stand among the spruces, white and the palest pink, with a few oaks in their first green
between them; daffodils (the wild one is the Lent lily: it flowers when Easter comes) grow in
families in the verge; the flowering bush wears the cornel's yellow; petals come down, lie thin on
the track and drift on the brook. No fireflies and no mushrooms yet: the lantern posts are the warm
points, as in winter.

- Models by `scripts/assets/spring.py` (Blender, code; it prints their triangles and bounds): a cherry
  is the forest's broadleaf tree (`broadleaf` in `flora.py`) with blossom for leaves, so it sways and is
  lit as they are. Two blossoming twigs and the eggs' eight patterns are one 1024² sheet. Packed by
  `spring.mjs` into files of their own, asked for by their theme only: `spring.glb` 260 KB (low 83),
  `easter.glb` 388 KB (low 341). One that does not come in time is left out, and Easter's with spring's, whose
  blossom its tree wears (`loadThemeKits`, `has`).
- A cherry and an oak grown into each other read as one green tree with white patches, and a spruce stuck
  out of a cherry's top (review): in spring two trunks keep .6 of their reaches apart (`apart` in
  `forest.ts`), a tree that finds no room is left out, and there are half as many oaks. Four cherries
  stand by the track whatever the seed: a phone held upright saw none for the first 30 m.
- By summer's cold moon the white crowns were trees in hoarfrost: a warmer moon and mist, a trace of rose
  low behind the tavern, rosier blossom. Blossom fades out edge-on sooner than leaves do
  (`BLOSSOM_EDGE`): pale, its smeared petals were bright stripes.
- Sound: a nightingale (freesound 521035 by smand, CC0, a forest at night in north-west Russia). It
  sings from the middle of April, when the cherries flower. Both birds' loops were cut from freesound's mp3 previews (the
  originals need an account), from pause to pause, the seam crossfaded, −28 LUFS:
  `ffmpeg -ss 5.1 -t 41.1 -i 521035… -filter_complex "[0]highpass=f=1400,highpass=f=1400,lowpass=f=6500:p=1,asplit[a][b];[b]atrim=40.1,asetpts=N/SR/TB[t];[a]atrim=0:40.1[h];[t][h]acrossfade=d=1,volume=-5.3dB" -ar 44100 -b:a 96k nightingale.mp3`;
  the blackbirds from 13 s, 38.8 s long, with `afftdn=nr=14:nf=-48,lowpass=f=8000:p=1` for the lowpass and +.2 dB.
- A falling petal is 2.8 cm, notched, rose at its base, a third of the day's brightness: 5 cm and half as
  bright, a white oval outshone the moon.

**Easter** (`claude/theme-easter`, with spring under it; `scene/easter.ts`): "the hare was here
before you". The night is ending: a rose glow behind the tavern under a blue sky, a full moon still up
(Easter is the Sunday after the spring's full moon; a real one would stand opposite the dawn: a
licence). The hare sits by the track as always, but on a nest of painted eggs; it bolts, and the nest
stays (the hare that lays them is first described, as far as is known, in a Heidelberg dissertation of
1682, De ovis paschalibus). Then one sees the rest: eggs in the grass along the track, one rolled up
to the bridge's rail, a young cherry in the yard hung with them, a basket by the door. Inside, two
guests tap eggs over the Easter loaf: she holds hers still, he strikes, whose cracks has lost.

- Two Easters, one look: nothing here belongs to one church only. No crosses, no lambs, no
  chicks; the eggs are wax-resist patterns in old plant dyes (madder red, ochre, woad blue, green, black).
- The eggs are 1.12 of 13 cm: a hen's own size was lost from the path. Their places are settled
  before the flowers, the forest and the stones, which keep off them (`eggSpots`, `offLaid`). In
  spring the line of sight to the hare is kept free as well, 5 m of it (`offTheHare`): daffodils and a
  boulder stood before the nest.
- The two at the table: a fist has no fingers, so the egg sits in the middle of it, 9 cm before the
  wrist's bone, and looks out sideways at the other's, whichever way the arm comes; the arm is bent by the two bones'
  lengths (`reach`) to a meeting point both can get to, below their faces.
- Sound: Sumer is icumen in on the lute (`lute.mjs sumer`; England, mid-13th century, a round and the
  oldest piece in six parts that we know; its manuscript has a Latin Passion text under the English one
  about the cuckoo), a canon over its ground, 28.8 s, 338 KB; Christmas's distant peal, quieter, for the
  bells. They ring F, A flat, C and D flat, so the lute plays in D flat.
- Blackbirds before sunrise (freesound 341675 by squashy555, CC0: a dawn chorus "of mostly blackbirds",
  recorded in the UK in March at half past five, that is at Easter's time). `sound.birds`: a holiday's birds replace its
  season's. The first minutes are one bird near by, answered from afar; later a whole chorus sings, too much for a night.

Cost at 1080p on a desktop card, with the hare in sight: spring 81 calls / 4.1M tris, Easter 85 /
4.1M (low 898k); at the bridge 76 / 2.8M and 80 / 2.9M; at the door 70 and 74 / 2.1M. GPU 1.7–2.8 ms
against St Valentine's 1.7–2.7 in the same run, low tier 0.7–0.9. The other themes' frames did not
change (compared with the version before at one seed).

Found on the way, in every theme: a holiday's tune that stalled (not failed) took all the sound with it
and held the gate for 15 s: it gets 6 s now, then the usual tune comes (`load` in `audio/scene.ts`). And a replay
lost most of the mist: its banks go back to where they started (`updateMists`).

**April Fools'** (`claude/theme-april-fools`, 1 April only, laid over whatever is on: spring, or Easter itself in
2029; `look.upsideDown`, `sound.cuckoo`): "the world turned upside down", an old subject of popular prints and the
name of real English pubs. The visitor comes for the one on the WANTED poster, and tonight the hare runs the place.

- The walk: petals rise, the moon is a wheel of cheese with a slice half drawn out ("the moon is made of a greene
  cheese", Heywood 1546: what only a fool could be made to believe). By the track hangs a notice, WANTED: THE HUNTER, reward 3
  carrots (`scene/notice.ts`; hares, or rabbits, hunt the hunters in the margins of the Smithfield Decretals, painted in London about 1340),
  and the hare that put it up sits under it. It does not run into the dark as on other days but ahead of the visitor,
  down the track, over the bridge and round the tavern's corner (`trailHome` in `scene/hare.ts`).
- The owls say "cuckoo": in Scotland the day is "hunt the gowk", and a gowk is a cuckoo and a fool. The one on the
  bridge lives as a cuckoo would, in a clock on a post before it (`scene/clock.ts`): the doors fly open, she comes out
  with the call and goes back in; when the visitor is near she looks out again, sees who it is, and flies out towards
  them, about over the track and away over the tavern as on any night. The clock is modelled after Black Forest ones
  of the 1860s–80s in the shape of a house (`scripts/assets/clock.py`: vine leaves, turned columns, a crossbar with
  rosettes, bone numerals, fir cones for weights); its numerals run backwards and so does its hand. The lantern
  beside it is no light of its own, and the moon is behind: its light on the clock and on her is added in their
  shaders (`byLantern`), or she was black on black where she is first heard. Held upright a phone sees only what is near the track:
  there the clock stands closer and she leaves sooner. Tried before it: the owl head down from the rail, which read
  as a broken model, not as a joke. The call is made by code (`audio/cuckoo.ts`), two notes in the
  key of the day's tune, which is Sumer is icumen in: its ground sings "sing cuccu".
- The tavern: its sign upside down, over the door THE WORLD TURNED UPSIDE DOWN. In the hall a table stands laid on
  the ceiling, on planks across the tie beams, and a guest waves from it head down; the hare keeps the bar and the
  keeper drinks among the guests.
- The poster: the hare has tacked its own WANTED over the real one (`portal/falseSheet.ts`) and forgot the lower right
  corner. In the draught of the opening door the wind takes hold of it four times, higher each time, two of them in
  the flight already; then the sheet tears off its tacks and flies away past the camera, and the face the camera is
  flying into is Anton's. How the paper bends is a pure function (`portal/curl.ts`): it keeps its length and never goes
  through the post. The sheet is a mesh in a second, small WebGL canvas: the poster is DOM, and nothing of the scene's
  own canvas can be above it. Its picture is drawn from the real poster's measured boxes and styles, so the two fit to
  the pixel. The real name is clear of it a second or so before the page opens. Its face is the hare's model engraved
  like the portrait (`engrave.mjs --hare`, from `assets-src/portrait/hare.jpg`; only the far copy, 20 KB, on that day only).
- What the joke keeps off: no fake errors, nothing on the page itself, and the gate, the skip and the door work as on
  any day. On a phone held upright the moon is out of the frame, as it always is.

Cost against plain spring in the same run: 2–8 more calls on the walk (83 / 4.2M tris at the start, low 877k; most,
85 / 3.2M, before the bridge: the clock is five of them and 33k tris, 15k on low, 351 / 203 KB), 94 in the flight (89).
The poster's sheet on an emulated phone (390 × 844, processor ÷4): no frame of the flight over 34 ms in five runs; as a
second poster in the DOM, which it was first, it stalled the flight for 135–200 ms in one run of two. The other themes' frames did not change.

Found on the way, on every day: when the FPS guard gave the scene up, the page stayed at its opacity of .002, a black
screen; `land()` sets it now, whoever calls it (`tests/smoke.spec.ts`).

## Per theme (scene first)

| Theme | Scene | Sound |
|---|---|---|
| Autumn | rust and brown undergrowth, fallen leaves on the path, falling leaves, warmer mist | rustling leaves, rain, owls |
| Winter | snow on the ground, roofs and rocks (shader: whatever faces up turns white), falling snow, bare bushes, cold mist, more chimney smoke | wind, snow crunching underfoot, crackling fire |
| Christmas and New Year | garland on the facade, a wreath on the door, a tree in the yard, snow | distant bells, carols from the tavern |
| Valentine's Day | two trails of footprints, a thaw, petals, a heart on the gable, the animals in pairs | a lute, an owls' duet |
| Spring | cherries in bloom, daffodils, fresh green, petals, lantern posts | the brook, a nightingale, less of the night bed |
| April Fools' | the world upside down: a cheese moon, petals that rise, an owl in a cuckoo clock that runs backwards, the hare's two WANTED notices, a table on the ceiling | the owls say cuckoo, the round that sings "cuccu" |
| Easter | a rose dawn, the hare's nest, painted eggs along the walk and on a tree, the two who tap eggs | a round on the lute, distant bells, blackbirds before sunrise |
| Summer | today's look with fireflies | crickets, frogs |
| Midsummer / Kupala | bonfires, wreaths on the water, fireflies | fire, singing in the distance |
| Halloween | carved pumpkins on the porch and along the path, orange lanterns, bats across the moon | crows, a distant howl, the sign creaking |

Assets: CC0 packs (KayKit Halloween Bits for pumpkins, the kits already used), checked at
night in the scene before they go in. Garlands, snow, leaves: particles and shaders. Each
theme stays near today's budget (~60 draw calls walking, 85 at most so far), measured on both
tiers. Decor models load only for their theme (the animals' poses are in the shared file). Sound: CC0/CC-BY recordings from freesound like
the current ones — mono, denoised (hard rules 6, 9), levelled to the forest bed; each
theme's loop is `ambience` in `themes.ts` (optional: a missing file changes nothing), its own tune
`music` (St Valentine's, Easter and April Fools': played by code, not recorded). The
innkeeper's voice is not touched.

## Branches and release

`claude/theme-<name>` from `staging` → merged into `staging` (preview at
`preview/staging/`) → `staging` into `main` (the live site) through a pull request with
green CI. Each branch has its own preview at `preview/claude/theme-<name>/`.

| # | Branch | Ready by |
|---|---|---|
| 0 | `staging`, `claude/theme-core` (this) | — |
| 1 | `claude/theme-autumn` | now (autumn runs to 30 November) |
| 2 | `claude/theme-winter` | 1 December |
| 3 | `claude/theme-xmas` | 18 December |
| 4 | `claude/theme-valentine` | 7 February |
| 5 | `claude/theme-easter` (spring and Easter, one on the other) | 1 March, 21 March 2027 |
| 6 | `claude/theme-april-fools` | 1 April |
| 7 | `claude/theme-summer`, `claude/theme-midsummer` | 1 and 17 June |
| 8 | `claude/theme-halloween` | 24 October 2027 |
