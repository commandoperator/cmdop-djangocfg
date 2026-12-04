#!/usr/bin/env node
import { checkStaticOrigin } from './static-check';

try {
  const matches = await checkStaticOrigin(process.argv[2] ?? '.next/static');
  if (matches.length) {
    console.error('Django internal hostname occurs in browser assets:\n' + matches.join('\n'));
    process.exitCode = 1;
  }
} catch {
  console.error('Could not check browser assets. Check DJANGO_INTERNAL_URL and the static output directory.');
  process.exitCode = 1;
}
