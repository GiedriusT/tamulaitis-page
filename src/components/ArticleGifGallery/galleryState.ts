export type Slot = { index: number; lastSelected: number };

// Initial slots tie, so replacements start at the left. Selecting a visible
// visual leaves its age untouched, including when a key is pressed twice.
export function select(slots: Slot[], index: number): Slot[] {
  if (!slots.length || slots.some(slot => slot.index === index)) return slots;

  const oldest = slots.reduce((a, b) => a.lastSelected <= b.lastSelected ? a : b);
  const lastSelected = Math.max(...slots.map(slot => slot.lastSelected)) + 1;
  return slots.map(slot => slot === oldest ? { index, lastSelected } : slot);
}

export function resize(slots: Slot[], count: number): Slot[] {
  if (slots.length === count) return slots;
  if (slots.length > count) {
    const newest = [...slots].sort((a, b) => b.lastSelected - a.lastSelected).slice(0, count);
    return slots.filter(slot => newest.includes(slot));
  }

  const next = [...slots];
  for (let index = 0; next.length < count; index++) {
    if (!next.some(slot => slot.index === index)) next.push({ index, lastSelected: 0 });
  }
  return next;
}
