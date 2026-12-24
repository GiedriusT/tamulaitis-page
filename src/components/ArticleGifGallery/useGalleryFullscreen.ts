import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { select, type Slot } from './galleryState';

// Fullscreen has its own one-slot rotation. Entering and leaving never edits
// the article's lineup, even if the browser changes the viewport dimensions.
export function useGalleryFullscreen(gallery: RefObject<HTMLDivElement | null>) {
  const [solo, setSolo] = useState<Slot[] | null>(null);
  const opener = useRef<number | null>(null);
  const exitButton = useRef<HTMLButtonElement>(null);
  const [idle, setIdle] = useState(false);
  const active = solo !== null;

  function enter(slot: Slot, position: number) {
    const root = gallery.current!;
    opener.current = position;
    setSolo([slot]);
    // The fixed layout also works when the browser denies native fullscreen.
    if (document.fullscreenEnabled) {
      root.requestFullscreen().catch(() => {
        // Keep the viewport-sized fallback.
      });
    }
  }

  const exit = useCallback(() => {
    if (document.fullscreenElement === gallery.current) {
      void document.exitFullscreen();
    }
    setSolo(null);
  }, [gallery]);

  const chooseSolo = useCallback((index: number) => {
    setSolo(current => current && select(current, index));
  }, []);

  useEffect(() => {
    const root = gallery.current!;
    if (!active) {
      if (opener.current !== null) {
        const buttons = root.querySelectorAll<HTMLButtonElement>('[data-slot] button');
        (buttons[opener.current] ?? buttons[0])?.focus({ preventScroll: true });
        opener.current = null;
      }
      return;
    }

    root.focus({ preventScroll: true });
    let timer: number;
    function showControls(event?: PointerEvent) {
      // Tapping out a beat should not keep bringing the close icon back.
      if (event?.target instanceof HTMLElement && event.target.hasAttribute('data-trigger-strip')) return;
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 1600);
    }
    showControls();
    root.addEventListener('pointermove', showControls);
    root.addEventListener('pointerdown', showControls);
    function onFullscreenChange() {
      if (document.fullscreenElement !== root) setSolo(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') exit();
      if (event.key === 'Tab') {
        event.preventDefault();
        exitButton.current?.focus();
      }
    }

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener('pointermove', showControls);
      root.removeEventListener('pointerdown', showControls);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [active, exit, gallery]);

  return { solo, enter, exit, exitButton, chooseSolo, idle };
}
