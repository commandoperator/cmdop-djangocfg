import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../../', import.meta.url);
const manifest = dir => JSON.parse(readFileSync(new URL(dir + '/package.json', root), 'utf8'));

// A re-export can be discarded before a bundler reaches the initializing module.
// Keep the whole speech and Prism entry chains, even for a single named import.
for (const [dir, paths] of Object.entries({
  'widgets/forms': ['speech/index.ts', 'speech/store/index.ts', 'speech/store/prefsStore.ts'],
  'widgets/kit': ['pretty-code/index.ts', 'pretty-code/prism-languages.ts'],
  'widgets/map': ['components/MapContainer/MapInner.tsx'],
  'widgets/media': ['image-viewer/lightbox/ImageLightbox.tsx', 'internal/media-cache.ts'],
  'widgets/chat-dev': ['openapi/components/DocsLayout/EndpointDoc/store/index.ts'],
  'packages/devtools': ['store.ts'],
})) {
  test(dir + ' retains initialization and external style imports', () => {
    const { sideEffects } = manifest(dir);
    for (const path of paths) {
      const entry = './src/' + path;
      assert.ok(existsSync(new URL(dir + '/' + entry, root)), entry + ' moved');
      assert.ok(Array.isArray(sideEffects) && sideEffects.includes(entry), entry);
    }
  });
}

test('a folder label can be imported without initializing HLS', () => {
  assert.equal(manifest('widgets/player').sideEffects, false);
});
