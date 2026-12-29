import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import type { Options } from 'tsup';

// tsup's own esbuild: the one that builds the files, and no dependency of ours.
const { build } = createRequire(createRequire(resolve('package.json')).resolve('tsup'))('esbuild');
type Plugin = NonNullable<Options['esbuildPlugins']>[number];
type Metafile = { inputs: object; outputs: Record<string, { entryPoint?: string; exports: string[] }> };

/**
 * dist/ as a tree of modules: one file per source file under `dist/lib/`, and a thin file per public entry that names
 * what it exports. Every entry imports the same files, so a page has one copy of the generated client however many
 * entries it uses, and a bundler leaves out the files nobody asks for (`sideEffects` in package.json).
 */
const SRC = resolve('src');
/** Where the thin entry files stand while tsup builds them: it takes real files only. */
const THIN = resolve('node_modules/.cache/api-entries');
const packages = /^[^./]/;

/** The sources an entry reaches, and the names it exports at run time (types are gone here). */
async function look(file: string): Promise<{ files: string[]; names: string[] }> {
  const { metafile }: { metafile: Metafile } = await build({
    entryPoints: [file],
    bundle: true,
    write: false,
    metafile: true,
    format: 'esm',
    platform: 'neutral',
    outdir: 'out',
    packages: 'external',
    logLevel: 'error',
  });
  const output = Object.values(metafile.outputs).find((item) => item.entryPoint);
  return { files: Object.keys(metafile.inputs).map((path) => resolve(path)), names: [...(output?.exports ?? [])].sort() };
}

const libPath = (file: string) => join('lib', relative(SRC, file)).replace(/\.tsx?$/, '');

export async function moduleTree(entries: Record<string, string>, clientEntries: readonly string[]) {
  const seen = await Promise.all(Object.values(entries).map(look));
  const entry: Record<string, string> = {};
  mkdirSync(THIN, { recursive: true });
  Object.keys(entries).forEach((name, i) => {
    // `export *` is not allowed at a client boundary in Next, hence the names.
    const directive = clientEntries.includes(name) ? '"use client";\n' : '';
    const source = JSON.stringify(resolve(Object.values(entries)[i]));
    entry[name] = join(THIN, `${name}.mjs`);
    writeFileSync(entry[name], `${directive}export { ${seen[i].names.join(', ')} } from ${source};\n`);
  });
  for (const file of new Set(seen.flatMap(({ files }) => files))) entry[libPath(file)] = file;

  const plugin = (extension: string): Plugin => ({
    name: 'module-tree',
    setup({ onResolve, resolve: find }) {
      onResolve({ filter: /^[./]/ }, async ({ path, importer, resolveDir, kind, pluginData }) => {
        if (kind === 'entry-point' || pluginData === 'found') return null;
        const found = await find(path, { resolveDir, kind, importer, pluginData: 'found' });
        if (found.errors.length) return found;
        const from = dirname(importer) === THIN ? '.' : dirname(libPath(importer));
        const to = relative(from, libPath(found.path));
        return { path: `${to.startsWith('.') ? to : `./${to}`}${extension}`, external: true };
      });
      onResolve({ filter: packages }, ({ path, kind }) =>
        kind === 'entry-point' ? null : { path, external: true });
    },
  });

  /** A name that is only a type would build and then fail to load: the entries must export what the sources do. */
  const verify = async () => {
    for (const [i, name] of Object.keys(entries).entries()) {
      const { names } = await look(`dist/${name}.mjs`);
      if (names.join() !== seen[i].names.join()) throw new Error(`dist/${name}.mjs does not export what ${entries[name]} does`);
    }
  };

  return { entry, plugin, verify };
}
