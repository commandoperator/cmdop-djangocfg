import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A render loop the type checker cannot see (complex-components safety plan, step 6).
 *
 *   function Picker({ defaultValue = [] }) {
 *     const [selected, setSelected] = useState(defaultValue);
 *     useEffect(() => setSelected(defaultValue), [defaultValue]);
 *
 * `= []` is a new array on every render, so the effect runs after every render and sets state, which renders again:
 * the 2026-12-16 MultiSelectPro freeze. The same holds for `= {}`, a literal with contents, and an arrow function.
 * This check finds an effect whose dependency list names such a default and whose body calls a `useState` setter of
 * the same file. Key the effect on the contents instead (a JSON key and a ref), or derive the value.
 *
 * Heuristic by design: it reads source text, not types. It has no known false positive in this tree; a deliberate
 * exception goes in ALLOWED with the reason and the date.
 *
 * Usage: node scripts/check-effect-defaults.mjs [file ...]   (no files: every package and widget source)
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set(["node_modules", "dist", ".next", "@archive", "@sources", "_api", "stories", "__tests__"]);

/** "path:line" → why the pattern is safe there. */
const ALLOWED = new Map([]);

function* sources(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* sources(path);
    else if (/\.(ts|tsx)$/.test(name) && !/\.(stories|test|spec)\./.test(name) && !name.endsWith(".d.ts")) yield path;
  }
}

function allSources() {
  const files = [];
  for (const top of ["packages", "widgets"]) {
    for (const pkg of readdirSync(join(root, top))) {
      const src = join(root, top, pkg, "src");
      try {
        if (statSync(src).isDirectory()) files.push(...sources(src));
      } catch {
        // no src/: not a source package
      }
    }
  }
  return files;
}

/** Names given a fresh-identity default in a destructuring: `name = []`, `= {}`, `= [a, b]`, `= { a: 1 }`, `= () => …`. */
const FRESH_DEFAULT =
  /^\s*(\w+)\s*=\s*(?:\[\s*\]|\{\s*\}|\[[^\]\n]*\]|\{[^}\n]*:[^}\n]*\}|\([^)\n]*\)\s*=>[^,\n]*)\s*,?\s*$/gm;
const STATE_SETTER = /\[\s*\w+\s*,\s*(set\w+)\s*\]\s*=\s*(?:React\.)?useState\b/g;
const EFFECT = /use(?:Layout)?Effect\(\s*\(\)\s*=>\s*\{?([\s\S]*?)\}?\s*,\s*\[([^\]]*)\]\s*\)/g;

export function findLoops(text) {
  const defaults = new Set([...text.matchAll(FRESH_DEFAULT)].map((m) => m[1]));
  const setters = [...text.matchAll(STATE_SETTER)].map((m) => m[1]);
  if (defaults.size === 0 || setters.length === 0) return [];
  const calls = new RegExp(`\\b(?:${setters.join("|")})\\(`);
  const hits = [];
  for (const m of text.matchAll(EFFECT)) {
    const deps = m[2].split(",").map((d) => d.trim()).filter(Boolean);
    const fresh = deps.filter((d) => defaults.has(d));
    if (fresh.length && calls.test(m[1])) {
      hits.push({ line: text.slice(0, m.index).split("\n").length, deps: fresh });
    }
  }
  return hits;
}

function main(argv) {
  const files = argv.length ? argv.map((f) => resolve(f)) : allSources();
  const problems = [];
  for (const file of files) {
    for (const hit of findLoops(readFileSync(file, "utf8"))) {
      const where = `${relative(root, file)}:${hit.line}`;
      if (!ALLOWED.has(where)) problems.push(`${where}  effect on fresh default(s) ${hit.deps.join(", ")} sets state`);
    }
  }
  if (problems.length) {
    console.error(
      "check-effect-defaults: an effect keyed on a default that is new every render sets state (a render loop):\n  " +
        problems.join("\n  ") +
        "\nKey it on the contents (JSON key + ref) or derive the value; see scripts/check-effect-defaults.mjs.",
    );
    process.exit(1);
  }
  console.log(`check-effect-defaults: ${files.length} files, no effect keyed on a fresh default sets state`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
