import { useEffect, useState } from "react";

import { defaultAdapter, useRouterAdapter } from "@djangocfg/ui-core/hooks";

import { internalPath, OBJECTS_MAX_ROWS, safeHref, type ObjectCard, type ObjectKind, type ObjectsCapability, type ObjectsPayload } from "../../core";
import { useChatCopy } from "../../../i18n";
import { ObjectRow } from "./object-row";

export interface ObjectsBlockProps {
  readonly kind: ObjectKind;
  readonly data: ObjectsPayload;
  readonly objects?: ObjectsCapability;
  readonly sameOriginPrefixes?: readonly string[];
}

type Resolved = { readonly state: "loading" } | { readonly state: "ready"; readonly cards: readonly ObjectCard[] };

/** Cards for `ids`, fetched once at draw time and kept in the order the agent gave; ids the host does not return are dropped. */
function useCards(data: ObjectsPayload, kind: ObjectKind, resolve: ObjectsCapability["resolve"]): Resolved {
  const ids = "ids" in data ? data.ids : undefined;
  const key = ids?.join("\n");
  const [resolved, setResolved] = useState<Resolved>(() => (ids ? { state: "loading" } : { state: "ready", cards: "items" in data ? data.items : [] }));
  useEffect(() => {
    if (!ids) {
      setResolved({ state: "ready", cards: "items" in data ? data.items : [] });
      return;
    }
    if (!resolve) {
      setResolved({ state: "ready", cards: [] });
      return;
    }
    let live = true;
    setResolved({ state: "loading" });
    resolve(ids, kind).then(
      (cards) => {
        if (!live) return;
        const byId = new Map(cards.map((card) => [card.id, card]));
        setResolved({ state: "ready", cards: ids.map((id) => byId.get(id)).filter((card): card is ObjectCard => card !== undefined) });
      },
      () => live && setResolved({ state: "ready", cards: [] }),
    );
    return () => {
      live = false;
    };
    // `key` is the ids; a new array with the same ids is the same request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, kind, resolve, data]);
  return resolved;
}

/**
 * `object` and `objects`: a vertical list of compact rows (at most five), the list's title above, "Show all" below when the
 * agent gave a link to the full search. Nothing is drawn when no card is left (all unpublished, or ids with no resolver).
 */
export function ObjectsBlock({ kind, data, objects, sameOriginPrefixes }: ObjectsBlockProps) {
  const copy = useChatCopy().blocks;
  const router = useRouterAdapter();
  const resolved = useCards(data, kind, objects?.resolve);
  const wanted = "ids" in data ? data.ids.length : data.items.length;
  const more = data.more ? safeHref(data.more.href) : undefined;
  const moreInApp = more ? internalPath(more) : undefined;

  if (resolved.state === "ready" && resolved.cards.length === 0) return null;
  return (
    <div className="chat-objects" data-block={kind}>
      {data.title ? <p className="chat-objects-title">{data.title}</p> : null}
      <div className="chat-objects-list" aria-busy={resolved.state === "loading" || undefined}>
        {resolved.state === "loading"
          ? Array.from({ length: Math.min(wanted, OBJECTS_MAX_ROWS) }, (_, i) => <div key={i} className="chat-object-row chat-object-skeleton" aria-hidden="true" />)
          : resolved.cards.slice(0, OBJECTS_MAX_ROWS).map((card) => <ObjectRow key={card.id} card={card} sameOriginPrefixes={sameOriginPrefixes} formatPrice={objects?.formatPrice} />)}
      </div>
      {more ? (
        <a
          className="chat-objects-more"
          href={more}
          onClick={(event) => {
            if (moreInApp === undefined || router === defaultAdapter || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            router.push(moreInApp);
          }}
          {...(moreInApp === undefined && /^https?:/i.test(more) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          {data.more?.label ?? copy.showAll}
        </a>
      ) : null}
    </div>
  );
}
