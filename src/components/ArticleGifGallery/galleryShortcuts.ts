type Choose = (index: number) => void;

// All React islands on the page share one listener and one keyboard target.
const galleries = new Map<HTMLElement, Choose>();

function handleKey(event: KeyboardEvent) {
  if (event.defaultPrevented || event.repeat || event.isComposing) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!/^[1-9]$/.test(event.key)) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select'))) return;

  let closest: Choose | undefined;
  let distance = Infinity;
  for (const [element, choose] of galleries) {
    if (element.hasAttribute('data-fullscreen')) {
      closest = choose;
      break;
    }
    const { top, bottom } = element.getBoundingClientRect();
    if (top >= innerHeight || bottom <= 0) continue;
    const offset = Math.abs((top + bottom - innerHeight) / 2);
    if (offset < distance) {
      closest = choose;
      distance = offset;
    }
  }
  closest?.(Number(event.key) - 1);
}

export function registerShortcuts(element: HTMLElement, choose: Choose) {
  galleries.set(element, choose);
  if (galleries.size === 1) document.addEventListener('keydown', handleKey);
  return () => {
    galleries.delete(element);
    if (!galleries.size) document.removeEventListener('keydown', handleKey);
  };
}
