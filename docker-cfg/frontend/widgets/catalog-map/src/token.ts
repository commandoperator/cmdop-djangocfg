/**
 * MapKit JS tokens from a URL: django-cfg's `/cfg/maps/apple/token/` signs a short-lived token for the page's
 * origin. MapKit asks again through `authorizationCallback` whenever it needs a new one, so a token never has to
 * outlive the page. A hand-issued `token` prop still works and skips all of this.
 */

type MapKitInit = {
  init(options: {
    language?: string;
    authorizationCallback: (done: (token: string) => void) => void;
  }): void;
};

/** Fetch one token: `{ "token": "…" }` from the URL. Throws on HTTP errors and malformed answers. */
export async function fetchMapKitToken(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  const response = await fetcher(url, {
    credentials: "omit",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`MapKit token: HTTP ${response.status}`);
  const body = (await response.json()) as { token?: unknown };
  if (typeof body.token !== "string" || !body.token) {
    throw new Error("MapKit token: the answer has no token");
  }
  return body.token;
}

let initialised = false;

/**
 * Initialise MapKit once per page with a token URL. Every map on the page shares the SDK, so the first map
 * initialises it and the others reuse it. A failed fetch is reported to `onError` (the map shows its fallback).
 *
 * `sdkHasToken`: the shared loader script already carries a hand-issued token (another map on the page passed
 * `token`), so MapKit initialised itself and a second `init` would replace that token. Then this does nothing.
 */
export function initMapKitWithTokenUrl(
  sdk: MapKitInit,
  url: string,
  language: string,
  onError: (error: unknown) => void,
  sdkHasToken = false,
): void {
  if (initialised || sdkHasToken) return;
  initialised = true;
  sdk.init({
    language,
    authorizationCallback(done) {
      fetchMapKitToken(url).then(done, onError);
    },
  });
}

/** Tests only: forget that the SDK was initialised. */
export function resetMapKitTokenUrl(): void {
  initialised = false;
}
