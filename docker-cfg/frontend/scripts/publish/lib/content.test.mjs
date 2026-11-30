import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePackageManifest } from './content.mjs';

const base = {
  name: '@djangocfg/fixture',
  version: '1.0.0',
  homepage: 'https://djangocfg.cmdop.ai',
  repository: { type: 'git', url: 'https://github.com/markolofsen/django-cfg.git', directory: 'packages/fixture' },
  bugs: { url: 'https://github.com/markolofsen/django-cfg/issues' },
  dependencies: { '@djangocfg/api': '^1.0.0', 'react': '^19.0.0' },
};
const normalize = value => normalizePackageManifest(JSON.stringify(value));

test('metadata migration marks an otherwise identical package changed', () => {
  for (const delta of [
    { homepage: 'https://djangocfg.cmdop.ai' },
    { repository: { ...base.repository, url: 'git+https://github.com/commandoperator/cmdop-djangocfg.git' } },
    { repository: { ...base.repository, directory: 'solution/projects/frontend/packages/fixture' } },
    { bugs: { url: 'https://github.com/commandoperator/cmdop-djangocfg/issues' } },
  ]) assert.notEqual(normalize(base), normalize({ ...base, ...delta }));
});

test('publisher-managed version and internal dependency ranges stay ignored', () => {
  assert.equal(normalize(base), normalize({
    ...base, version: '2.0.0',
    dependencies: { ...base.dependencies, '@djangocfg/api': '^2.0.0' },
  }));
  assert.notEqual(normalize(base), normalize({
    ...base, dependencies: { ...base.dependencies, react: '^20.0.0' },
  }));
});
