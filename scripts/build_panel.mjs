import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const source = new URL('../src/panel/', import.meta.url);
const output = new URL('../plugins/timeline/panel.html', import.meta.url);
const read = name => readFileSync(new URL(name, source), 'utf8');

// Expand only markers in the template, never anything inside an included file.
// Preserve whitespace and the shared mount scope required by the hot loader.
export function buildPanel() {
  const seen = new Set();
  return read('markup.html').replace(/^\/\* @panel (.+?) \*\/\r?\n/gm, (_, name) => {
    if (!/^[a-z][a-z0-9-]*\.(?:css|js)$/.test(name) || seen.has(name))
      throw new Error('Invalid or duplicate panel source: ' + name);
    seen.add(name);
    return read(name);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const built = Buffer.from(buildPanel());
  if (process.argv.length === 2) {
    writeFileSync(output, built);
  } else if (process.argv.length === 3 && process.argv[2] === '--check') {
    if (!built.equals(readFileSync(output))) {
      console.error('panel.html differs from src/panel. Run npm run build:panel.');
      process.exitCode = 1;
    }
  } else {
    throw new Error('Usage: node scripts/build_panel.mjs [--check]');
  }
}
