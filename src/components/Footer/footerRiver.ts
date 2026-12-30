// Footer is on every page and is rendered without React on the client, so the sketch is started from here.
// It is downloaded only when the footer is about to be seen.
const footer = document.querySelector<HTMLElement>('[data-river]');
const canvas = footer?.querySelector('canvas');
const content = footer?.querySelector<HTMLElement>('[data-river-content]');

if (footer && canvas && content) {
  const observer = new IntersectionObserver(async (entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    const { default: startRiverSketch, QUIET_RIVER } = await import('../../utils/riverSketch');
    startRiverSketch(footer, canvas, content, QUIET_RIVER);
  }, { rootMargin: '400px' });
  observer.observe(footer);
}
