import { test, expect } from '@playwright/test';
import { getTranslations } from '../i18n/utils';
import { GEN_ART_URL, MY_NAME, SHIL_QUEST_STORE_URL, SHIL_STEAM_URL } from '../constants';

const t = getTranslations();

test.describe('Index page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('has my name in the title', async ({ page }) => {
    await expect(page).toHaveTitle(new RegExp(MY_NAME));
  });

  test('header contact button is in viewport', async ({ page }) => {
    const contactMeButton = page.locator('header').getByRole('link', { name: t('contactButton.text') });
    await expect(contactMeButton).toBeInViewport();
  });

  test('featured project is in viewport', async ({ page }) => {
    const featuredSection = page.locator('section', { has: page.getByText(t('featuredProject.title'), { exact: true }) });

    await expect(featuredSection.getByRole('img', { name: 'Shil' })).toBeInViewport();
  });

  test('featured project has tagline and store links', async ({ page }) => {
    await expect(page.getByText(t('featuredProject.tagline'))).toBeInViewport();

    const steamLink = page.getByRole('link', { name: `${t('featuredProject.wishlistOn')} Steam` });
    await expect(steamLink).toBeInViewport();
    await expect(steamLink).toHaveAttribute('href', SHIL_STEAM_URL);

    const questLink = page.getByRole('link', { name: `${t('featuredProject.buyOn')} Quest Store` });
    await expect(questLink).toBeInViewport();
    await expect(questLink).toHaveAttribute('href', SHIL_QUEST_STORE_URL);
  });

  test('featured project logo grows and tilts towards the mouse', async ({ page }) => {
    const logo = page.getByRole('img', { name: 'Shil', exact: true });
    const getTilt = () => logo.evaluate((element) => ['--tilt-x', '--tilt-y'].map((name) => parseFloat(element.style.getPropertyValue(name))));
    const getWidth = async () => (await logo.boundingBox())!.width;
    const { x, y, width, height } = (await logo.boundingBox())!;

    // Bottom right corner of the logo; retried because the component may not be hydrated yet
    await expect(async () => {
      await page.mouse.move(0, 0);
      await page.mouse.move(x + width, y + height);
      const [tiltX, tiltY] = await getTilt();
      expect(tiltX).toBeLessThan(0);
      expect(tiltY).toBeGreaterThan(0);
    }).toPass();
    await expect.poll(getWidth).toBeGreaterThan(width * 1.05);

    await page.mouse.move(0, 0);
    await expect.poll(getTilt).toEqual([0, 0]);
    await expect.poll(async () => Math.round(await getWidth())).toBe(Math.round(width));
  });

  test('projects section and first project are visible', async ({ page }) => {
    const projectsSection = page.locator('section', { has: page.getByText(t('projectList.title'), { exact: true }) });

    await expect(projectsSection).toBeVisible();

    const firstprojectLink = projectsSection.locator('a').first();
    await expect(firstprojectLink).toBeVisible();
  });

  test('generative art banner is placed after the first six projects and has a sketch', async ({ page }) => {
    const banner = page.getByRole('link', { name: t('genArtBanner.title') });
    await expect(banner).toHaveAttribute('href', GEN_ART_URL);
    await expect(banner).toHaveAttribute('target', '_blank');
    expect(await banner.evaluate((element) => [...element.parentElement!.children].indexOf(element))).toBe(6);

    await banner.scrollIntoViewIfNeeded();
    const hasDrawing = () => banner.locator('canvas').evaluate((canvas: HTMLCanvasElement) => (
      canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value > 0)
    ));
    await expect.poll(hasDrawing).toBe(true);
  });

  test('footer has a sketch in the background', async ({ page }) => {
    const footer = page.locator('footer');
    await footer.scrollIntoViewIfNeeded();
    const hasDrawing = () => footer.locator('canvas').evaluate((canvas: HTMLCanvasElement) => (
      canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value > 0)
    ));
    await expect.poll(hasDrawing).toBe(true);
    await expect(footer.getByRole('link', { name: 'LinkedIn' })).toBeVisible();

    // Photo is replaced with the one drawn by the sketch, but stays there for screen readers
    await expect(footer.locator('[data-river-drawn]')).toHaveCount(1);
    await expect(footer.getByRole('img', { name: MY_NAME })).toHaveCSS('opacity', '0');
  });
});
