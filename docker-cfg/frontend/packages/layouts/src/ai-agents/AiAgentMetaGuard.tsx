import * as React from 'react';

import { AI_AGENT_META_SCRIPT } from './meta';
import type { AiAgentPolicy } from './types';

/** Inline script (see `AI_AGENT_META_SCRIPT`); renders nothing in allow mode. Rendered by `BaseApp`. */
export function AiAgentMetaGuard({ policy }: { policy?: AiAgentPolicy | null }) {
  if (policy?.mode !== 'deny') return null;
  return <script dangerouslySetInnerHTML={{ __html: AI_AGENT_META_SCRIPT }} suppressHydrationWarning />;
}
