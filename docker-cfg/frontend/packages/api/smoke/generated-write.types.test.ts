import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, it } from 'vitest';

import type { DjangoRequestInit } from '../src/runtime';
import type { OTPRequestResponse } from '../src/_api/generated/models';

type Generated = typeof import('../src/_api/generated/endpoints/cfg-accounts-otp/cfg-accounts-otp');

// Compiled against the shipped Orval operation and mutation factory. No request runs.
export function checkGeneratedTypes(api: Generated, signal: AbortSignal): Promise<OTPRequestResponse> {
  const request = {
    headerPolicy: 'explicit', expectedStatus: 202, auth: 'none', credentials: 'omit', origin: 'direct',
    validation: 'strict', headers: { 'Idempotency-Key': 'fixture' }, signal,
  } satisfies DjangoRequestInit;
  api.getCfgAccountsOtpRequestCreateMutationOptions({ request });
  return api.cfgAccountsOtpRequestCreate({ identifier: 'fixture@example.test' }, request);
}

it('compiles call-scoped request options and the original typed return through the generated client', () => {
  const fixture = fileURLToPath(import.meta.url);
  const root = path.resolve(path.dirname(fixture), '..');
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  const program = ts.createProgram([fixture], { ...options, rootDir: root, noEmit: true });
  const diagnostics = ts.getPreEmitDiagnostics(program, program.getSourceFile(fixture));
  expect(diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual([]);
}, 60_000);
