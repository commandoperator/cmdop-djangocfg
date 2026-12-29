import { bestColumns, priceText, safeHref, internalPath, type ComparePayload, type ObjectCard, type ObjectsCapability, type PictureOrigins } from "../../core";
import { defaultAdapter, useRouterAdapter } from "@djangocfg/ui-core/hooks";
import { useChatCopy, useChatLanguage } from "../../../i18n";
import { cardPicture } from "./card-picture";
import { useObjectLink } from "./object-row";
import { useObjectSlots, type ObjectSlot } from "./use-object-cards";

export interface CompareBlockProps {
  readonly data: ComparePayload;
  readonly objects?: ObjectsCapability;
  readonly sameOriginPrefixes?: readonly string[];
  /** Origins beside the page's own that a picture may come from. */
  readonly pictureOrigins?: PictureOrigins;
}

function CompareHead({ card, sameOriginPrefixes, pictureOrigins, formatPrice }: { card: ObjectCard; sameOriginPrefixes: readonly string[]; pictureOrigins?: PictureOrigins; formatPrice?: ObjectsCapability["formatPrice"] }) {
  const copy = useChatCopy().blocks;
  const locale = useChatLanguage();
  const link = useObjectLink(card.href);
  const image = cardPicture(card, sameOriginPrefixes, pictureOrigins);
  const price = card.price ? priceText(card.price, locale, formatPrice) : undefined;
  const period = card.price?.period === "month" ? copy.perMonth : card.price?.period === "year" ? copy.perYear : undefined;
  const body = (
    <>
      <span className="chat-object-thumb chat-compare-thumb" aria-hidden={image ? undefined : true}>
        {image ? <img src={image.src} alt={image.alt ?? ""} loading="lazy" decoding="async" /> : null}
      </span>
      <span className="chat-compare-name">{card.title}</span>
      {price ? (
        <span className="chat-compare-price">
          {price}
          {period ? <span className="chat-object-period">{period}</span> : null}
        </span>
      ) : card.badge ? (
        <span className="chat-object-badge" data-tone={card.badge.tone ?? "neutral"}>{card.badge.label}</span>
      ) : null}
    </>
  );
  return link ? (
    <a className="chat-compare-head" data-object-id={card.id} {...link}>
      {body}
    </a>
  ) : (
    <span className="chat-compare-head" data-object-id={card.id}>
      {body}
    </span>
  );
}

function headCell(slot: ObjectSlot | undefined, loading: boolean, unavailable: string, props: { sameOriginPrefixes: readonly string[]; pictureOrigins?: PictureOrigins; formatPrice?: ObjectsCapability["formatPrice"] }) {
  if (loading) return <span className="chat-compare-head chat-object-skeleton" aria-hidden="true" />;
  if (!slot?.card) return <span className="chat-compare-head chat-compare-gone" data-object-id={slot?.id}>{unavailable}</span>;
  return <CompareHead card={slot.card} {...props} />;
}

/**
 * `compare`: two to four objects side by side. The heads (photo, name, price) are links like the rows of `objects`; the
 * rows are the agent's. The label column stays in place while a narrow column scrolls sideways. The best value of a row
 * (`better` with `numbers`) is bold with a check mark and a hidden "best" for screen readers, so colour is never the only
 * sign. An object the host no longer returns keeps its column, muted, and never wins a row.
 */
export function CompareBlock({ data, objects, sameOriginPrefixes = [], pictureOrigins }: CompareBlockProps) {
  const copy = useChatCopy().blocks;
  const router = useRouterAdapter();
  const resolved = useObjectSlots(data, "compare", objects?.resolve, objects?.cacheMs);
  const columns = "ids" in data ? data.ids.length : data.items.length;
  const more = data.more ? safeHref(data.more.href) : undefined;
  const moreInApp = more ? internalPath(more) : undefined;

  if (resolved.state === "ready" && resolved.slots.length === 0) return null;
  const loading = resolved.state === "loading";
  const slots = resolved.state === "ready" ? resolved.slots : [];
  const shown = Array.from({ length: columns }, (_, i) => loading || Boolean(slots[i]?.card));

  return (
    <div className="chat-objects chat-compare" data-block="compare">
      {data.title ? <p className="chat-objects-title">{data.title}</p> : null}
      {resolved.state === "failed" ? (
        <div className="chat-objects-list">
          <p className="chat-objects-note" role="status">{copy.objectsFailed}</p>
        </div>
      ) : (
        <div className="chat-compare-scroll" role="region" aria-label={data.title ?? copy.compareLabel} aria-busy={loading || undefined} tabIndex={0}>
          <table className="chat-compare-table" data-columns={columns}>
            <thead>
              <tr>
                <td className="chat-compare-corner" />
                {Array.from({ length: columns }, (_, i) => (
                  <th key={i} scope="col" data-gone={!shown[i] || undefined}>
                    {headCell(slots[i], loading, copy.objectUnavailable, { sameOriginPrefixes, pictureOrigins: "ids" in data ? "any" : pictureOrigins, formatPrice: objects?.formatPrice })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, r) => {
                const best = loading ? new Set<number>() : bestColumns(row, shown);
                return (
                  <tr key={r}>
                    <th scope="row">{row.label}</th>
                    {row.values.map((value, i) => (
                      <td key={i} data-best={best.has(i) || undefined} data-gone={!shown[i] || undefined}>
                        {value ?? "\u2014"}
                        {best.has(i) ? <span className="sr-only"> ({copy.compareBest})</span> : null}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {more ? (
        <a
          className="chat-objects-more"
          href={more}
          onClick={(event) => {
            if (moreInApp === undefined || router === defaultAdapter || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            router.push(moreInApp);
          }}
        >
          {data.more?.label ?? copy.showAll}
        </a>
      ) : null}
    </div>
  );
}
