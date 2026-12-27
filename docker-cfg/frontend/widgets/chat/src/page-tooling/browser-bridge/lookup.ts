'use client';

import { clear, click, fill, focus, highlight, inspect, scrollTo, sendMessage } from './commands';
import { type BridgeCommand, registry } from './registry';

/** Named here, not left to their registration on import: a bundler drops a module that is imported for its effect alone (`sideEffects`). */
const BUILT_IN = [highlight, focus, clear, scrollTo, inspect, fill, click, sendMessage] as unknown as readonly BridgeCommand[];

/** Look up a command by name: a registered one, which may replace a built-in, or a built-in. */
export function getBridgeCommand(name: string): BridgeCommand | undefined {
  return registry.get(name) ?? BUILT_IN.find((command) => command.name === name);
}
