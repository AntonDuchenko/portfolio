# Source assets

Raw material the build is made from. Kept in the repo, never shipped: Vite only publishes
`public/` and what `src/` imports, so nothing here reaches `dist/`.

- `kits/` — Quaternius CC0 packs (glTF exports only, see `.gitignore`):
  Stylized Nature, Medieval Village, Fantasy Props, Ultimate Animated Character Pack.
  Plus two rocks and the atlas from KayKit's Forest Nature Pack (CC0, Kay Lousberg,
  kaylousberg.itch.io/kaykit-forest — free tier; `License.txt` beside them), not used any
  more: the stones are made in the scene (`src/scene/rocks.ts`).
  `npm run assets` (`scripts/assets/build.mjs`) packs them into `public/models/`; the Character pack gives
  the innkeeper on the page and the people in the hall (`scripts/assets/patrons.mjs`).
- `refined/` — geometry of the building's and furniture's models with the edges rounded, made
  from `kits/` by `scripts/assets/bevel.py` (Blender, headless; the command is in the file).
  The build takes the shape from here and the materials from the kit; it needs no Blender.
- `animals/` — the hare and the owl (and the sheet her feathers are cut from), made from code by
  `scripts/assets/hare.py` and `owl.py` (Blender, headless). `scripts/assets/animals.mjs` packs them.
- `audio/` — the original CC recordings from freesound.org (`<id>__<author>__<name>`).
  Edited and denoised copies live in `public/audio/`. The 144 MB forest field recording
  (`410357__felixblume__*`) is not committed; its processed loop is `public/audio/forest.mp3`.
  Theme loops (`docs/themes.md`) come from freesound previews (`<id>__<author>__<name>.mp3`),
  e.g. `457318__stek59__*` → `public/audio/autumn.mp3`, `505999__dblover__*` →
  `public/audio/winter.mp3`, `611277__xkeril__*` → `public/audio/snow/step0–5.mp3`,
  `244517__cheeseheadburger__*` → `public/audio/xmas.mp3`, `363120__thewoodlandnomad__*` → `public/audio/brook.mp3`.

The behavioural spec of the scene (the original prototype) is `docs/prototype/`.
