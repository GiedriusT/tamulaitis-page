import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { resize, select } from './galleryState';
import { registerShortcuts } from './galleryShortcuts';
import { useGalleryFullscreen } from './useGalleryFullscreen';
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

  const { solo, enter, exit, exitButton, chooseSolo, idle } = useGalleryFullscreen(gallery);
  const fullscreen = solo !== null;

  const choose = useCallback((index: number) => {
    if (index >= visuals.length) return;
    setPaused(false);
    if (fullscreen) chooseSolo(index);
    else setSlots(previous => select(previous, index));
  }, [fullscreen, chooseSolo, visuals.length]);

  function triggerClip(event: React.PointerEvent<HTMLDivElement>) {
    // Accept every finger, including a second touch while the first is held.
    if (event.button !== 0) return;
    event.preventDefault();
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - left) * visuals.length / width);
    choose(Math.min(index, visuals.length - 1));
  }

  useEffect(() => {
    const root = gallery.current!;
    const stage = screens.current!;

    // Read the same container queries that lay out the server-rendered previews.
    function updateLayout() {
      if (fullscreen) return;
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
  }, [choose, fullscreen, visuals.length]);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPaused(motion.matches);
    update();
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, []);

  return (
    <div
      className={styles.gallery}
      ref={gallery}
      role="group"
      aria-label="Animated visuals"
      tabIndex={fullscreen ? -1 : undefined}
      data-fullscreen={fullscreen || undefined}
      data-idle={fullscreen && idle || undefined}
    >
      <div className={styles.screens} ref={screens} aria-live="polite">
        {(solo ?? slots).map((slot, position) => {
          const { index, replay } = slot;
          const visual = visuals[index];
          return (
            <div className={styles.screen} key={visual.src} data-slot="">
              <Preview visual={visual} />
              {(fullscreen || visible) && paused === false && <Animation src={visual.src} replay={replay} />}
              {!fullscreen && (
                <button
                  type="button"
                  className={styles.expand}
                  aria-label={`View ${visual.alt} fullscreen`}
                  title="Fullscreen · Switch with 1–9"
                  disabled={paused === null}
                  onClick={() => {
                    setPaused(false);
                    enter(slot, position);
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
                  </svg>
                </button>
              )}
            </div>
          );
        })}
      </div>
      {fullscreen && (
        <div
          aria-hidden="true"
          className={styles.triggerStrip}
          data-trigger-strip=""
          onPointerDown={triggerClip}
          onContextMenu={event => event.preventDefault()}
        />
      )}
      {fullscreen && (
        <button
          type="button"
          className={styles.exit}
          ref={exitButton}
          onClick={exit}
          aria-label="Exit fullscreen"
          title="Exit fullscreen (Esc)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </button>
      )}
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
