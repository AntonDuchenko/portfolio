import * as THREE from 'three';
import { Color, type Group } from 'three';
import { track, trackChapters } from './analytics';
import { listener, setOnSite } from './audio/engine';
import {
  loadAudio, resetAudio, resumeAndStart, sfxDoor, sfxFlap, sfxPaper, sfxStep, sfxWhoosh, updateAudio, voiceName
} from './audio/scene';
import { camera } from './camera/camera';
import { advance, placeCamera, stepDue, type TimelineHooks } from './camera/timeline';
import * as C from './config';
import { cfg, EYE, FOG_IN, FOG_OUT, GATE_Z, SPEED, STOP_AT, T_FLY, T_HOLD } from './config';
import { hangFalseSheet, moveFalseSheet } from './portal/falseSheet';
import { crossfade, layoutPane, maskDoor, posterCoversScreen, warmPage } from './portal/portal';
import { loadAnimals } from './scene/animals';
import { loadKits, loadThemeKits } from './scene/assets';
import { buildForest, updateForest, updateMists } from './scene/forest';
import { buildGround } from './scene/ground';
import { buildTurf, updateTurf } from './scene/turf';
import { buildUndergrowth } from './scene/undergrowth';
import { buildFireflies, updateFireflies } from './scene/fireflies';
import { buildLeaves, updateLeaves } from './scene/leaves';
import { buildWildlife, updateWildlife } from './scene/wildlife';
import { buildXmas, updateXmas } from './scene/xmas';
import { buildClock, offTheClock } from './scene/clock';
import { offTheHare } from './scene/hare';
import { buildHarvest } from './scene/harvest';
import { buildSweethearts } from './scene/sweethearts';
import { buildEaster, eggSpots } from './scene/easter';
import { buildFlowers, flowerClumps, offLaid } from './scene/flowers';
import { offTheTrail } from './scene/footprints';
import { buildShadows } from './scene/shadows';
import { buildShadowMaps } from './scene/shadowMaps';
import { buildFrost } from './scene/frost';
import { buildWayLights, clearOf, wayLightSpots } from './scene/waylights';
import { buildBrook, updateBrook } from './scene/brook';
import { dry } from './scene/brookShape';
import { addGlobalLights, LEGACY, setMoon, torch, updateFires, updateTorch, warmAmb } from './scene/lights';
import { buildSky, updateSky } from './scene/sky';
import { buildOwl, updateOwl } from './scene/owl';
import { buildPatrons, loadPatrons, updatePatrons } from './scene/patrons';
import { buildNotice } from './scene/notice';
import { buildPost, noticeGlow } from './scene/post';
import { fog, renderer, scene, time } from './scene/stage';
import { gradeBuildingKits, nightGrade } from './scene/grade';
import { mergeStatic } from './scene/merge';
import { batchSprites, updateSpriteBatches } from './scene/spriteBatch';
import { buildFacade, leaves, setDoor, sign, swingSign, updateSmoke } from './scene/tavern';
import { buildHall, revealHall } from './scene/hall';
import { updateHearth } from './scene/hearth';
import { buildTerrain, surfaceY } from './scene/terrain';
import { resetRun, state } from './state';
import { el } from './ui/dom';
import { inkHero } from './site/site';
import { look } from './theme/themes';
import { initSoundControls } from './ui/sound';
import { enterFullscreen, initFullscreen, leaveFullscreen } from './ui/fullscreen';
import { preloadNarrator, resetNarrator, startNarrator } from './site/narrator';
import { initTune, tuneEnabled } from './ui/tune';
import { buildSchedule, LINES, resetLines, setLine, updateLines } from './ui/voice';

/* ── build: procedural parts now, kit models once they are loaded ── */
el.scene.appendChild(renderer.domElement);
addGlobalLights();
buildSky();
buildTerrain();
initTune();
setMoon(1);
void hangFalseSheet();

// the poster's own light, in legacy units (was 2.2 × the old hall level 1.3)
const NOTICE_GLOW = 2.86;

/* ── landing, skip, replay ───────────────────────────────────────── */
const chrome = [el.scene, el.vignette, el.skip, ...(tuneEnabled ? [el.tune] : [])];
let withSound = false, replays = 0;

function land(via: 'scene' | 'fps_guard') {
  state.phase = 'done'; el.site.style.opacity = '1';   // also when the FPS guard gives up: the crossfade never ran
  document.body.classList.add('landed'); el.portal.style.clipPath = 'none';
  chrome.forEach(e => e.classList.add('hidden')); el.volume.classList.add('hidden'); el.fullscreen.classList.add('hidden');
  leaveFullscreen();                      // full screen is for the scene; the page reads in the window
  setLine(null); document.body.classList.remove('scene-locked');
  el.again.classList.add('on'); scrollTo(0, 0);
  inkHero();                              // skip lands without the crossfade
  setOnSite(true);                        // the visitor's mute choice applies from here
  startNarrator();
  track('landed', { via, replay: replays > 0 }); trackChapters();
}
// Skip shortens the walk only: the door and the flight into the poster always play.
el.skip.addEventListener('click', () => {
  if (state.phase !== 'walk') return;
  track('walk_skipped', { at_s: Math.round(state.t) });
  state.walked = state.walkLen; state.phase = 'hold'; state.pt = T_HOLD - .35;
  resetLines(); setLine(null); el.skip.classList.add('hidden');
});
el.again.addEventListener('click', () => {
  replays++; track('replay');
  document.body.classList.remove('landed'); el.portal.classList.remove('on');
  el.again.classList.remove('on');
  chrome.forEach(e => e.classList.remove('hidden')); el.volume.classList.toggle('hidden', !withSound);
  el.fullscreen.classList.toggle('hidden', !document.fullscreenEnabled);
  enterFullscreen();                      // the replay starts full screen, like the first run
  document.body.classList.add('scene-locked');
  resetRun();
  resetLines();
  resetAudio();
  resetNarrator();
  setOnSite(false);                       // the scene always plays with sound
  noticeGlow.intensity = 0; el.poster.style.opacity = '1'; warmPage(); el.pane.classList.remove('settled');
  setDoor(0); scrollTo(0, 0);
});

/* ── what the timeline's phases do to the page, the sound and the door ── */
const phases: TimelineHooks = {
  walk: updateLines,
  arrive() { el.skip.classList.add('hidden'); },
  open() { setLine(null); el.portal.classList.add('on'); sfxDoor(); track('door_opened'); },
  fly() { state.torchLeft = torch.position.clone(); sfxWhoosh(look.upsideDown ? .4 : .85); },   // 1 April: not over the paper
  land() { land('scene'); }
};

/* ── loop ────────────────────────────────────────────────────────── */
const fogC = new Color();
let room: Group | null = null;                        // what stands in the hall (hall.ts `inside`)
let last = 0;

/* FPS guard. Measures real frame time (before the dt clamp) in 2 s windows after a
   1.5 s warm-up. Below 28 fps it lowers the pixel ratio 25 % a step (down to 0.5);
   below 12 fps at the floor it gives up and shows the site. ?noguard turns it off
   (tests drive a virtual clock at 20 fps). */
const guard = { on: !new URLSearchParams(location.search).has('noguard'), time: 0, frames: 0, warm: 1.5 };
function fpsGuard(raw: number) {
  // skip hidden tabs and one-off stalls; a slow device still counts (its frames can
  // take over a second each — dropping those would disable the guard exactly there)
  if (!guard.on || raw <= 0 || raw > 5 || document.hidden) return;
  if (guard.warm > 0) { guard.warm -= raw; return; }
  guard.time += raw; guard.frames++;
  if (guard.time < 2) return;
  const fps = guard.frames / guard.time, pr = renderer.getPixelRatio();
  guard.time = 0; guard.frames = 0;
  if (fps >= 28) return;
  if (pr > .5) {
    const next = Math.max(.5, pr * .75);
    renderer.setPixelRatio(next); renderer.setSize(innerWidth, innerHeight);
    console.info(`fps ${fps.toFixed(1)}: pixel ratio ${pr.toFixed(2)} → ${next.toFixed(2)}`);
  } else if (fps < 12) {
    console.warn(`fps ${fps.toFixed(1)} at pixel ratio ${pr}: skipping to the site`);
    guard.on = false; land('fps_guard');
  }
}

let countFrame: ((seconds: number) => void) | undefined;
if (import.meta.env.DEV) void import('./ui/fps').then(m => { countFrame = m.fpsMeter(); });

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  const raw = (now - last) / 1000;
  const dt = Math.min(raw, .05); last = now; state.t += dt;
  countFrame?.(raw);
  if (state.phase === 'done') return;
  fpsGuard(raw);

  const pose = advance(dt, phases);
  if (!pose) return;
  const { camZ } = pose;
  const { inside, t } = state;
  setDoor(state.doorAngle);

  time.value = t;                                     // the shaders' clock (windows, wind, the hearth)
  nightGrade.value = 1 - inside;
  // fog and background shift from night blue to the warm interior
  fog.density = cfg.fog * (1 - inside) + .005 * inside;
  fogC.copy(FOG_OUT).lerp(FOG_IN, inside);
  fog.color.copy(fogC); renderer.setClearColor(fogC, 1);
  // all the way out inside: its cold fill has no shadows, it lit the hall through the roof like daylight
  setMoon(1 - inside);

  if (stepDue()) sfxStep();
  updateAudio(dt, camZ);
  placeCamera(pose);

  let hidden3d = false;
  if (state.phase === 'open' || state.phase === 'fly') {
    const sc = layoutPane();
    const stir = moveFalseSheet(state.phase === 'fly' ? T_FLY + state.pt : state.pt);
    if (stir >= 0) sfxFlap(stir);
    // the sheet covers the screen: the page takes over (once per run)
    if (crossfade(sc) && !state.handedOver) { state.handedOver = true; sfxPaper(); inkHero(); }
    if (camZ > GATE_Z + .3) maskDoor(state.doorAngle);
    else { el.portal.style.clipPath = 'none'; hidden3d = posterCoversScreen(); }
  }

  updateTorch(t, inside);
  updateFires(t, inside);
  noticeGlow.setLegacy(inside * NOTICE_GLOW);          // not tied to the hall: the poster hands over to the page
  // a low fill: the lanterns light the hall in pools (at .5 the walls read evenly lit)
  warmAmb.intensity = inside * cfg.hall * .12 * LEGACY;

  updateSky(t, inside);
  updateFireflies(t, inside);
  updateLeaves(t, camZ, inside);
  updateOwl(t, dt, camZ); updateWildlife(t, dt, camZ, inside);
  updateXmas(t, state.doorAngle > 0);
  updateMists(dt, t, camZ, inside);
  updateSmoke(dt);
  updateBrook(dt);
  swingSign(t);
  updateHearth(t, state.doorAngle > 0);
  updatePatrons(t, state.doorAngle);
  updateForest(camZ);
  updateTurf(camZ);
  if (room) revealHall(room, state.doorAngle);

  // the last ~second of the flight is all parchment: skip the 3D frame, it cannot show,
  // and the GPU is needed for the page fading in on top
  if (hidden3d) return;
  updateSpriteBatches();
  renderer.render(scene, camera);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (state.phase === 'open' || state.phase === 'fly') { camera.updateMatrixWorld(); layoutPane(); }
});

// A failure here surfaces on the enter button through the unhandledrejection handler in
// index.html (hard rule 8), so the chain is deliberately left without a catch.
const kits = loadKits();
void Promise.all([kits, loadAudio(), loadPatrons(kits), loadAnimals(kits), loadThemeKits(kits)]).then(async ([, bufs]) => {
  gradeBuildingKits();                                // the building's night colours, before anything is built
  // timeline inversion: the narration's length sets the walk's length
  const walkTime = buildSchedule(LINES.map((_, i) => bufs?.[voiceName(i)]?.duration ?? null));
  state.walkLen = SPEED * walkTime;
  state.startZ = STOP_AT + state.walkLen;
  // what is strewn along the walk keeps clear of winter's lanterns and the hare, and out of the brook
  const offHare = offTheHare(state.startZ), byHare = (x: number, z: number) => offTheTrail(x, z) && offHare(x, z) && offTheClock(x, z);
  const lamps = wayLightSpots(state.startZ), byLamps = clearOf(lamps);
  const onLand = (x: number, z: number) => byLamps(x, z) && dry(x, z, .3);
  const open = (x: number, z: number) => onLand(x, z) && byHare(x, z);
  const eggs = eggSpots(state.startZ, open), byEggs = offLaid(eggs, .3);
  const clumps = flowerClumps(state.startZ, (x, z) => open(x, z) && byEggs(x, z)), byLaid = offLaid([...eggs, ...clumps]);
  const free = (x: number, z: number) => byHare(x, z) && byLaid(x, z), clear = (x: number, z: number) => onLand(x, z) && free(x, z);
  buildForest(state.startZ, free);
  const boulders = buildGround(state.startZ, clear);
  const bushes = buildUndergrowth(state.startZ, clear);
  buildTurf(state.startZ, (x, z) => dry(x, z, .1));
  buildFireflies(state.startZ);
  buildLeaves();
  const front = buildFacade();
  const hall = buildHall();
  buildPost(hall);
  const people = buildPatrons(hall.inside, hall.ceiling);
  buildWayLights(front, lamps);
  buildBrook(front);                                  // the brook across the walk, its bridge and banks
  buildXmas(front);                                   // the holiday's dressing, outside and in
  buildHarvest(front, hall.inside);
  buildSweethearts(front, hall.inside, clumps);
  buildFlowers(clumps);                               // spring: daffodils by the track
  buildEaster(state.startZ, hall.inside, eggs);
  buildNotice(front, state.startZ);
  buildClock();
  buildOwl();                                         // who else is out tonight
  const barkeep = buildWildlife(state.startZ, bushes, boulders, hall.inside);
  buildFrost(front, state.startZ);                    // winter: icicles, snow banks
  buildShadows();                                     // every contact shadow added above, one draw call
  // static batching: one draw call per material for the building and its props
  const mf = mergeStatic(front, [...leaves.map(l => l.pivot), sign]), mh = mergeStatic(hall.tav), mi = mergeStatic(hall.inside, [...people, ...barkeep]);
  mergeStatic(sign);                                  // the swinging sign batched on its own pivot
  console.info(`merged meshes: facade ${mf.before} → ${mf.after}, hall ${mh.before} → ${mh.after}, inside ${mi.before} → ${mi.after}`);
  batchSprites(scene);                                // glow sprites: one draw call per kind
  // dev hook for the numeric checks (hard rules 1–4), stripped from production builds
  if (import.meta.env.DEV) Object.assign(window, { __tavern: { THREE, scene, camera, renderer, state, setDoor, C, listener, surfaceY } });
  camera.position.set(0, EYE, state.startZ); camera.updateMatrixWorld();
  buildShadowMaps(state.startZ, hall.inside);         // the moon's and the lamps' shadows, drawn once
  await renderer.compileAsync(scene, camera);         // all shaders side by side: one after another, the first frame took seconds
  // draw the first frame right away — it shows through the entry gate
  renderer.render(scene, camera);
  room = hall.inside; room.visible = false;           // drawn once above, so nothing is left to upload when the door opens
  warmPage();
  return bufs;
}).then(bufs => {
  el.enter.disabled = false;
  el.enter.textContent = bufs ? 'Take the trail' : 'Take the trail (no sound)';
  if (!bufs) document.querySelector('#gate .hint')?.classList.add('hidden');
  track('scene_ready', { sound: !!bufs, load_s: Math.round(performance.now() / 100) / 10 });
  el.enter.addEventListener('click', () => {
    track('trail_started', { sound: !!bufs });
    resumeAndStart(bufs);
    if (bufs) { initSoundControls(); withSound = true; }
    initFullscreen();
    enterFullscreen();                    // this click is the gesture the browser requires
    setTimeout(() => preloadNarrator(!!bufs), 4000);   // a few seconds into the walk
    el.gate.classList.add('off');
    setTimeout(() => el.gate.classList.add('hidden'), 950);
    last = performance.now();
    frame();
  }, { once: true });
});
