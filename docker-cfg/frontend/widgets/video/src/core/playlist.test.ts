import { strict as assert } from 'node:assert';
import { test } from 'vitest';

import { pickRow, showsGroups, showsPanel, stepName, type PlaylistSource } from './playlist';

const source = (over: Partial<PlaylistSource> = {}): PlaylistSource & { picked: string[] } => {
  const picked: string[] = [];
  return {
    label: 'Episodes',
    items: [
      { id: 's1e1', name: '1 · Pilot' },
      { id: 's1e2', name: '2 · Episode 2' },
      { id: 's1e3', name: '3', disabled: true },
    ],
    selectedId: 's1e1',
    onSelect: (id) => picked.push(id),
    picked,
    ...over,
  };
};

test('showsPanel: two or more rows, or two or more groups', () => {
  assert.equal(showsPanel(null), false);
  assert.equal(showsPanel(source()), true);
  assert.equal(showsPanel(source({ items: [{ id: 'a', name: 'a' }] })), false);
  assert.equal(showsPanel(source({ items: [{ id: 'h', name: 'S1', heading: true }, { id: 'a', name: 'a' }] })), false);
  const groups = { title: 'Season 1', items: [{ id: '1', name: 'Season 1' }, { id: '2', name: 'Season 2' }], onSelect: () => {} };
  assert.equal(showsPanel(source({ items: [{ id: 'a', name: 'a' }], groups })), true);
  assert.equal(showsGroups(source({ groups })), true);
  assert.equal(showsGroups(source({ groups: { ...groups, items: groups.items.slice(0, 1) } })), false);
  assert.equal(showsGroups(source()), false);
});

test('pickRow: the playing row, a disabled row, a heading and an unknown id do nothing', () => {
  const s = source({ items: [...source().items, { id: 'h', name: 'S2', heading: true }] });
  assert.equal(pickRow(s, 's1e1'), false);
  assert.equal(pickRow(s, 's1e3'), false);
  assert.equal(pickRow(s, 'h'), false);
  assert.equal(pickRow(s, 'nope'), false);
  assert.deepEqual(s.picked, []);
  assert.equal(pickRow(s, 's1e2'), true);
  assert.deepEqual(s.picked, ['s1e2']);
});

test('stepName: the label, then what it plays', () => {
  assert.equal(stepName({ label: 'Next episode', go: () => {} }), 'Next episode');
  assert.equal(stepName({ label: 'Next episode', detail: 'S1 E4 · Pilot', go: () => {} }), 'Next episode, S1 E4 · Pilot');
});
