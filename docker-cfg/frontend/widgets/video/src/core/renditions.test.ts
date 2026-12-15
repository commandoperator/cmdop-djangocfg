import assert from 'node:assert/strict';
import { test } from 'vitest';

import { AUTO, choiceOf, choices, defaultHeight, optionValue, qualityOptions, srcFor } from './renditions';

const u = (h: number) => `https://vk6-1.vkuser.net/v${h}.mp4?srcAg=CHROME`;
const list = [{ height: 480, url: u(480) }, { height: 1080, url: u(1080) }, { height: 720, url: u(720) }, { height: 360, url: u(360) }];

test('choices: tallest first, one per height, only https; none without the default or with one height', () => {
  assert.deepEqual(
    choices([...list, { height: 720, url: 'https://other/720.mp4' }, { height: 0, url: u(0) }, { height: 240, url: 'http://x/240.mp4' }], u(720)).map((r) => r.height),
    [1080, 720, 480, 360],
  );
  assert.deepEqual(choices(list, 'https://elsewhere/default.mp4'), []);
  assert.deepEqual(choices([{ height: 720, url: u(720) }], u(720)), []);
  assert.deepEqual(choices(undefined, u(720)), []);
});

test('srcFor: auto plays the default, a wish the highest not above it, else the lowest', () => {
  const l = choices(list, u(720));
  assert.equal(srcFor(l, u(720), null), u(720));
  assert.equal(srcFor(l, u(720), 1080), u(1080));
  assert.equal(srcFor(l, u(720), 1440), u(1080));
  assert.equal(srcFor(l, u(720), 500), u(480));
  assert.equal(srcFor(l, u(720), 144), u(360));
  assert.equal(srcFor([], u(720), 1080), u(720)); // an old answer with no list: the single URL
});

test('the menu: auto names the height it plays, then every height; values round-trip', () => {
  const l = choices(list, u(720));
  assert.equal(defaultHeight(l, u(720)), 720);
  assert.deepEqual(qualityOptions(l, u(720), 'Авто'), [
    { value: AUTO, label: 'Авто (720p)', short: 'Авто' },
    { value: '1080', label: '1080p' },
    { value: '720', label: '720p' },
    { value: '480', label: '480p' },
    { value: '360', label: '360p' },
  ]);
  assert.deepEqual(qualityOptions([], u(720), 'Auto'), []);
  assert.equal(optionValue(null), AUTO);
  assert.equal(optionValue(1080), '1080');
  assert.equal(choiceOf(AUTO), null);
  assert.equal(choiceOf('480'), 480);
  assert.equal(choiceOf('junk'), undefined);
});
