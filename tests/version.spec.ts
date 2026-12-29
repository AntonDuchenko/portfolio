import { expect, type Page, test } from '@playwright/test';

// An old page kept by a browser meets the files of a new deploy (index.html's head): the visitor
// is moved on to the live build and never sees the error; a real error is still shown (hard rule 8).

const URL = './?softgl&noguard&quality=low&seed=1';

/** Page loads so far, and everything the enter button has said on them. */
async function watch(page: Page) {
  const seen = { loads: 0, said: [] as string[] };
  page.on('request', r => { if (r.isNavigationRequest()) seen.loads++; });
  await page.exposeFunction('said', (text: string) => { seen.said.push(text); });
  await page.addInitScript(() => {
    let last = '';
    new MutationObserver(() => {
      const text = document.getElementById('enter')?.textContent ?? '';
      if (text !== last) { last = text; void (window as unknown as { said: (t: string) => void }).said(text); }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  return seen;
}

/** `file` is broken for the first page loaded, as a new deploy breaks an old page. The version's
 *  first answer is held back until the page has failed and asks again: the worst order. */
async function outdatedPage(page: Page, file: string, broken: { path: string } | { status: number }) {
  const seen = await watch(page);
  await page.route(file, r => seen.loads === 1 ? r.fulfill(broken) : r.continue());
  let asked = 0, askAgain = () => { /* set below */ };
  const failed = new Promise<void>(done => { askAgain = done; });
  await page.route('**/version.json*', async r => {
    if (++asked === 1) await failed; else askAgain();
    await r.fulfill({ json: { build: 'newer' } }).catch(() => { /* the page that asked is gone */ });
  });
  return seen;
}

for (const [what, file, broken] of [
  ['meets the new models', '**/models/low/forest.glb*', { path: 'public/models/patrons.glb' }],
  ['finds its code gone from the server', '**/assets/index-*.js', { status: 404 }]
] as const) {
  test(`an old page that ${what} moves on to the live build without showing an error`, async ({ page }) => {
    const seen = await outdatedPage(page, file, broken);
    await page.goto(URL);
    await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
    expect(seen.loads).toBe(2);
    expect(seen.said.join()).not.toContain('error');
    await expect(page).toHaveURL(/\?softgl=?&noguard=?&quality=low&seed=1$/);   // the ?v= is taken off again
  });
}

test('an error of the live build itself is shown, without a reload', async ({ page }) => {
  const seen = await watch(page);
  await page.route('**/version.json*', r => r.fulfill({ json: { build: 'newer' } }));
  await page.route('**/models/low/forest.glb*', r => r.fulfill({ path: 'public/models/patrons.glb' }));
  await page.goto(`${URL}&v=newer`);                 // where an old page would have been sent
  await expect(page.locator('#enter')).toContainText('error:', { timeout: 120_000 });
  expect(seen.loads).toBe(1);
});

// analytics loads scripts of its own, and ad blockers stop them: the live site said "error" for it
test('a blocked script of another site is not an error', async ({ page }) => {
  const seen = await watch(page);
  await page.route('https://blocked.example/**', r => r.abort());
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const script = document.createElement('script');
      script.src = 'https://blocked.example/analytics.js';
      document.head.append(script);
    });
  });
  await page.goto(URL);
  await expect(page.locator('#enter')).toBeEnabled({ timeout: 120_000 });
  expect(seen.said.join()).not.toContain('error');
});
