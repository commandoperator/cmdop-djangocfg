import * as React from 'react';

import { AI_AGENT_META_SCRIPT } from './meta';
import type { AiAgentPolicy } from './types';

const trainingReservation = `(function(){var h=document.head;if(h&&!h.querySelector('meta[name="tdm-reservation"]')){
var t=document.createElement('meta');t.name='tdm-reservation';t.content='1';h.appendChild(t)}})();`;

/** Inline script (see `AI_AGENT_META_SCRIPT`); renders nothing in allow mode. Rendered by `BaseApp`. */
export function AiAgentMetaGuard({ policy }: { policy?: AiAgentPolicy | null }) {
  if (policy?.mode === 'protect-commercial') {
    return <script dangerouslySetInnerHTML={{ __html: trainingReservation }} suppressHydrationWarning />;
  }
  if (policy?.mode !== 'deny') return null;
  return <script dangerouslySetInnerHTML={{ __html: AI_AGENT_META_SCRIPT }} suppressHydrationWarning />;
}
