import type { MouseEvent } from "react";

import { defaultAdapter, useRouterAdapter } from "@djangocfg/ui-core/hooks";

import { internalPath, priceText, safeHref, usdText, type ObjectCard, type ObjectsCapability, type PictureOrigins } from "../../core";
import { useChatCopy, useChatLanguage } from "../../../i18n";
import { cardPicture } from "./card-picture";

export interface ObjectRowProps {
  readonly card: ObjectCard;
  /** Same-origin path prefixes a thumbnail may come from (the media capability's). */
  readonly sameOriginPrefixes?: readonly string[];
  /** Origins beside the page's own that a picture may come from. */
  readonly pictureOrigins?: PictureOrigins;
  readonly formatPrice?: ObjectsCapability["formatPrice"];
}

/**
 * One object as a compact row (72-88 px): a square thumbnail, the title with its subtitle, a line of up to three facts and
 * the price. The whole row is one link; a path of the site opens in place through the mounted router, another site in a
 * new tab. Without a usable photo the thumbnail is a plain tile, never a broken image.
 */
/**
 * An object's link: a path of the site opens in place through the mounted router, another site in a new tab. Returns the
 * props for an `<a>`, or `undefined` when the object has no usable link.
 */
export function useObjectLink(rawHref: string | undefined) {
  const router = useRouterAdapter();
  const href = rawHref ? safeHref(rawHref) : undefined;
  if (href === undefined) return undefined;
  const inApp = internalPath(href);
  const external = inApp === undefined && /^https?:/i.test(href);
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (inApp === undefined || router === defaultAdapter) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.push(inApp);
  };
  return { href, onClick, ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}) };
}

export function ObjectRow({ card, sameOriginPrefixes = [], pictureOrigins, formatPrice }: ObjectRowProps) {
  const copy = useChatCopy().blocks;
  const locale = useChatLanguage();
  const link = useObjectLink(card.href);
  const image = cardPicture(card, sameOriginPrefixes, pictureOrigins);
  const facts = (card.facts ?? []).slice(0, 3).map((fact) => fact.value).join(" · ");
  const price = card.price ? priceText(card.price, locale, formatPrice) : undefined;
  const usd = card.price ? usdText(card.price, locale, formatPrice) : undefined;
  const period = card.price?.period === "month" ? copy.perMonth : card.price?.period === "year" ? copy.perYear : undefined;

  const body = (
    <>
      <span className="chat-object-thumb" aria-hidden={image ? undefined : true}>
        {image ? <img src={image.src} alt={image.alt ?? ""} loading="lazy" decoding="async" /> : null}
      </span>
      <span className="chat-object-text">
        <span className="chat-object-title">
          <span className="truncate">{card.title}</span>
          {card.badge ? <span className="chat-object-badge" data-tone={card.badge.tone ?? "neutral"}>{card.badge.label}</span> : null}
        </span>
        {card.subtitle ? <span className="chat-object-sub truncate">{card.subtitle}</span> : null}
        {facts ? <span className="chat-object-sub truncate">{facts}</span> : null}
      </span>
      {price ? (
        <span className="chat-object-price">
          <span>
            {price}
            {period ? <span className="chat-object-period">{period}</span> : null}
          </span>
          {usd ? <span className="chat-object-usd">{usd}</span> : null}
        </span>
      ) : null}
    </>
  );

  return link ? (
    <a className="chat-object-row" data-object-id={card.id} {...link}>
      {body}
    </a>
  ) : (
    <div className="chat-object-row" data-object-id={card.id}>
      {body}
    </div>
  );
}
