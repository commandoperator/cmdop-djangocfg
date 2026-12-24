import type { SitePage } from "../links/site-pages";
import type { ChatAdapter } from "./adapter";
import { sharedSlot } from "./shared-state";

/**
 * What the plaque above the composer shows: the page the next turn sends (`shared`, with the label the user sees), or
 * that the user stopped this page (`muted`). It is the same rule the adapter applies when it sends, so the plaque cannot
 * promise what the wire does not keep.
 */
export type PageShareState = { readonly kind: "shared"; readonly label: string; readonly icon?: string; /** A thing the person asked about by a button (`askAssistant`), not the page. */ readonly asked?: true } | { readonly kind: "muted" };

export interface PageShare {
  /** The page as it is right now. `null`: nothing goes and there is nothing to undo (sending off, a host's own `_page`, an older server, no title). */
  read(): PageShareState | null;
  /** The user's × (`true`) or Share (`false`), for the path open now. Kept for the tab, so a return or a reload does not share it again. */
  setMuted(muted: boolean): void;
  subscribe(listener: () => void): () => void;
  /** The pages the host lets the assistant link to (`useSession({ sitePages })`); `undefined`: no list, every path is drawn as a link. */
  sitePages?(): readonly SitePage[] | undefined;
}

const shares = sharedSlot("page-shares", () => new WeakMap<ChatAdapter, PageShare>());

/** Ties a page share to the adapter that sends it (`useSession` does this), so `AssistantChat` finds it with no host code. */
export function attachPageShare<A extends ChatAdapter>(adapter: A, share: PageShare): A {
  shares.set(adapter, share);
  return adapter;
}

/** The page share of an adapter, if it has one (a host's own adapter has none, and shows no plaque). */
export function pageShareOf(adapter: ChatAdapter): PageShare | undefined {
  return shares.get(adapter);
}
