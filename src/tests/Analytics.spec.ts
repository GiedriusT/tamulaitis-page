import { test, expect, type Page } from '@playwright/test';
import { WHO_I_AM } from '../constants';

const MEASUREMENT_ID = 'G-WBHFV19M7R';
const ANALYTICS_HOSTS = /(^|\.)(googletagmanager\.com|google-analytics\.com|analytics\.google\.com)$/;

// Analytics requests are recorded and answered locally, so that tests never reach the real service
const mockAnalytics = async (page: Page) => {
  const requests: string[] = [];
  await page.route((url) => ANALYTICS_HOSTS.test(url.hostname), (route) => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'text/javascript', body: 'window.isMockedGtagLoaded = true;' });
  });
  return requests;
};

// Serves the locally built page as if it was hosted on the given origin
const openAtOrigin = async (page: Page, origin: string, baseURL: string) => {
  await page.route((url) => url.origin === origin, async (route) => {
    const { pathname, search } = new URL(route.request().url());
    // Separate request, because preview server rejects the original one with foreign host header
    const response = await page.request.get(`${baseURL}${pathname}${search}`);
    await route.fulfill({ response });
  });
  await page.goto(`${origin}/`);
  await expect(page.locator('h1')).toHaveText(WHO_I_AM);
};

const getDataLayer = (page: Page) => page.evaluate(() => {
  const { dataLayer } = window as unknown as { dataLayer?: IArguments[] };
  return dataLayer?.map((entry) => Array.from(entry).map(String));
});

test.describe('Google Analytics', () => {
  ['https://tamulaitis.lt', 'https://www.tamulaitis.lt'].forEach((origin) => {
    test(`is initialized on ${origin}`, async ({ page, baseURL }) => {
      const requests = await mockAnalytics(page);
      await openAtOrigin(page, origin, baseURL!);

      await expect.poll(() => page.evaluate(() => 'isMockedGtagLoaded' in window)).toBe(true);
      expect(requests).toEqual([`https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`]);
      expect(await getDataLayer(page)).toEqual([['js', expect.any(String)], ['config', MEASUREMENT_ID]]);
    });
  });

  [
    'http://127.0.0.1:4321',
    'http://192.168.1.50:4321',
    'https://staging.tamulaitis.lt',
    'https://tamulaitis.lt.example.com',
  ].forEach((origin) => {
    test(`is not loaded on ${origin}`, async ({ page, baseURL }) => {
      const requests = await mockAnalytics(page);
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await openAtOrigin(page, origin, baseURL!);

      expect(await getDataLayer(page)).toBeUndefined();
      expect(requests).toEqual([]);
      expect(errors).toEqual([]);
    });
  });

  ['/', '/project/dialrhea/', '/this-page-does-not-exist'].forEach((path) => {
    test(`is not loaded in local preview of ${path}`, async ({ page }) => {
      const requests = await mockAnalytics(page);
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await page.goto(path);

      expect(await getDataLayer(page)).toBeUndefined();
      expect(requests).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
});
