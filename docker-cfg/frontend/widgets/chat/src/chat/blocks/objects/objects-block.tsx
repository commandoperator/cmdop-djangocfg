import { useEffect, useState } from "react";

import { defaultAdapter, useRouterAdapter } from "@djangocfg/ui-core/hooks";

import { internalPath, OBJECTS_MAX_ROWS, resolveCached, safeHref, type ObjectCard, type ObjectKind, type ObjectsCapability, type ObjectsPayload } from "../../core";
import { useChatCopy } from "../../../i18n";
import { ObjectRow } from "./object-row";

export interface ObjectsBlockProps {
  readonly kind: ObjectKind;
  readonly data: ObjectsPayload;
  readonly objects?: ObjectsCapability;
  readonly sameOriginPrefixes?: readonly string[];
}

type Row = { readonly id: string; readonly card?: ObjectCard };
type Resolved = { readonly state: "loading" } | { readonly state: "failed" } | { readonly state: "ready"; readonly rows: readonly Row[] };

const itemRows = (data: ObjectsPayload): readonly Row[] => ("items" in data ? data.items.map((card) => ({ id: card.id, card })) : []);

/**
 * Rows for `ids`, in the order the agent gave, through the host's cached resolver. An id the host does not return keeps its
 * place as a row with no card ("No longer available"); a failed request is one state for the whole block.
 */
function useRows(data: ObjectsPayload, kind: ObjectKind, resolve: ObjectsCapability["resolve"], cacheMs: number | undefined): Resolved {
  const ids = "ids" in data ? data.ids : undefined;
  const key = ids?.join("\n");
  const [resolved, setResolved] = useState<Resolved>(() => (ids ? { state: "loading" } : { state: "ready", rows: itemRows(data) }));
  useEffect(() => {
    if (!ids) {
      setResolved({ state: "ready", rows: itemRows(data) });
      return;
    }
    if (!resolve) {
      setResolved({ state: "ready", rows: [] });
      return;
    }
    let live = true;
    setResolved({ state: "loading" });
    resolveCached(resolve, ids, kind, cacheMs).then(
      (cards) => {
        if (!live) return;
        const byId = new Map(cards.map((card) => [card.id, card]));
        setResolved({ state: "ready", rows: ids.map((id) => ({ id, card: byId.get(id) })) });
      },
      () => live && setResolved({ state: "failed" }),
    );
    return () => {
      live = false;
    };
    // `key` is the ids; a new array with the same ids is the same request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, kind, resolve, cacheMs, data]);
  return resolved;
}

/**
 * `object` and `objects`: a vertical list of compact rows (at most five), the list's title above, "Show all" below when the
 * agent gave a link to the full search. An id the host no longer returns is one muted line; `ids` with no resolver draw nothing.
 */
export function ObjectsBlock({ kind, data, objects, sameOriginPrefixes }: ObjectsBlockProps) {
  const copy = useChatCopy().blocks;
  const router = useRouterAdapter();
  const resolved = useRows(data, kind, objects?.resolve, objects?.cacheMs);
  const wanted = "ids" in data ? data.ids.length : data.items.length;
  const more = data.more ? safeHref(data.more.href) : undefined;
  const moreInApp = more ? internalPath(more) : undefined;

  if (resolved.state === "ready" && resolved.rows.length === 0) return null;
  return (
    <div className="chat-objects" data-block={kind}>
      {data.title ? <p className="chat-objects-title">{data.title}</p> : null}
      <div className="chat-objects-list" aria-busy={resolved.state === "loading" || undefined}>
        {resolved.state === "loading"
          ? Array.from({ length: Math.min(wanted, OBJECTS_MAX_ROWS) }, (_, i) => <div key={i} className="chat-object-row chat-object-skeleton" aria-hidden="true" />)
          : resolved.state === "failed"
            ? <p className="chat-objects-note" role="status">{copy.objectsFailed}</p>
            : resolved.rows.slice(0, OBJECTS_MAX_ROWS).map((row, i) =>
                row.card ? (
                  <ObjectRow key={`${i}:${row.id}`} card={row.card} sameOriginPrefixes={sameOriginPrefixes} formatPrice={objects?.formatPrice} />
                ) : (
                  <div key={`${i}:${row.id}`} className="chat-object-row chat-object-gone" data-object-id={row.id}>
                    {copy.objectUnavailable}
                  </div>
                ),
              )}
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
