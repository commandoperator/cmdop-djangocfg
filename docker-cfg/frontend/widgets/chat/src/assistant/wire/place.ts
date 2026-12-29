import type { StepPlace } from '../../chat/core';

const MAX_NAME = 80;
const MAX_HOST = 40;
/** Control characters, and the marks that turn the direction of the text around them: a name may not rewrite the line it stands in. */
// eslint-disable-next-line no-control-regex -- control characters are what it looks for
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;
/** A host and nothing else, maybe already cut at its beginning. */
const HOST = /^…?[a-z0-9._-]+$/i;

/**
 * Where a step went, checked again on this side: the server cuts a site to its host, and an address
 * with a path, a user or a query is not drawn even if one comes. A bad name is left out and the kind
 * stays; an unknown kind is kept (a newer server), one that is no word is not.
 */
export function placeOf(raw: unknown): StepPlace | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const { kind, name: given, partial } = raw as Record<string, unknown>;
  if (typeof kind !== 'string' || !/^[a-z]{1,20}$/.test(kind)) return undefined;
  const name = typeof given === 'string' ? nameOf(kind, given.replace(HIDDEN, '').trim()) : undefined;
  return { kind, ...(name === undefined ? {} : { name }), ...(partial === true ? { partial } : {}) };
}

function nameOf(kind: string, name: string): string | undefined {
  if (name === '') return undefined;
  if (kind === 'site') {
    if (!HOST.test(name)) return undefined;
    // The end of a host says whose it is, so a long one loses its beginning.
    return name.length > MAX_HOST ? `…${name.slice(1 - MAX_HOST)}` : name;
  }
  const letters = [...name];
  return letters.length > MAX_NAME ? `${letters.slice(0, MAX_NAME - 1).join('')}…` : name;
}
