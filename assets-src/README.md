# Source assets

Raw material the build is made from. Kept in the repo, never shipped: Vite only publishes
`public/` and what `src/` imports, so nothing here reaches `dist/`.

- `kits/` — Quaternius CC0 packs (glTF exports only, see `.gitignore`):
  Stylized Nature, Medieval Village, Fantasy Props, Ultimate Animated Character Pack.
  Plus two rocks and the atlas from KayKit's Forest Nature Pack (CC0, Kay Lousberg,
  kaylousberg.itch.io/kaykit-forest — free tier; `License.txt` beside them). Stylized Nature and
  KayKit are not used any more: the plants and stones are ours (`flora/`).
  `npm run assets` (`scripts/assets/build.mjs`) packs them into `public/models/`; the Character pack gives
  the innkeeper on the page and the people in the hall (`scripts/assets/patrons.mjs`).
- `refined/` — geometry of the building's and furniture's models with the edges rounded, made
  from `kits/` by `scripts/assets/bevel.py` (Blender, headless; the command is in the file).
  The build takes the shape from here and the materials from the kit; it needs no Blender.
- `animals/` — the hare and the owl (and the sheet her feathers are cut from), made from code by
  `scripts/assets/hare.py` and `owl.py` (Blender, headless). `scripts/assets/animals.mjs` packs them.
- `flora/` — the forest, made from code (Blender, headless; the commands are in the files): the plants'
  sheet, the ground's tiles and the bark (`scripts/assets/flora_sheet.py`), the plants cut from the sheet
  (`flora.py`), the stones with their baked relief (`stones.py`). `scripts/assets/flora.mjs` packs them.
  Spring's cherries and daffodils and everything of Easter's (`spring.glb`, its sheet `spring*.png`)
  are made by `scripts/assets/spring.py` and packed by `spring.mjs`; 1 April's cuckoo clock (`clock.glb`, its wood
  `clock.png`) by `clock.py` and `clock.mjs`.
- `portrait/` — `hare.jpg`, the scene's own hare, a frame of the scene taken by hand (it has no generator): the face on 1 April's WANTED
  (`scripts/portrait/engrave.mjs assets-src/portrait/hare.jpg --hare`). The photo behind the real portrait is never here.
- `audio/` — the original CC recordings from freesound.org (`<id>__<author>__<name>`).
  Edited and denoised copies live in `public/audio/`. The 144 MB forest field recording
  (`410357__felixblume__*`) is not committed; its processed loop is `public/audio/forest.mp3`.
  Theme loops (`docs/themes.md`) come from freesound previews (`<id>__<author>__<name>.mp3`),
  e.g. `457318__stek59__*` → `public/audio/autumn.mp3`, `505999__dblover__*` →
  `public/audio/winter.mp3`, `611277__xkeril__*` → `public/audio/snow/step0–5.mp3`,
  `244517__cheeseheadburger__*` → `public/audio/xmas.mp3`, `363120__thewoodlandnomad__*` → `public/audio/brook.mp3`,
  `521035__smand__*` → `public/audio/nightingale.mp3`, `341675__squashy555__*` → `public/audio/blackbirds.mp3`.
  `public/audio/greensleeves.mp3` and `sumer.mp3` have no source here: `scripts/audio/lute.mjs` plays them.

The behavioural spec of the scene (the original prototype) is `docs/prototype/`.
