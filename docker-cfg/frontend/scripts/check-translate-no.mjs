import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A browser that translates a page translates what stands in <code>, <pre> and <kbd> too: a command, a key, a one-time code. Each of them in our
 * components says `translate="no"`. Text that a reader may want translated stands in PROSE with its reason.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PROSE = new Map([
  ["widgets/chat/src/chat/media/media.tsx", "a text file that somebody sent"],
  ["packages/ui-core/src/components/boundary/Boundary.tsx", "an error in words"],
]);
const NOT_SHIPPED = /\.stories\.|\.test\.|\/examples\//;

const missing = [];
for (const group of ["packages", "widgets"]) {
  for (const entry of readdirSync(join(root, group), { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("@") || entry.name === "node_modules") continue;
    let files = [];
    try { files = readdirSync(join(root, group, entry.name, "src"), { recursive: true }); } catch { continue; }
    for (const name of files.filter((file) => file.endsWith(".tsx"))) {
      const path = join(root, group, entry.name, "src", name);
      const shown = relative(root, path);
      if (NOT_SHIPPED.test(shown) || PROSE.has(shown)) continue;
      // Comments go first: they talk about <code> in words. Line numbers stay.
      const source = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, (text) => text.replace(/[^\n]/g, " ")).replace(/^\s*\/\/.*$/gm, "");
      for (const found of source.matchAll(/<(code|pre|kbd)(?=[\s>])([^>]*)/g)) {
        if (!/translate=/.test(found[2])) missing.push(`${shown}:${source.slice(0, found.index).split("\n").length} <${found[1]}>`);
      }
    }
  }
}
if (missing.length) {
  console.error(`check:translate-no: ${missing.length} without translate="no":\n  ${missing.join("\n  ")}`);
  process.exit(1);
}
console.log("check:translate-no: every <code>, <pre> and <kbd> of our components stays as it is in a translated page.");
