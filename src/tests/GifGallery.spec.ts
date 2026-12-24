import { expect, test, type Locator, type Page } from '@playwright/test';

async function openArticle(page: Page, width: number) {
  const requests: string[] = [];
  // Keep the first gallery below the fold even before the title image loads.
  await page.setViewportSize({ width, height: 460 });

  // Exercise image loading without repeatedly downloading the 45 MB of live clips.
  await page.route(/^https:/, route => route.abort());
  await page.route(/\/images\/mondayjazz\/.*\.gif$/, route => {
    const { pathname } = new URL(route.request().url());
    if (!pathname.endsWith('/mondayjazz-title.gif')) requests.push(pathname);
    if (pathname.endsWith('/qbert.gif')) return route.abort();
    return route.fulfill({ path: 'public/gif-previews/fulgeance-mondayjazz-logo.webp' });
  });

  await page.goto('/project/mondayjazz/');
  const galleries = page.getByRole('group', { name: 'Animated visuals' });
  await expect(galleries).toHaveCount(3);
  return { galleries, requests };
}

async function center(gallery: Locator) {
  await gallery.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await expect(gallery.getByRole('button').first()).toBeEnabled();
}

async function expectSlots(gallery: Locator, numbers: number[]) {
  const slots = gallery.locator('[data-slot]:visible img:first-child');
  await expect(slots).toHaveCount(numbers.length);
  for (const [position, number] of numbers.entries()) {
    const button = gallery.locator(`[aria-keyshortcuts="${number}"]`);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    const name = await button.locator('img').getAttribute('alt');
    await expect(slots.nth(position)).toHaveAttribute('alt', name!);
  }
  await expect(gallery.locator('[aria-pressed=true]')).toHaveCount(numbers.length);
}

test('loads only selected GIFs and rotates the oldest slot for clicks and shortcuts', async ({ page }) => {
  const { galleries, requests } = await openArticle(page, 1280);
  const first = galleries.first();
  await expect(first).not.toBeInViewport();
  for (const gallery of await galleries.all()) {
    await expect(gallery.locator('[aria-pressed]')).toHaveCount(9);
    await expectSlots(gallery, [1, 2, 3]);
  }
  expect(requests).toEqual([]);
  await center(first);
  await expect(first.locator('[data-slot] img + img:visible')).toHaveCount(3);
  expect(requests).toHaveLength(3);

  await first.locator('[aria-keyshortcuts="5"]').click();
  await expectSlots(first, [5, 2, 3]);
  await page.keyboard.press('2');
  await page.keyboard.press('9');
  await expectSlots(first, [5, 9, 3]);
  await page.keyboard.press('4');
  await page.keyboard.press('8');
  await expectSlots(first, [8, 9, 4]);

  await center(galleries.nth(1));
  await expect(first.locator('[data-slot] img + img')).toHaveCount(0);
  await page.keyboard.press('7');
  await expectSlots(galleries.nth(1), [7, 2, 3]);
  await center(first);
  await expectSlots(first, [8, 9, 4]);
  await expect(first.locator('[data-slot] img + img:visible')).toHaveCount(3);
});

test('one slot on mobile, two on tablet and newest selection survives resizing', async ({ page }) => {
  const { galleries, requests } = await openArticle(page, 390);
  const gallery = galleries.first();
  await center(gallery);
  await expectSlots(gallery, [1]);
  await expect(gallery.locator('[data-slot] img + img:visible')).toHaveCount(1);
  expect(requests).toHaveLength(1);
  await gallery.locator('[aria-keyshortcuts="5"]').click();
  await expectSlots(gallery, [5]);

  await page.setViewportSize({ width: 768, height: 800 });
  await center(gallery);
  await expectSlots(gallery, [5, 1]);
  await page.keyboard.press('8');
  await expectSlots(gallery, [5, 8]);
  await page.setViewportSize({ width: 390, height: 800 });
  await expectSlots(gallery, [8]);
});

test('respects reduced motion, ignores text entry and keeps previews on failure', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { galleries, requests } = await openArticle(page, 1280);
  const gallery = galleries.first();
  await center(gallery);
  await expect(gallery.locator('[aria-pressed]')).toHaveCount(9);
  expect(requests).toEqual([]);
  await page.keyboard.press('6');
  await expectSlots(gallery, [6, 2, 3]);
  await expect(gallery.locator('[data-slot] img + img')).toHaveCount(2);
  await expect(gallery.locator('[data-slot]').first().locator('img')).toBeVisible();

  await gallery.evaluate(element => element.appendChild(document.createElement('input')).focus());
  await page.keyboard.press('7');
  await expectSlots(gallery, [6, 2, 3]);
});

test('number keys affect only the closest gallery when two are visible', async ({ page }) => {
  const { galleries } = await openArticle(page, 1280);
  const first = galleries.first();
  const second = galleries.nth(1);
  const span = await galleries.evaluateAll(elements =>
    elements[1].getBoundingClientRect().bottom - elements[0].getBoundingClientRect().top
  );
  await page.setViewportSize({ width: 1280, height: Math.ceil(span) });
  await first.evaluate(element => window.scrollBy(0, element.getBoundingClientRect().top - 90));
  await expect(first).toBeInViewport();
  await expect(second).toBeInViewport();
  await expect(second.getByRole('button').first()).toBeEnabled();
  await page.keyboard.press('8');
  await expectSlots(first, [8, 2, 3]);
  await expectSlots(second, [1, 2, 3]);

  await page.evaluate(() => window.scrollBy(0, 180));
  await expect(first).toBeInViewport();
  await page.keyboard.press('9');
  await expectSlots(first, [8, 2, 3]);
  await expectSlots(second, [9, 2, 3]);
});

test('retriggering restarts only the chosen clip without fetching it again or advancing rotation', async ({ page }) => {
  const { galleries, requests } = await openArticle(page, 1280);
  const gallery = galleries.first();
  await center(gallery);
  const clips = gallery.locator('[data-slot] img + img:visible');
  await expect(clips).toHaveCount(3);
  const sources = () => clips.evaluateAll(images => images.map(image => (image as HTMLImageElement).src));
  const initial = await sources();
  const second = gallery.locator('[data-slot]').nth(1).locator('img + img:visible');
  await expect(second).toHaveAttribute('src', /^blob:/);

  await page.keyboard.down('2');
  await expect.poll(sources).toEqual([initial[0], expect.not.stringContaining(initial[1]), initial[2]]);
  const triggered = await sources();
  await page.keyboard.down('2');
  await page.keyboard.up('2');
  expect(await sources()).toEqual(triggered);

  await gallery.locator('[aria-keyshortcuts="2"]').click();
  await expect.poll(sources).toEqual([initial[0], expect.not.stringContaining(triggered[1]), initial[2]]);
  expect(requests).toHaveLength(3);
  await expectSlots(gallery, [1, 2, 3]);

  await page.keyboard.press('5');
  await expectSlots(gallery, [5, 2, 3]);
  await page.keyboard.press('6');
  await expectSlots(gallery, [5, 6, 3]);
});

test('fullscreen isolates a clip, supports retriggers and restores the original rotation', async ({ page, browserName }) => {
  const { galleries } = await openArticle(page, 1280);
  const gallery = galleries.first();
  await center(gallery);
  await page.keyboard.press('5');
  await expectSlots(gallery, [5, 2, 3]);

  const expand = gallery.getByRole('button', { name: /Rotating Akai fullscreen/ });
  await expand.click();
  const exit = gallery.getByRole('button', { name: 'Exit fullscreen' });
  await expect(exit).toBeVisible();
  if (browserName === 'chromium') {
    await expect.poll(() => gallery.evaluate(root => document.fullscreenElement === root)).toBe(true);
  }
  await expect(gallery.locator('[data-slot]')).toHaveCount(1);
  await expect(gallery.locator('[aria-pressed]:visible')).toHaveCount(0);
  const preview = gallery.locator('[data-slot] img:first-child');
  await expect(preview).toHaveAttribute('alt', /Rotating Akai/);
  const clip = gallery.locator('[data-slot] img + img:visible');
  await expect(clip).toHaveCount(1);
  await expect.poll(() => clip.evaluate(img => {
    const rect = img.getBoundingClientRect();
    return rect.width === innerWidth && rect.height === innerHeight;
  })).toBe(true);

  await page.keyboard.press('9');
  await expect(preview).toHaveAttribute('alt', /Only Squares/);
  await expect(clip).toHaveAttribute('src', /^blob:/);
  const original = await clip.getAttribute('src');
  await page.keyboard.press('9');
  await expect.poll(() => clip.getAttribute('src')).not.toBe(original);
  await expect(exit).toHaveCSS('opacity', '0');
  await page.mouse.move(20, 20);
  await expect(exit).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(exit).toHaveCount(0);
  await expectSlots(gallery, [5, 2, 3]);
  await page.keyboard.press('7');
  await expectSlots(gallery, [5, 7, 3]);
});

test('fullscreen falls back to filling the window when native fullscreen is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }));
  const { galleries } = await openArticle(page, 390);
  const gallery = galleries.first();
  await center(gallery);
  await gallery.getByRole('button', { name: /fullscreen/ }).click();
  await expect(gallery).toHaveCSS('position', 'fixed');
  await page.keyboard.press('4');
  await expect(gallery.locator('[data-slot] img:first-child')).toHaveAttribute('alt', /Surreal/);
  await gallery.getByRole('button', { name: 'Exit fullscreen' }).click();
  await expectSlots(gallery, [1]);
});

test('fullscreen triggers on mouse down only inside the bottom 30%', async ({ page }) => {
  const { galleries } = await openArticle(page, 1280);
  const gallery = galleries.first();
  await center(gallery);
  await gallery.getByRole('button', { name: /Rotating Akai fullscreen/ }).click();
  const preview = gallery.locator('[data-slot] img:first-child');
  await expect(preview).toHaveAttribute('alt', /Rotating Akai/);
  const { width, height } = await gallery.evaluate(root => root.getBoundingClientRect().toJSON());

  await page.mouse.click(1, Math.floor(height * 0.7) - 1);
  await page.mouse.click(1, height - 1, { button: 'right' });
  await expect(preview).toHaveAttribute('alt', /Rotating Akai/);
  await page.mouse.move(width - 1, Math.ceil(height * 0.7));
  await page.mouse.down();
  await expect(preview).toHaveAttribute('alt', /Only Squares/);
  await page.mouse.move(1, height - 1);
  await page.mouse.up();
  await expect(preview).toHaveAttribute('alt', /Only Squares/);
  await page.mouse.click(1, height - 1);
  await expect(preview).toHaveAttribute('alt', /Mondayjazz Logo/);
});

test.describe('fullscreen touch triggers', () => {
  test.use({ hasTouch: true });

  test('maps taps in both orientations, retriggers and accepts a second finger', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }));
    const { galleries, requests } = await openArticle(page, 390);
    const gallery = galleries.first();
    await center(gallery);
    await gallery.getByRole('button', { name: /fullscreen/ }).tap();
    const exit = gallery.getByRole('button', { name: 'Exit fullscreen' });
    await expect(exit).toHaveCSS('opacity', '0');
    const preview = gallery.locator('[data-slot] img:first-child');
    const clip = gallery.locator('[data-slot] img + img:visible');

    await page.touchscreen.tap(195, 400);
    await expect(preview).toHaveAttribute('alt', /Popart/);
    await expect(clip).toHaveAttribute('src', /^blob:/);
    const original = await clip.getAttribute('src');
    const downloads = requests.length;
    await page.touchscreen.tap(195, 400);
    await expect.poll(() => clip.getAttribute('src')).not.toBe(original);
    expect(requests).toHaveLength(downloads);
    await expect(exit).toHaveCSS('opacity', '0');

    await page.setViewportSize({ width: 900, height: 390 });
    await page.touchscreen.tap(799, 330);
    await expect(preview).toHaveAttribute('alt', /Rubiks Cube/);
    await page.touchscreen.tap(800, 330);
    await expect(preview).toHaveAttribute('alt', /Only Squares/);

    await gallery.locator('[data-trigger-strip]').dispatchEvent('pointerdown', {
      pointerType: 'touch', pointerId: 2, isPrimary: false, button: 0, clientX: 350, clientY: 330,
    });
    await expect(preview).toHaveAttribute('alt', /Surreal/);
    await page.touchscreen.tap(450, 100);
    await expect(exit).toHaveCSS('opacity', '1');
    await exit.tap();
    await expectSlots(gallery, [1, 2, 3]);
  });
});
