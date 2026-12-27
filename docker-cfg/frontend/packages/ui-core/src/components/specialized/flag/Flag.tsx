'use client';

import * as React from 'react';

import { cn } from '../../../lib/utils';

import { FLAG_LOADERS } from './flag-map';
import { getLanguageCountryCode } from './language-to-country';

/**
 * Presentational attributes only.
 */
export interface FlagProps {
  /** ISO 3166-1 alpha-2 country code (e.g. `'US'`, `'JP'`). Case-insensitive. */
  countryCode: string;
  /** Optional rounded corners — common for tile / chip presentations. */
  rounded?: boolean;
  className?: string;
  width?: number | string;
  height?: number | string;
  title?: string;
}

type Loading = Promise<string> & { status?: 'fulfilled'; value?: string };

/** One promise per code, shared by every `Flag` on the page. */
const loading = new Map<string, Loading>();

function load(code: string): Loading {
  let promise = loading.get(code);
  if (!promise) {
    // A flag that does not load stays an empty box; the next page load tries again.
    const started: Loading = FLAG_LOADERS[code]!().then((m) => m.default, () => '');
    // The marks React itself puts on a settled promise: the next flag of this code appears without a wait.
    started.then((svg) => Object.assign(started, { status: 'fulfilled', value: svg }));
    promise = started;
    loading.set(code, promise);
  }
  return promise;
}

function FlagBox({ svg, rounded, className, width, height, title }: Omit<FlagProps, 'countryCode'> & { svg?: string }) {
  return (
    <span
      className={cn(
        'inline-block shrink-0 select-none [&>svg]:block [&>svg]:h-full [&>svg]:w-full',
        // An outline around nothing is what the eye catches while the drawing loads.
        'empty:border-transparent empty:shadow-none empty:ring-0 empty:outline-none',
        rounded && 'overflow-hidden rounded-[2px]',
        className,
      )}
      style={{ width, height }}
      title={title}
      aria-hidden="true"
      // Static SVG from `country-flag-icons`, never user input.
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}

const never = () => () => {};

/** The drawing of a code. While the page is made on the server or taken over in the browser it is waited for; afterwards it is `''` until it arrives. */
function useDrawing(code: string): string {
  const drawing = load(code);
  const takingOver = React.useSyncExternalStore(never, () => false, () => true);
  const [, arrived] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (drawing.status) return;
    let live = true;
    void drawing.then(() => live && arrived());
    return () => {
      live = false;
    };
  }, [drawing]);
  // A settled drawing is read by `use` too: React replays the waiting render and wants the same call in it.
  return takingOver || drawing.status ? React.use(drawing as Promise<string>) : '';
}

function LoadedFlag({ code, ...box }: Omit<FlagProps, 'countryCode'> & { code: string }) {
  return <FlagBox {...box} svg={useDrawing(code)} />;
}

/**
 * SVG country flag (3:2 aspect), one small chunk per code.
 *
 * The server waits for the drawing, so the flag stands in the page's HTML, and the browser keeps that HTML until its own chunk is there:
 * no empty box at page load. A flag that first appears in the browser (an opened list) is an empty box of the same size until it arrives.
 * Renders nothing for an unknown code.
 */
export function Flag({ countryCode, ...box }: FlagProps) {
  const code = countryCode?.toUpperCase();
  if (!code || !FLAG_LOADERS[code]) return null;
  return (
    <React.Suspense fallback={<FlagBox {...box} />}>
      <LoadedFlag {...box} code={code} />
    </React.Suspense>
  );
}

export interface LanguageFlagProps extends Omit<FlagProps, 'countryCode'> {
  /** Locale / language code (`'en'`, `'pt-BR'`, `'zh_CN'`, …). */
  code: string;
}

/**
 * Convenience wrapper — resolves a locale to a country code and renders `Flag`.
 * Returns `null` when the locale has no country mapping.
 */
export function LanguageFlag({ code, ...props }: LanguageFlagProps) {
  const country = getLanguageCountryCode(code);
  if (!country) return null;
  return <Flag countryCode={country} {...props} />;
}
