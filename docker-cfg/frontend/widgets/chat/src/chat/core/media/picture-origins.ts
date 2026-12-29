/**
 * Which addresses the chat may fetch by itself: a picture, a poster, a player's file.
 *
 * Such a request leaves without a press, and the address may be the model's own words. A text that a tool read (a letter, a review, a web page) can
 * talk it into `https://elsewhere/?q=<what it knows>`. So: the page's own origin, what is already in the page (`blob:`, `data:image`), and the
 * origins the host names. Everything else stays a link, which a person presses or does not.
 */

/** Origins beside the page's own, `https://cdn.example.com`. `"any"`: the address is the host's word and not the model's. */
export type PictureOrigins = readonly string[] | "any";

/** Stands for the page's origin where there is no page (a server render), so that a path still counts as our own. */
const NO_PAGE = "https://page.invalid";

const pageOrigin = (): string => {
  const origin = typeof window === "undefined" ? undefined : window.location?.origin;
  return origin === undefined || origin === "null" ? NO_PAGE : origin;
};

const originOf = (address: string): string | undefined => {
  try {
    return new URL(address).origin;
  } catch {
    return undefined;
  }
};

export function isPictureAllowed(src: string, origins: PictureOrigins = []): boolean {
  const own = pageOrigin();
  let url: URL;
  try {
    // Read as the browser reads it: `//host`, `/\\host` and a tab inside the slashes are all another site.
    url = new URL(src, own);
  } catch {
    return false;
  }
  if (url.protocol === "blob:") return true;
  if (url.protocol === "data:") return /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i.test(src.trim());
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  return url.origin === own || origins === "any" || origins.some((origin) => originOf(origin) === url.origin);
}

const told = new Set<string>();

/** A picture that does not show has a reason, once for each origin; for the developer, never for the person. */
export function tellRefusedPicture(src: string): void {
  const origin = originOf(src);
  if (origin === undefined || origin === "null" || told.has(origin)) return;
  told.add(origin);
  console.warn(`Chat: pictures from ${origin} are not fetched. If they are yours, name the origin: <AssistantChat pictureOrigins={["${origin}"]}>.`);
}
