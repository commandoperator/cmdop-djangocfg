import { createHash } from 'node:crypto';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export type ReviewedMethod = typeof METHODS[number];

export type ReviewedScalar =
  | { readonly type: 'string'; readonly format: 'uuid' }
  | { readonly type: 'integer'; readonly minimum: number; readonly maximum: number }
  | { readonly type: 'string'; readonly enum: readonly string[] };

export interface ReviewedOperation {
  readonly operationId: string;
  readonly method: ReviewedMethod;
  readonly path: string;
  readonly pathParameters?: Readonly<Record<string, ReviewedScalar>>;
  readonly query?: Readonly<Record<string, { readonly required?: boolean; readonly schema: ReviewedScalar }>>;
}

export interface ReviewedAdmission {
  readonly operationId: string;
  readonly upstreamPath: string;
  readonly search: string;
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const LITERAL = /^[A-Za-z0-9._~-]+$/;
const PARAM = /^\{([A-Za-z_][A-Za-z0-9_]{0,63})\}$/;
// UUID hex is case-insensitive; the admitted target retains its exact spelling.
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const INTEGER = /^(?:0|-?[1-9][0-9]*)$/;

function record(value: unknown, allowed?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new TypeError('Invalid reviewed operation record');
  }
  const result = value as Record<string, unknown>;
  if (allowed && Object.keys(result).some(key => !allowed.includes(key))) {
    throw new TypeError('Unknown reviewed operation field');
  }
  return result;
}

function scalar(input: unknown): ReviewedScalar {
  const s = record(input);
  if (s.type === 'integer') {
    record(s, ['type', 'minimum', 'maximum']);
    const min = s.minimum;
    const max = s.maximum;
    if (typeof min !== 'number' || typeof max !== 'number' || !Number.isSafeInteger(min)
      || !Number.isSafeInteger(max) || min > max) throw new TypeError('Invalid integer bounds');
    return { type: 'integer', minimum: min, maximum: max };
  }
  if (s.type === 'string' && s.format === 'uuid') {
    record(s, ['type', 'format']);
    return { type: 'string', format: 'uuid' };
  }
  if (s.type === 'string' && Array.isArray(s.enum)) {
    record(s, ['type', 'enum']);
    if (!s.enum.length || s.enum.length > 128 || s.enum.some(v => typeof v !== 'string'
      || v.length > 128 || !LITERAL.test(v) || v === '.' || v === '..')
      || new Set(s.enum).size !== s.enum.length) throw new TypeError('Invalid reviewed enum');
    return { type: 'string', enum: [...s.enum].sort() };
  }
  throw new TypeError('Unsupported reviewed parameter schema');
}

function accepts(schema: ReviewedScalar, value: string): boolean {
  if (schema.type === 'integer') {
    if (!INTEGER.test(value) || value.length > 17) return false;
    const n = Number(value);
    return Number.isSafeInteger(n) && n >= schema.minimum && n <= schema.maximum;
  }
  return 'format' in schema ? UUID.test(value) : schema.enum.includes(value);
}

function named(input: unknown): [string, unknown][] {
  if (input === undefined) return [];
  const pairs = Object.entries(record(input)).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  if (pairs.length > 32 || pairs.some(([name]) => !NAME.test(name))) throw new TypeError('Invalid parameter names');
  return pairs;
}

function normalize(operations: readonly ReviewedOperation[]) {
  if (!Array.isArray(operations) || !operations.length || operations.length > 512) {
    throw new TypeError('Reviewed operations must be a bounded nonempty list');
  }
  const ids = new Set<string>();
  const shapes = new Set<string>();
  const normalized = operations.map(input => {
    const o = record(input, ['operationId', 'method', 'path', 'pathParameters', 'query']);
    if (typeof o.operationId !== 'string' || !ID.test(o.operationId) || ids.has(o.operationId)) {
      throw new TypeError('Missing or duplicate operation identity');
    }
    ids.add(o.operationId);
    if (!METHODS.includes(o.method as ReviewedMethod) || typeof o.path !== 'string'
      || o.path.length > 512 || !o.path.startsWith('/') || o.path === '/') {
      throw new TypeError('Invalid reviewed method/path');
    }
    const path = o.path;
    const method = o.method as ReviewedMethod;
    const segments = path.slice(1).replace(/\/$/, '').split('/');
    const params = new Map(named(o.pathParameters).map(([name, s]) => [name, scalar(s)]));
    const used = new Set<string>();
    const parts = segments.map(segment => {
      const p = PARAM.exec(segment);
      if (p) {
        const name = p[1]!;
        const schema = params.get(name);
        if (!schema || used.has(name)) throw new TypeError('Untyped or repeated path parameter');
        used.add(name);
        return { name, schema } as const;
      }
      if (!LITERAL.test(segment) || segment === '.' || segment === '..') {
        throw new TypeError('Noncanonical reviewed path');
      }
      return segment;
    });
    if (used.size !== params.size || parts.every(p => typeof p !== 'string')) {
      throw new TypeError('Unused parameter or missing literal path');
    }
    const shape = method + ' /' + parts.map(p => typeof p === 'string' ? p : '{}').join('/')
      + (path.endsWith('/') ? '/' : '');
    if (shapes.has(shape)) throw new TypeError('Ambiguous reviewed path shape');
    shapes.add(shape);
    const query = named(o.query).map(([name, input]) => {
      const q = record(input, ['required', 'schema']);
      if (q.required !== undefined && typeof q.required !== 'boolean') throw new TypeError('Invalid required flag');
      return [name, { required: q.required === true, schema: scalar(q.schema) }] as const;
    });
    return { operationId: o.operationId, method, path, parts, query };
  }).sort((a, b) => a.operationId < b.operationId ? -1 : a.operationId > b.operationId ? 1 : 0);
  // Reject overlapping literal/parameter patterns at runtime, even when only
  // one operation's query would have matched. Never use query to choose a route.
  return normalized;
}

/** Offline review helper. Persist the independently approved digest, never compute
 * the approval value from the live manifest at startup. */
// Bind the compiler and transport boundary as well as the reviewed manifest.
// Version 3 reviews the canonical request observed by the handler, not an
// unavailable original wire spelling. Prior unpublished pins must be reviewed again.
function digestNormalized(operations: ReturnType<typeof normalize>): string {
  return createHash('sha256').update(JSON.stringify({ policyVersion: 3, operations })).digest('hex');
}

export function reviewedOperationDigest(operations: readonly ReviewedOperation[]): string {
  return digestNormalized(normalize(operations));
}

export interface ReviewedBrowserPolicy {
  readonly approvedSha256: string;
  admit(method: string, target: string): ReviewedAdmission | null;
}

/** Compile an explicit, independently approved operation manifest. The
 * input is the canonical target observed by the route handler. Unencoded
 * exact method/path/query only; no wildcard or query fallback. This does
 * not attest to the spelling before a reverse proxy or URL parser. */
export function compileReviewedBrowserPolicy(
  operations: readonly ReviewedOperation[], approvedSha256: string,
): ReviewedBrowserPolicy {
  const normalized = normalize(operations);
  const actual = digestNormalized(normalized);
  if (!/^[0-9a-f]{64}$/.test(approvedSha256) || actual !== approvedSha256) {
    throw new TypeError('Reviewed operation manifest differs from approved digest');
  }
  return Object.freeze({
    approvedSha256,
    admit(method: string, target: string): ReviewedAdmission | null {
      if (!METHODS.includes(method as ReviewedMethod) || typeof target !== 'string'
        || target.length > 4096 || !target.startsWith('/api/')
        || /[%#\\\x00-\x20\x7f-\uffff]/.test(target)) return null;
      const q = target.indexOf('?');
      const upstreamPath = target.slice(4, q === -1 ? undefined : q);
      const search = q === -1 ? '' : target.slice(q);
      const segments = upstreamPath.slice(1).replace(/\/$/, '').split('/');
      if (segments.some(s => !LITERAL.test(s) || s === '.' || s === '..')) return null;
      const matches = normalized.filter(o => o.method === method
        && o.path.endsWith('/') === upstreamPath.endsWith('/')
        && o.parts.length === segments.length
        && o.parts.every((p, i) => typeof p === 'string' ? p === segments[i] : accepts(p.schema, segments[i]!)));
      if (matches.length !== 1) return null;
      const o = matches[0]!;
      const allowed = new Map(o.query);
      const seen = new Set<string>();
      if (search) {
        for (const pair of search.slice(1).split('&')) {
          const pieces = pair.split('=');
          if (pieces.length !== 2) return null;
          const [name, value] = pieces as [string, string];
          const rule = allowed.get(name);
          if (!rule || seen.has(name) || !LITERAL.test(value) || !accepts(rule.schema, value)) return null;
          seen.add(name);
        }
      }
      if (o.query.some(([name, rule]) => rule.required && !seen.has(name))) return null;
      return { operationId: o.operationId, upstreamPath, search };
    },
  });
}
