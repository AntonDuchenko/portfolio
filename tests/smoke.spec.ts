import { expect, type Page, test } from '@playwright/test';
import { collectErrors, step, virtualClock } from './helpers';

// Everything the visitor can hit on the way in: the gate, the scene up to the page and
// the files the page links to. The fallback without WebGL is in no-webgl.spec.ts.

test('gate explains the scene and becomes enterable', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('./?softgl&noguard&quality=low&seed=1');
  await expect(page.locator('#gate h2')).toHaveText('Anton Duchenko');
  await expect(page.locator('#gate .what')).toContainText('skip the walk');
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  await expect(page.locator('#enter')).toHaveText(/^Take the trail( \(no sound\))?$/);
  expect(errors()).toEqual([]);
});

test('the scene opens without its people, its animals and the holiday\'s models', async ({ page }) => {
  await page.route(/\/(patrons|animals|spring|easter|clock)\.glb/, route => route.abort());
  await page.goto('./?softgl&noguard&quality=low&seed=1&date=2027-03-24&fools=1');
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  await expect(page.locator('#enter')).toHaveText(/^Take the trail( \(no sound\))?$/);
});

// the holidays' dressing is built from the kits, the sheet and its own shaders: none may keep the gate shut
for (const { holiday, date, own } of [
  { holiday: 'valentine', date: '2027-02-10', own: [/greensleeves\.mp3/] },
  { holiday: 'easter', date: '2027-03-24', own: [/sumer\.mp3/, /low\/spring\.glb/, /low\/easter\.glb/] }   // over spring, its blossom too
]) {
  test(`the scene opens at ${holiday}`, async ({ page }) => {
    const errors = collectErrors(page);
    await virtualClock(page);
    const files = own.map(file => page.waitForRequest(file));   // asked for, not answered: on a busy machine the sound gives up on a slow one
    await page.goto(`./?softgl&noguard&quality=low&seed=1&date=${date}`);
    await expect(page.locator('html')).toHaveAttribute('data-holiday', holiday);
    await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
    await expect(page.locator('#enter')).toHaveText(/^Take the trail( \(no sound\))?$/);
    await Promise.all(files);                         // its own tune and models are there too
    await page.locator('#enter').click();
    await step(page, 20);                             // what moves runs only now: the pairs, the turf
    expect(errors()).toEqual([]);
  });
}

// neither a model that never comes nor a holiday's tune that is missing keeps a visitor at the gate, or from the sound
test('what the scene can do without does not hold it up', async ({ page }) => {
  await virtualClock(page);
  await page.route(/(animals|patrons)\.glb/, () => { /* never answered */ });
  await page.route(/greensleeves\.mp3/, () => { /* never answered */ });
  const usual = page.waitForResponse(/\/music\.mp3/);
  await page.goto('./?softgl&noguard&quality=low&seed=1&date=2027-02-10');
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  expect((await usual).ok()).toBe(true);              // the tavern's own tune instead
  await page.locator('#enter').click();
  await step(page, 2);
  await expect(page.locator('#gate')).toBeHidden();
});

test('the scene hands over to the page', async ({ page }) => {
  const errors = collectErrors(page);
  await virtualClock(page);
  await page.goto('./?softgl&noguard&quality=low&seed=1&date=2027-07-10');   // on 1 April itself the joke would be there
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  await page.locator('#enter').click();
  await step(page, 20);                               // a second of the walk
  await expect(page.locator('#skip')).toBeVisible();
  // entered with sound: the sound control is up; the slider remembers its level, the
  // speaker mutes and unmutes
  await expect(page.locator('#volume')).toBeVisible();
  await page.locator('#volume input').fill('30');
  expect(await page.evaluate(() => localStorage.getItem('tavern:volume'))).toBe('0.3');
  await page.locator('#volume .mute').click();
  await expect(page.locator('#volume .mute')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#volume .mute').click();
  await expect(page.locator('#volume .mute')).toHaveAttribute('aria-pressed', 'false');
  // full screen: started by the enter click; the corner button leaves and re-enters it
  const fullscreen = () => page.evaluate(() => !!document.fullscreenElement);
  await expect.poll(fullscreen).toBe(true);
  await expect(page.locator('#fullscreen')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#fullscreen').click();
  await expect.poll(fullscreen).toBe(false);
  await page.locator('#fullscreen').click();
  await expect.poll(fullscreen).toBe(true);
  await page.locator('#skip').click();                // в†’ hold, door, flight
  // skip shortens the walk only: it is gone for the door and the flight
  await expect(page.locator('#skip')).toBeHidden();

  // the door opens: the poster layer shows, clipped to the doorway
  let clipped = false, landed = false;
  for (let i = 0; i < 40 && !landed; i++) {
    await step(page, 10);
    clipped ||= await page.evaluate(() => {
      const c = document.getElementById('portal')!.style.clipPath;
      return c.startsWith('polygon') && !c.startsWith('polygon(0 0,0 0');   // a real doorway, not the empty mask
    });
    landed = await page.evaluate(() => document.body.classList.contains('landed'));
  }
  expect(clipped, 'door mask was applied').toBe(true);
  expect(landed, 'landed on the page within 20 s of scene time').toBe(true);
  await expect(page.locator('#falseSheet'), 'the joke is for 1 April').toHaveCount(0);

  await expect(page.locator('#site')).toHaveCSS('opacity', '1');
  await expect(page.locator('#scene')).toBeHidden();
  await expect(page.locator('#intro [data-ink]')).toHaveClass(/is-in/);
  await expect(page.locator('.narrator')).toBeVisible();
  await expect(page.locator('#again')).toBeVisible();
  await expect(page.locator('#volume')).toBeHidden();
  await expect(page.locator('#fullscreen')).toBeHidden();
  // the nav has the same control, in step with the scene's (set to 30 above); the slider
  // shows from 761 px, phones get the speaker only
  await page.setViewportSize({ width: 1280, height: 720 });
  const nav = page.locator('#sound');
  await expect(nav).toBeVisible();
  await expect(nav.locator('input')).toHaveValue('30');
  await nav.locator('.mute').click();
  await expect(nav.locator('.mute')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('tavern:muted'))).toBe('1');
  await nav.locator('input').fill('55');                  // moving the slider unmutes
  await expect(nav.locator('.mute')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('tavern:volume'))).toBe('0.55');
  await expect.poll(fullscreen, { message: 'the page reads in the normal window' }).toBe(false);
  // "Back to the tavern" (bottom left) steps aside while a row of buttons passes under it;
  // the pointer moves ask headless Chrome for the frame the observer needs. The epilogue's
  // row, deep in the page, can always be scrolled into its lane; the hero's could not on CI
  // (fallback fonts: a short hero, its row above the lane at the top of the page)
  const rowAt = (fromBottom: number) => page.evaluate(b => {
    const r = document.querySelector('#contact .seals')!.getBoundingClientRect();
    scrollBy({ top: r.top - (innerHeight - b), behavior: 'instant' });
  }, fromBottom);
  let x = 0;
  const again = async () => {
    await page.mouse.move(300 + (x ^= 1), 300);
    return page.locator('#again').getAttribute('class');
  };
  await rowAt(40);
  await expect.poll(again).toMatch(/tucked/);
  await rowAt(360);
  await expect.poll(again).not.toMatch(/tucked/);
  expect(errors()).toEqual([]);
});

/** Steps the scene until it lands on the page (the flight takes ~8 s of scene time). */
async function flyToPage(page: Page) {
  for (let i = 0; i < 40; i++) {
    await step(page, 10);
    if (await page.evaluate(() => document.body.classList.contains('landed'))) return;
  }
  throw new Error('did not land within 20 s of scene time');
}

/* The innkeeper starts from an IntersectionObserver, whose callbacks run only on a real
   rendering frame. Headless Chrome with software WebGL draws them rarely once the page is
   still (measured 3вЂ“9 s here, over 30 s on CI); a pointer move asks for one (0.24 s). */
async function innkeeperSpeaks(page: Page) {
  let x = 0;
  await expect.poll(async () => {
    await page.mouse.move(100 + (x ^= 1), 100);
    return page.locator('.narrator').getAttribute('class');
  }, { timeout: 30_000 }).toMatch(/open/);
}

test('replaying the scene silences the innkeeper until the next landing', async ({ page }) => {
  const errors = collectErrors(page);
  await virtualClock(page);
  // ?noavatar: under swiftshader the avatar's shader compile blocks the page for 30 s+
  // Easter: with the door open two in the hall tap eggs, and start over; and 1 April over it, all that runs away
  await page.goto('./?softgl&noguard&noavatar&quality=low&seed=1&date=2027-03-24&fools=1');
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  await page.locator('#enter').click();
  await step(page, 20);
  await page.locator('#skip').click();                // the door and the flight still play
  await flyToPage(page);
  await innkeeperSpeaks(page);                        // the intro line

  await page.locator('#again').click();               // back to the scene, full screen again
  await expect(page.locator('.narrator')).toBeHidden();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  for (let i = 0; i < 6; i++) {                        // three seconds of the walk
    await step(page, 10);
    await expect(page.locator('.narrator')).toBeHidden();
    await expect(page.locator('.narrator')).not.toHaveClass(/open/);
  }

  await expect(page.locator('#skip')).toBeVisible();   // back for the new walk
  await page.locator('#skip').click();
  await flyToPage(page);
  await expect(page.locator('.narrator')).toBeVisible();
  await innkeeperSpeaks(page);                        // tells the tale again
  expect(errors()).toEqual([]);
});

test('on 1 April the hare\'s notice hangs over the real one and is off it before the page opens', async ({ page }) => {
  const errors = collectErrors(page);
  await virtualClock(page);
  const files = [/sumer\.mp3/, /portrait-hare\.webp/, /low\/clock\.glb/].map(file => page.waitForRequest(file));
  await page.goto('./?softgl&noguard&noavatar&quality=low&seed=1&date=2027-04-01');
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  await expect(page.locator('#enter')).toHaveText(/^Take the trail( \(no sound\))?$/);
  await Promise.all(files);
  await page.locator('#enter').click();
  await step(page, 20);

  const sheet = page.locator('#falseSheet');
  await page.locator('#skip').click();
  for (let i = 0; i < 20 && !await page.evaluate(() => document.getElementById('portal')!.classList.contains('on')); i++) await step(page, 10);
  await step(page, 2);
  await expect(sheet).toBeVisible();
  // s of the real one alone, before the page shows through
  const alone = await page.evaluate(() => {
    const { __step: tick } = window as unknown as { __step: (n: number) => void }, site = document.getElementById('site')!, notice = document.getElementById('falseSheet')!;
    const frames = (until: () => boolean) => { let n = 0; while (!until() && n < 200) { tick(1); n++; } return n; };
    return frames(() => notice.style.display === 'none') < 200 ? frames(() => +site.style.opacity >= .1) / 20 : -1;
  });
  expect(alone).toBeGreaterThan(.6);
  await expect(page.locator('#poster .name')).toHaveText('Anton Duchenko');
  await flyToPage(page);
  await expect(sheet).toBeHidden();
  expect(errors()).toEqual([]);
});

// the page's opacity came with the crossfade alone: a visitor the guard let off the scene stood before a black page
test('a device too slow for the scene gets the page', async ({ page }) => {
  await virtualClock(page);
  await page.goto('./?softgl&noavatar&quality=low&seed=1');
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  await page.locator('#enter').click();
  const landed = await page.evaluate(() => {
    const w = window as unknown as { __step: (n: number, ms?: number) => void };
    for (let i = 0; i < 200 && !document.body.classList.contains('landed'); i++) w.__step(1, 250);   // 4 fps
    return document.body.classList.contains('landed');
  });
  expect(landed).toBe(true);
  await expect(page.locator('#site')).toHaveCSS('opacity', '1');
});

test('linked files exist', async ({ request }) => {
  for (const [path, type] of [
    ['Anton-Duchenko-CV.pdf', 'application/pdf'], ['og.jpg', 'image/jpeg'], ['portrait.webp', 'image/webp'], ['portrait-far.webp', 'image/webp'], ['portrait-hare.webp', 'image/webp'],
    ['icon.svg', 'image/svg+xml'], ['apple-touch-icon.png', 'image/png'], ['sitemap.xml', 'xml'],
    ['models/forest.glb', ''], ['models/low/forest.glb', ''], ['models/narrator.glb', ''],
    ['models/low/spring.glb', ''], ['models/low/easter.glb', ''], ['models/low/clock.glb', ''], ['audio/greensleeves.mp3', ''], ['audio/sumer.mp3', ''],
    ['audio/forest.mp3', ''], ['audio/nightingale.mp3', ''], ['audio/blackbirds.mp3', ''], ['audio/voice/line0.mp3', ''], ['audio/narrator/intro.mp3', '']
  ]) {
    const r = await request.get(path);
    expect(r.status(), path).toBe(200);
    if (type) expect(r.headers()['content-type'], path).toContain(type);
  }
});

test('the theme follows ?date and the overrides', async ({ page }) => {
  await page.goto('./?date=2026-12-24');
  await expect(page.locator('html')).toHaveAttribute('data-season', 'winter');
  await expect(page.locator('html')).toHaveAttribute('data-holiday', 'xmas');
  await page.goto('./?date=2026-12-24&season=summer&holiday=none&fools=1');
  await expect(page.locator('html')).toHaveAttribute('data-season', 'summer');
  await expect(page.locator('html')).toHaveAttribute('data-holiday', 'none');
  await expect(page.locator('html')).toHaveAttribute('data-fools', 'true');
});
