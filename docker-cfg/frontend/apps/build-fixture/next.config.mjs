// The consumer path that broke on 2026-12-17: createBaseNextConfig with its default transpile list, nothing added.
import { createBaseNextConfig } from '@djangocfg/nextjs/config';

export default createBaseNextConfig({
  checkUpdates: false,
  checkPackages: false,
});
