import type * as zod from 'zod';

import { SchemaUnavailableError } from './errors';
import { diagnosticReference, printDiagnostic } from './request-diagnostics';

/** A response schema, or the way to it: generated clients name it by an `import()`, so that no page brings zod before its first answer. */
export type SchemaSource = zod.ZodTypeAny | (() => Promise<zod.ZodTypeAny>);

export const isLazySchema = (source: SchemaSource): source is () => Promise<zod.ZodTypeAny> => typeof source === 'function';

/** Asked once more when its file does not come: a bad line. A tab older than a deploy never gets it. */
export async function loadSchema(source: SchemaSource, method: string, url: string): Promise<zod.ZodTypeAny> {
  if (!isLazySchema(source)) return source;
  try {
    return await source().catch(() => source());
  } catch (cause) {
    throw new SchemaUnavailableError(method, url, { cause });
  }
}

const whenIdle = (run: () => void): void => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run);
  else setTimeout(run, 1000); // Safari
};

let told = false;

/** The check beside the page: nobody waits for it, and it can fail nothing. A schema that cannot load is said once for a page. */
export function checkBeside(source: () => Promise<zod.ZodTypeAny>, method: string, path: string, check: (schema: zod.ZodTypeAny) => void): void {
  whenIdle(() => {
    loadSchema(source, method, path).then(check).catch((error: unknown) => {
      if (told || !(error instanceof SchemaUnavailableError)) return;
      told = true;
      printDiagnostic('validation', diagnosticReference(), method, path, 'The response schema could not be loaded: this answer was not checked');
    });
  });
}
