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
  await expect(gallery.getByRole('button')).toHaveCount(9);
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
