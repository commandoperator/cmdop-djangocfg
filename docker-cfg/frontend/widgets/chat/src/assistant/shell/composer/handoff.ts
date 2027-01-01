import { useCallback, useSyncExternalStore } from 'react';

import { pendingAsk, subscribeAsked, type PendingAsk } from '../../../chat/core';

/** A question asked outside the assistant (`askAssistant`), waiting for the composer, which puts it in the draft, sends it and takes it. */
export function usePendingAsk(to: string): PendingAsk | null {
  const subscribe = useCallback((notify: () => void) => subscribeAsked(notify, to, 'composers'), [to]);
  return useSyncExternalStore(subscribe, () => pendingAsk(to), () => null);
}
