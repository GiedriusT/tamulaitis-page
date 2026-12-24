import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { resize, select } from './galleryState';
import { registerShortcuts } from './galleryShortcuts';
import styles from './ArticleGifGallery.module.scss';

type Visual = {
  src: string;
  alt: string;
  preview: string;
  width: number;
  height: number;
};

function Preview({ visual }: { visual: Visual }) {
  const { preview, alt, width, height } = visual;
  return <img src={preview} alt={alt} width={width} height={height} loading="lazy" />;
}

// Keep the bytes for the lifetime of the visible clip, across all retriggers.
function Animation({ src, replay }: { src: string; replay: number }) {
  const [blob, setBlob] = useState<Blob | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function download() {
      const response = await fetch(src, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error(`GIF request failed (${response.status})`);
      setBlob(await response.blob());
    }
    download().catch(error => {
      if (!controller.signal.aborted) console.warn('Using static preview for', src, error);
    });
    return () => controller.abort();
  }, [src]);

  return blob && <Playback key={replay} blob={blob} />;
}

// A fresh URL gives the decoder its own timeline, even for the same bytes.
function Playback({ blob }: { blob: Blob }) {
  const [src, setSrc] = useState<string>();
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const url = URL.createObjectURL(blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  return <img src={src} alt="" hidden={!ready} onLoad={() => setReady(true)} />;
}

export default function ArticleGifGallery({ visuals }: { visuals: Visual[] }) {
  const gallery = useRef<HTMLDivElement>(null);
  const screens = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(() => resize([], Math.min(3, visuals.length)));
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState<boolean | null>(null);

  const choose = useCallback((index: number) => {
    if (index >= visuals.length) return;
    setPaused(false);
    setSlots(previous => select(previous, index));
  }, [visuals.length]);

  useEffect(() => {
    const root = gallery.current!;
    const stage = screens.current!;

    // Read the same container queries that lay out the server-rendered previews.
    function updateLayout() {
      const count = Number(getComputedStyle(stage).getPropertyValue('--slot-count'));
      setSlots(previous => resize(previous, Math.min(count, visuals.length)));
    }
    updateLayout();
    const layout = new ResizeObserver(updateLayout);
    layout.observe(root);

    const visibility = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    visibility.observe(root);
    const unregister = registerShortcuts(root, choose);

    return () => {
      unregister();
      visibility.disconnect();
      layout.disconnect();
    };
  }, [choose, visuals.length]);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPaused(motion.matches);
    update();
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, []);

  return (
    <div className={styles.gallery} ref={gallery} role="group" aria-label="Animated visuals">
      <div className={styles.screens} ref={screens} aria-live="polite">
        {slots.map(({ index, replay }) => {
          const visual = visuals[index];
          return (
            <div className={styles.screen} key={visual.src} data-slot="">
              <Preview visual={visual} />
              {visible && paused === false && <Animation src={visual.src} replay={replay} />}
            </div>
          );
        })}
      </div>
      <div className={styles.thumbnails}>
        {visuals.map((visual, index) => (
          <button
            key={visual.src}
            type="button"
            disabled={paused === null}
            aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
            aria-pressed={slots.some(slot => slot.index === index)}
            onClick={() => choose(index)}
          >
            <Preview visual={visual} />
            {index < 9 && <span aria-hidden="true">{index + 1}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
