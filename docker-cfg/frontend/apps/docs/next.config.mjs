import { readFileSync } from 'node:fs';
import nextra from 'nextra';

const moved = readFileSync(new URL('public/_redirects', import.meta.url), 'utf8')
  .split('\n').map((line) => line.replace(/#.*/, '').trim()).filter(Boolean).map((line) => line.split(/\s+/))
  .map(([source, destination]) => ({ source: source.replace(/\*$/, ':path*'), destination, permanent: true }));

// Static edge delivery is opt-in. Preserve Next development and the existing
// self-hosted standalone runtime; never allow both output modes at once.
const staticExport = process.env.BUILD_DOCS_STATIC === '1';
const standalone = process.env.BUILD_STANDALONE === '1';
if (staticExport && standalone) {
  throw new Error('Select either BUILD_DOCS_STATIC or BUILD_STANDALONE, not both');
}

const withNextra = nextra({
  // Docs are served from the app root on this standalone site (djangocfg.cmdop.ai).
  // (The old embedded app used contentDirBasePath: '/docs' because it shared a
  // domain with marketing; here docs own the whole site.)
});

/** @type {import('next').NextConfig} */
const config = {
  // `standalone` is for self-hosted / Docker only. On Vercel it breaks routing
  // (every route 404s), so enable it only when BUILD_STANDALONE=1 (Docker build).
  //
  // Setting it in the Dockerfile is NOT enough: Turbo 2 runs tasks in strict env
  // mode, so a variable the build is not declared to read simply is not there.
  // `BUILD_STANDALONE` must stay listed under tasks.build.env in
  // ../../turbo.json — without it this branch silently stays off, the build
  // still succeeds, and the runner stage fails on a missing .next/standalone.
  ...(staticExport
    ? { output: 'export', trailingSlash: false, images: { unoptimized: true } }
    : standalone ? { output: 'standalone' } : {}),
  reactStrictMode: true,
  // Moved pages keep their old URL. One list, `public/_redirects`: the live site's nginx is made from it
  // (devops/stage2/docs_live.py), and a static export cannot redirect by itself.
  ...(!staticExport ? { redirects: async () => moved } : {}),
  // Type-checking is ON in the build (no ignoreBuildErrors) — the migrated
  // content/_meta.ts files type-check cleanly against Nextra's MetaRecord, so
  // real type errors should fail CI. `pnpm check` runs the same check standalone.
};

export default withNextra(config);
