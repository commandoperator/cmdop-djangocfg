export function internalDjangoOrigin(input: string = process.env.DJANGO_INTERNAL_URL ?? ''): URL {
  const url = URL.parse(input);
  if (!url || !['http:', 'https:'].includes(url.protocol)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new TypeError('DJANGO_INTERNAL_URL must be an absolute HTTP(S) origin');
  }
  return url;
}
