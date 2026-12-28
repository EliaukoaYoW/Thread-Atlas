import { readFile } from 'node:fs/promises';

// MCP panels and standalone previews have no asset directory. Use an image
// URL so the SVG stays isolated from the panel's DOM and symbol IDs.
const path = './assets/timeline.svg';
const svg = await readFile(new URL(path, import.meta.url), 'base64');
export function inlinePanelIcon(html) {
  return html.replace(`src="${path}"`, `src="data:image/svg+xml;base64,${svg}"`);
}
