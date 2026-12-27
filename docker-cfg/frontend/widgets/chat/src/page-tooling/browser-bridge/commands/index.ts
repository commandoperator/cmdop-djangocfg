'use client';

/**
 * Built-in bridge commands.
 *
 * New capabilities are added as a new file here, re-exported below and
 * named in `../lookup.ts`.
 */

export { highlight, focus, clear } from './highlight';
export { scrollTo } from './scroll';
export { inspect } from './inspect';
export { fill, click } from './write';
export { sendMessage } from './chat';
