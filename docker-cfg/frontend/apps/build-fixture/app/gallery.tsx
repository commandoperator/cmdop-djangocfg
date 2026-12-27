'use client';

// Every published @djangocfg package with a JavaScript entry, through its public entry point. A namespace import keeps
// each whole module graph in the build: a package Next cannot compile from node_modules fails `next build` here.
// scripts/build-fixture.mjs refuses to run when a published package is missing from the fixture.
import * as analytics from '@djangocfg/analytics';
import * as api from '@djangocfg/api';
import * as devtools from '@djangocfg/devtools';
import * as i18n from '@djangocfg/i18n';
import * as layouts from '@djangocfg/layouts';
import * as payments from '@djangocfg/payments';
import * as realtime from '@djangocfg/realtime';
import * as uiCore from '@djangocfg/ui-core';
import * as avatar from '@djangocfg/widget-avatar';
import * as catalogMap from '@djangocfg/widget-catalog-map';
import * as charts from '@djangocfg/widget-charts';
import * as chat from '@djangocfg/widget-chat';
import * as chatDev from '@djangocfg/widget-chat-dev';
import * as code from '@djangocfg/widget-code';
import * as data from '@djangocfg/widget-data';
import * as diagram from '@djangocfg/widget-diagram';
import * as editor from '@djangocfg/widget-editor';
import * as forms from '@djangocfg/widget-forms';
import * as kit from '@djangocfg/widget-kit';
import * as map from '@djangocfg/widget-map';
import * as mcp from '@djangocfg/widget-mcp';
import * as media from '@djangocfg/widget-media';
import * as overlay from '@djangocfg/widget-overlay';
import * as player from '@djangocfg/widget-player';
import * as video from '@djangocfg/widget-video';
import * as visual from '@djangocfg/widget-visual';

const ENTRIES: Record<string, object> = {
  '@djangocfg/analytics': analytics,
  '@djangocfg/api': api,
  '@djangocfg/devtools': devtools,
  '@djangocfg/i18n': i18n,
  '@djangocfg/layouts': layouts,
  '@djangocfg/payments': payments,
  '@djangocfg/realtime': realtime,
  '@djangocfg/ui-core': uiCore,
  '@djangocfg/widget-avatar': avatar,
  '@djangocfg/widget-catalog-map': catalogMap,
  '@djangocfg/widget-charts': charts,
  '@djangocfg/widget-chat': chat,
  '@djangocfg/widget-chat-dev': chatDev,
  '@djangocfg/widget-code': code,
  '@djangocfg/widget-data': data,
  '@djangocfg/widget-diagram': diagram,
  '@djangocfg/widget-editor': editor,
  '@djangocfg/widget-forms': forms,
  '@djangocfg/widget-kit': kit,
  '@djangocfg/widget-map': map,
  '@djangocfg/widget-mcp': mcp,
  '@djangocfg/widget-media': media,
  '@djangocfg/widget-overlay': overlay,
  '@djangocfg/widget-player': player,
  '@djangocfg/widget-video': video,
  '@djangocfg/widget-visual': visual,
};

export function Gallery({ server }: { server: Record<string, number> }) {
  const rows = [...Object.entries(ENTRIES).map(([name, mod]) => [name, Object.keys(mod).length] as const), ...Object.entries(server)];
  return (
    <main className="p-8">
      <h1 className="text-2xl font-semibold">django-cfg build fixture</h1>
      {/* The prerendered page must hold its flag and the link to the other language: see `languages` in scripts/build-fixture.mjs. */}
      <layouts.LocaleSwitcher variant="dropdown" />
      <ul className="mt-4 grid gap-1 font-mono text-sm">
        {rows.map(([name, count]) => (
          <li key={name}>
            {name}: {count} exports
          </li>
        ))}
      </ul>
    </main>
  );
}
