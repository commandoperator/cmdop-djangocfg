/**
 * Is this build allowed to ship with its API origin?
 *
 * One rule, in the browser order of `@djangocfg/api`'s resolver (`runtime/api-origin.ts`): the origin the app
 * declares (`createBaseNextConfig({ api })`, the value it also passes to `AuthProvider`, so the resolver's explicit
 * origin); a static export (same-origin); a defined `NEXT_PUBLIC_API_PROXY_URL` (`''` = same-origin relative); then
 * `NEXT_PUBLIC_API_URL`. A parity test runs the resolver on the same inputs. Stricter in one place: an invalid
 * proxy value fails here, where the resolver warns and falls back to `NEXT_PUBLIC_API_URL`.
 *
 * A production build must not ship without an origin (every request is refused) or with a local one (every
 * request goes to the visitor's own machine). `createBaseNextConfig` fails `next build` on either.
 */

export type ApiOriginStatus =
  /** An origin or a same-origin mode is configured. */
  | 'ok'
  /** The app declared it has no backend (`api: false`). */
  | 'off'
  /** Nothing is configured: every request would be refused. */
  | 'missing'
  /** Neither an absolute http(s) URL nor a same-origin path. */
  | 'invalid'
  /** An absolute URL on a local host: a visitor's browser would call its own machine. */
  | 'local';

export type ApiOriginSource = 'static' | 'proxy' | 'option' | 'env' | 'none';

export interface ApiOriginCheck {
  status: ApiOriginStatus;
  source: ApiOriginSource;
  /** The value that decided, as given (`''` for a same-origin mode). */
  value: string;
}

export interface ApiOriginInput {
  /** `createBaseNextConfig({ api })`: `false` for no backend, a string for the origin the app configures. */
  option?: string | false;
  apiUrl?: string;
  proxyUrl?: string;
  staticBuild?: boolean;
}

const ABSOLUTE = /^https?:\/\//i;

/** `localhost`, `*.localhost`, `127.0.0.0/8`, `0.0.0.0`, `::1`. */
export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost'
    || host.endsWith('.localhost')
    || host === '0.0.0.0'
    || host === '::1'
    || /^127(\.\d{1,3}){3}$/.test(host);
}

function judge(value: string, source: ApiOriginSource): ApiOriginCheck {
  const trimmed = value.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return { status: 'ok', source, value };
  if (!ABSOLUTE.test(trimmed)) return { status: 'invalid', source, value };
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { status: 'invalid', source, value };
  }
  return { status: isLocalHost(url.hostname) ? 'local' : 'ok', source, value };
}

export function checkApiOrigin(input: ApiOriginInput): ApiOriginCheck {
  if (input.option === false) return { status: 'off', source: 'option', value: '' };
  if (typeof input.option === 'string' && input.option.trim()) return judge(input.option, 'option');
  if (input.staticBuild) return { status: 'ok', source: 'static', value: '' };
  if (input.proxyUrl !== undefined) {
    if (!input.proxyUrl.trim()) return { status: 'ok', source: 'proxy', value: '' };
    return judge(input.proxyUrl, 'proxy');
  }
  if (input.apiUrl?.trim()) return judge(input.apiUrl, 'env');
  return { status: 'missing', source: 'none', value: '' };
}

/** The check on this process's environment. */
export function checkApiOriginFromEnv(option?: string | false): ApiOriginCheck {
  return checkApiOrigin({
    option,
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
    proxyUrl: process.env.NEXT_PUBLIC_API_PROXY_URL,
    staticBuild: process.env.NEXT_PUBLIC_STATIC_BUILD === 'true',
  });
}

/** `next build` is running this config (the phase is not set yet when `next.config` loads; argv is). */
export function isNextBuild(argv: readonly string[] = process.argv): boolean {
  const bin = argv.findIndex((arg) => /(^|[\\/])next(\.js)?$|[\\/]next[\\/]dist[\\/]bin[\\/]next$/.test(arg));
  if (bin < 0) return false;
  const command = argv.slice(bin + 1).find((arg) => !arg.startsWith('-'));
  return command === 'build';
}

const FIX =
  'Fix one of:\n'
  + '  • set NEXT_PUBLIC_API_URL at BUILD time (the app\'s `.env.production`, or a Dockerfile ARG/ENV before\n'
  + '    `next build`; a compose `environment:` entry is runtime only and too late);\n'
  + '  • pass the origin the app configures in code: createBaseNextConfig({ api: \'https://api.example.com\' });\n'
  + '  • this app has no backend: createBaseNextConfig({ api: false }).\n'
  + 'A test build against a local backend may set DJANGOCFG_API_ORIGIN_CHECK=warn (never for an image that ships).';

/** The message for a status that must not ship, or `null`. */
export function describeApiOriginProblem(check: ApiOriginCheck): string | null {
  const where = check.source === 'proxy' ? 'NEXT_PUBLIC_API_PROXY_URL'
    : check.source === 'option' ? 'createBaseNextConfig({ api })'
      : 'NEXT_PUBLIC_API_URL';
  switch (check.status) {
    case 'missing':
      return '[@djangocfg/nextjs] No API origin is configured for this production build: every API request would be '
        + 'refused with "API origin is not configured".\n' + FIX;
    case 'local':
      return `[@djangocfg/nextjs] ${where} is ${JSON.stringify(check.value)}, a local host, in a production build: `
        + 'every visitor\'s browser would call its own machine.\n' + FIX;
    case 'invalid':
      return `[@djangocfg/nextjs] ${where} is ${JSON.stringify(check.value)}: not an absolute http(s) URL or a `
        + 'same-origin path such as "/apix".\n' + FIX;
    default:
      return null;
  }
}
