// The signed request django-cfg hands to the consent page, always in the fragment (never sent to a server):
// `<site>/connect/mcp/authorize#request=<signed>&client=<name>`. A project whose consent URL already has a fragment
// gets `#<its fragment>?request=…` instead; both read the same.

/** The signed request from the address's fragment, else `null`. */
export function readConsentRequest(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const mark = raw.indexOf('?');
  const request = new URLSearchParams(mark === -1 ? raw : raw.slice(mark + 1)).get('request');
  return request && request.length <= 8192 ? request : null;
}
