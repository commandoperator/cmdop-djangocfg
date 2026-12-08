import { useEffect, useState } from "react";

import { resolveCached, type ObjectCard, type ObjectKind, type ObjectsCapability } from "../../core";

/** Where a block's objects come from: inline cards, or ids the host resolves at draw time. */
export type ObjectSource = { readonly items: readonly ObjectCard[] } | { readonly ids: readonly string[] };

/** One position of the block: its id and, once resolved, its card (absent: the host no longer returns it). */
export type ObjectSlot = { readonly id: string; readonly card?: ObjectCard };
export type ObjectSlots = { readonly state: "loading" } | { readonly state: "failed" } | { readonly state: "ready"; readonly slots: readonly ObjectSlot[] };

const itemSlots = (source: ObjectSource): readonly ObjectSlot[] => ("items" in source ? source.items.map((card) => ({ id: card.id, card })) : []);

/**
 * The block's objects, in the order the agent gave, through the host's cached resolver. An id the host does not return
 * keeps its place as a slot with no card; a failed request is one state for the whole block. `ids` with no resolver: none.
 */
export function useObjectSlots(source: ObjectSource, kind: ObjectKind, resolve: ObjectsCapability["resolve"], cacheMs: number | undefined): ObjectSlots {
  const ids = "ids" in source ? source.ids : undefined;
  const key = ids?.join("\n");
  const [resolved, setResolved] = useState<ObjectSlots>(() => (ids ? { state: "loading" } : { state: "ready", slots: itemSlots(source) }));
  useEffect(() => {
    if (!ids) {
      setResolved({ state: "ready", slots: itemSlots(source) });
      return;
    }
    if (!resolve) {
      setResolved({ state: "ready", slots: [] });
      return;
    }
    let live = true;
    setResolved({ state: "loading" });
    resolveCached(resolve, ids, kind, cacheMs).then(
      (cards) => {
        if (!live) return;
        const byId = new Map(cards.map((card) => [card.id, card]));
        setResolved({ state: "ready", slots: ids.map((id) => ({ id, card: byId.get(id) })) });
      },
      () => live && setResolved({ state: "failed" }),
    );
    return () => {
      live = false;
    };
    // `key` is the ids; a new array with the same ids is the same request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, kind, resolve, cacheMs, source]);
  return resolved;
}
