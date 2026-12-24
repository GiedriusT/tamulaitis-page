// Shared by the offline thumbnail generator and the Markdown transform.
/** @param {string} url @param {string} alt */
export function gifPreviewName(url, alt) {
  const name = alt.trim() || url.split('/').pop()?.replace(/\.gif$/i, '') || '';
  return name.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'unnamed';
}
