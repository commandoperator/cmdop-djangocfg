import type { ChatAdapter } from "../conversation/adapter";
import { sharedSlot } from "../conversation/shared-state";

const asking = sharedSlot("steps-asked", () => new WeakSet<ChatAdapter>());

/**
 * Tell an adapter that this chat draws steps, so it asks the server for them (`?steps=1`).
 *
 * The server sends steps only to a widget that asks: one that does not know the line would
 * draw each step as a card. `AssistantChat` does this for a chat that has the line.
 */
export function askForSteps(adapter: ChatAdapter, on: boolean): void {
  if (on) asking.add(adapter);
  else asking.delete(adapter);
}

/** Read by the adapter when a turn is sent or followed. */
export const asksForSteps = (adapter: ChatAdapter): boolean => asking.has(adapter);
