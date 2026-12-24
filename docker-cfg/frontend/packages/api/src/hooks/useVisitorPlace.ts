'use client';

import { useCfgVisitorRetrieve } from '../_api/endpoints';
import type { VisitorPlace } from '../_api/models';

export interface UseVisitorPlaceReturn {
  /** `null` until the answer is here, and when there is none: keep a default of your own. */
  place: VisitorPlace | null;
  isLoading: boolean;
}

/**
 * Where the visitor of this page is (`GET /cfg/visitor/`), for the first view of a map, a currency or a clock.
 *
 * Asked once per page load and only in the browser: a request from the page's own server would give the server's
 * place. A project that has not switched the address on answers 404, which reads as "not known". An unknown field is
 * empty (`null` for coordinates).
 */
export function useVisitorPlace(options: { enabled?: boolean } = {}): UseVisitorPlaceReturn {
  const { data, isLoading } = useCfgVisitorRetrieve({
    query: {
      enabled: options.enabled ?? true,
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
      retryOnMount: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  });
  return { place: data ?? null, isLoading };
}
