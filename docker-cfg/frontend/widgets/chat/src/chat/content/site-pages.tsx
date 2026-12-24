import { createContext, useContext, type ReactNode } from "react";

import { internalPath, isSitePage, type SitePage } from "../core/links";

/** The host's list of pages, handed down to every link of an answer. Its own context: `content` may not import the store. */
const Pages = createContext<readonly SitePage[] | undefined>(undefined);

export function SitePagesProvider({ pages, children }: { pages: readonly SitePage[] | undefined; children: ReactNode }) {
  return <Pages.Provider value={pages}>{children}</Pages.Provider>;
}

/** Whether a link may be drawn as one: an address of another site always, a path of this app only when the host lists it (or lists nothing). */
export function useMayLink(href: string | undefined): boolean {
  const pages = useContext(Pages);
  const path = href === undefined ? undefined : internalPath(href);
  return path === undefined || isSitePage(path, pages);
}
