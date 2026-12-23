import { useSyncExternalStore } from 'react';

import { pendingAsk, subscribeAsked, type PendingAsk } from '../../../chat/core';

/** A question asked outside the assistant (`askAssistant`), waiting for the composer, which puts it in the draft, sends it and takes it. */
export const usePendingAsk = (): PendingAsk | null => useSyncExternalStore(subscribeAsked, pendingAsk, () => null);
