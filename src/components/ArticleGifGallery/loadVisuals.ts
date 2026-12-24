import { readFile } from 'node:fs/promises';
import { imageMetadata } from 'astro/assets/utils';
import { gifPreviewName } from '../../utils/gifPreview.js';
import { SITE_URL } from '../../constants';

type Image = { src: string; alt: string };

async function loadPreview({ src, alt }: Image) {
  if (!/\.gif$/i.test(src)) throw new Error(`Expected a GIF in #gif-gallery, received ${src}`);
  const preview = `/gif-previews/${gifPreviewName(src, alt)}.webp`;
  const data = await readFile(`public${preview}`).catch(() => {
    throw new Error(`Missing ${preview} for ${src}. Run npm run gif-to-webp before building.`);
  });
  const { width, height } = await imageMetadata(data);
  const url = new URL(src, SITE_URL);
  return { src: url.origin === SITE_URL ? url.pathname : src, alt, preview, width, height };
}

export async function loadVisuals(images: Image[]) {
  const visuals = await Promise.all(images.map(loadPreview));
  if (new Set(visuals.map(item => item.preview)).size !== visuals.length) {
    throw new Error('Each GIF in a gallery needs a distinct preview name. Check image alt text.');
  }
  return visuals;
}
