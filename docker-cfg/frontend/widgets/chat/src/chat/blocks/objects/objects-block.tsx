import { defaultAdapter, useRouterAdapter } from "@djangocfg/ui-core/hooks";

import { internalPath, OBJECTS_MAX_ROWS, safeHref, type ObjectKind, type ObjectsCapability, type ObjectsPayload, type PictureOrigins } from "../../core";
import { useChatCopy } from "../../../i18n";
import { ObjectRow } from "./object-row";
import { useObjectSlots } from "./use-object-cards";

export interface ObjectsBlockProps {
  readonly kind: ObjectKind;
  readonly data: ObjectsPayload;
  readonly objects?: ObjectsCapability;
  readonly sameOriginPrefixes?: readonly string[];
  /** Origins beside the page's own that a picture may come from. */
  readonly pictureOrigins?: PictureOrigins;
}

/**
 * `object` and `objects`: a vertical list of compact rows (at most five), the list's title above, "Show all" below when the
 * agent gave a link to the full search. An id the host no longer returns is one muted line; `ids` with no resolver draw nothing.
 */
export function ObjectsBlock({ kind, data, objects, sameOriginPrefixes, pictureOrigins }: ObjectsBlockProps) {
  const copy = useChatCopy().blocks;
  const router = useRouterAdapter();
  const resolved = useObjectSlots(data, kind, objects?.resolve, objects?.cacheMs);
  const wanted = "ids" in data ? data.ids.length : data.items.length;
  const more = data.more ? safeHref(data.more.href) : undefined;
  const moreInApp = more ? internalPath(more) : undefined;

  if (resolved.state === "ready" && resolved.slots.length === 0) return null;
  return (
    <div className="chat-objects" data-block={kind}>
      {data.title ? <p className="chat-objects-title">{data.title}</p> : null}
      <div className="chat-objects-list" aria-busy={resolved.state === "loading" || undefined}>
        {resolved.state === "loading"
          ? Array.from({ length: Math.min(wanted, OBJECTS_MAX_ROWS) }, (_, i) => <div key={i} className="chat-object-row chat-object-skeleton" aria-hidden="true" />)
          : resolved.state === "failed"
            ? <p className="chat-objects-note" role="status">{copy.objectsFailed}</p>
            : resolved.slots.slice(0, OBJECTS_MAX_ROWS).map((row, i) =>
                row.card ? (
                  <ObjectRow key={`${i}:${row.id}`} card={row.card} sameOriginPrefixes={sameOriginPrefixes} pictureOrigins={"ids" in data ? "any" : pictureOrigins} formatPrice={objects?.formatPrice} />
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
