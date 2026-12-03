'use client';

import React, { createContext, useContext } from 'react';

import type { AiAgentPolicy } from './types';

const ALLOW: AiAgentPolicy = { mode: 'allow' };

const AiAgentPolicyContext = createContext<AiAgentPolicy>(ALLOW);

/** Mounted by `BaseApp` from its `aiAgents` prop; mount it yourself to scope a different policy. */
export function AiAgentPolicyProvider({ value, children }: { value?: AiAgentPolicy | null; children: React.ReactNode }) {
  return <AiAgentPolicyContext.Provider value={value ?? ALLOW}>{children}</AiAgentPolicyContext.Provider>;
}

/** The active policy; `{ mode: 'allow' }` when none is mounted. */
export function useAiAgentPolicy(): AiAgentPolicy {
  return useContext(AiAgentPolicyContext);
}
