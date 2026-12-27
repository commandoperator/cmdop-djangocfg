import { expect, it } from 'vitest';

import * as commands from './commands';
import { getBridgeCommand } from './lookup';
import { registerBridgeCommand, registry } from './registry';

it('finds every built-in command, also when nothing registered it', () => {
  const kept = new Map(registry);
  registry.clear();
  try {
    for (const command of Object.values(commands)) expect(getBridgeCommand(command.name)).toBe(command);
    expect(getBridgeCommand('none')).toBeUndefined();
    const mine = registerBridgeCommand({ ...commands.clear, run: () => {} } as typeof commands.clear);
    expect(getBridgeCommand('clear')).toBe(mine);
  } finally {
    registry.clear();
    kept.forEach((command, name) => registry.set(name, command));
  }
});
