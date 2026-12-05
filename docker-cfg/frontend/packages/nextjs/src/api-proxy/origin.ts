export function internalDjangoOrigin(input: string = process.env.DJANGO_INTERNAL_URL ?? ''): URL {
  const url = URL.parse(input);
  if (!url || !['http:', 'https:'].includes(url.protocol)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new TypeError('DJANGO_INTERNAL_URL must be an absolute HTTP(S) origin');
  }
  return url;
}

/** Exact deployment-owned web origin, not a path or an inferred Host header. */
export function validatePublicOrigin(value: string): string {
  const parsed = URL.parse(value);
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== value
    || !/^https?:\/\/[a-z0-9.\-:\[\]]{1,253}$/.test(value)
    || (!parsed.hostname.startsWith('[') && !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(parsed.hostname))) {
    throw new TypeError('Configured public origins must be exact HTTP(S) origins');
  }
  return value;
}
