import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

test('request dictionaries and custom loaders work under React Server Components', () => {
  const result = spawnSync(process.execPath, [
    '--conditions=react-server', '--import', 'tsx', '--input-type=module', '--eval',
    `
      import assert from 'node:assert/strict';
      import { createRequire } from 'node:module';
      import { createRequestConfig } from './src/i18n/request.ts';

      const requireI18nPeer = createRequire(import.meta.resolve('@djangocfg/i18n/server'));
      assert.equal(requireI18nPeer('react').createContext, undefined);
      const request = createRequestConfig({
        extensions: [{ namespace: 'feature', locales: { en: { title: 'Default title' } } }],
      });
      const russian = await request({ requestLocale: Promise.resolve('ru') });
      assert.equal(russian.messages.ui.dialog.save, 'Сохранить');
      assert.equal(russian.messages.feature.title, 'Default title');

      const fallback = await request({ requestLocale: Promise.resolve('unsupported') });
      assert.equal(fallback.locale, 'en');
      assert.equal(fallback.messages.ui.dialog.save, 'Save');

      const custom = createRequestConfig({ loadMessages: async locale => ({ label: locale }) });
      assert.deepEqual((await custom({ requestLocale: Promise.resolve('ko') })).messages, { label: 'ko' });
    `,
  ], { cwd: new URL('../../', import.meta.url), encoding: 'utf8' });

  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
