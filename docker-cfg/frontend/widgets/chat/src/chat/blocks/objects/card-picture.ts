import { isDev } from "@djangocfg/ui-core/lib";

import { isAllowedSrc, tellRefusedPicture, type ObjectCard, type PictureOrigins } from "../../core";

/** A card's picture, when it may be fetched. A card that the host resolved from an id passes `"any"`: its address is the host's, not the model's. */
export function cardPicture(card: ObjectCard, prefixes: readonly string[], origins: PictureOrigins | undefined): ObjectCard["image"] {
  if (!card.image) return undefined;
  if (isAllowedSrc(card.image.src, prefixes, origins)) return card.image;
  if (isDev) tellRefusedPicture(card.image.src);
  return undefined;
}
