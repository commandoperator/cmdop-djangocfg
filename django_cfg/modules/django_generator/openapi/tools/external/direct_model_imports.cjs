/* Rewrite generated Orval Zod named model imports using pinned TypeScript AST.
 *
 * Arguments: <frontend workspace> <generated tree>
 * Only generated endpoint TypeScript files are touched. Public models/index.ts stays
 * intact for existing consumers. Called after pinned Orval, before Prettier.
 * There is no regex rewrite of arbitrary TypeScript source.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

function fail(message) {
  throw new Error("direct model imports: " + message);
}

function scriptMain(workspace, tree) {
  if (!workspace || !tree) fail("expected workspace and generated tree");
  const fromWorkspace = createRequire(path.resolve(workspace, "package.json"));
  const ts = fromWorkspace("typescript");
  const models = path.resolve(tree, "models");
  const endpoints = path.resolve(tree, "endpoints");
  const barrel = path.join(models, "index.ts");
  if (!fs.statSync(barrel).isFile() || !fs.statSync(endpoints).isDirectory()) {
    fail("expected generated models/index.ts and endpoints/");
  }

  function parse(file) {
    const input = fs.readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, input, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    if (sf.parseDiagnostics.length) {
      fail(path.relative(tree, file) + " contains TypeScript parse diagnostics");
    }
    return sf;
  }

  function exportedNames(file) {
    const sf = parse(file);
    const names = new Set();
    for (const statement of sf.statements) {
      const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) ?? [] : [];
      if (!modifiers.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword)) continue;
      if (modifiers.some((mod) => mod.kind === ts.SyntaxKind.DefaultKeyword)) {
        fail("default export in schema " + path.relative(tree, file));
      }
      if (ts.isVariableStatement(statement)) {
        for (const decl of statement.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name)) fail("unsupported destructured schema export in " + file);
          names.add(decl.name.text);
        }
      } else if (
        ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement) ||
        ts.isClassDeclaration(statement) || ts.isFunctionDeclaration(statement) ||
        ts.isEnumDeclaration(statement)
      ) {
        if (!statement.name) fail("anonymous schema export in " + file);
        names.add(statement.name.text);
      } else if (ts.isExportDeclaration(statement)) {
        // Named reexports of other files require an explicit resolver. A
        // permissive fallback could silently bind the wrong Zod validator.
        fail("unsupported reexport within model " + path.relative(tree, file));
      } else {
        fail("unsupported schema export in " + path.relative(tree, file));
      }
    }
    return names;
  }

  const exportsBySymbol = new Map();
  function add(exported, schema, target = exported) {
    const existing = exportsBySymbol.get(exported);
    if (existing && (existing.schema !== schema || existing.target !== target)) {
      fail("ambiguous export " + exported + " from " + path.basename(existing.schema) +
           " and " + path.basename(schema));
    }
    exportsBySymbol.set(exported, { schema, target });
  }

  const index = parse(barrel);
  let schemasCount = 0;
  for (const statement of index.statements) {
    if (!ts.isExportDeclaration(statement)) continue;
    if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) {
      fail("unsupported local export in models/index.ts");
    }
    const specifier = statement.moduleSpecifier.text;
    if (!specifier.startsWith("./") || specifier.includes("\\") || specifier.includes("..")) {
      fail("unsafe schema barrel path " + JSON.stringify(specifier));
    }
    const schema = path.resolve(models, specifier + ".ts");
    if (path.dirname(schema) !== models || !schema.endsWith(".zod.ts") || !fs.existsSync(schema)) {
      fail("barrel does not reference a generated sibling Zod file: " + specifier);
    }
    const names = exportedNames(schema);
    if (!names.size) fail("model has no named exports: " + specifier);
    schemasCount++;
    if (!statement.exportClause) {
      for (const name of names) add(name, schema);
    } else if (ts.isNamedExports(statement.exportClause)) {
      for (const item of statement.exportClause.elements) {
        const sourceName = (item.propertyName ?? item.name).text;
        if (!names.has(sourceName)) fail("unresolved barrel re-export " + sourceName);
        add(item.name.text, schema, sourceName);
      }
    } else {
      fail("unsupported namespace schema export from " + specifier);
    }
  }
  if (!schemasCount) fail("generated model barrel is empty");

  function modelImport(file, statement) {
    if (!ts.isStringLiteral(statement.moduleSpecifier)) return false;
    const source = statement.moduleSpecifier.text;
    if (!source.startsWith(".")) return false;
    const resolved = path.resolve(path.dirname(file), source);
    return resolved === models || resolved === barrel || resolved === path.join(models, "index");
  }

  function directImports(file, clause) {
    if (!clause || clause.name || !clause.namedBindings ||
        !ts.isNamedImports(clause.namedBindings)) {
      fail("unsupported default, side-effect or namespace model import in " + path.relative(tree, file));
    }
    // Preserve type-only clauses and import aliases without guessing about
    // whether an Orval reference is a runtime Zod object or a TS type.
    const groups = new Map();
    for (const item of clause.namedBindings.elements) {
      const exported = (item.propertyName ?? item.name).text;
      const origin = exportsBySymbol.get(exported);
      if (!origin) fail("unresolved model import " + exported + " in " + path.relative(tree, file));
      const { schema, target } = origin;
      const typeOnly = clause.isTypeOnly || item.isTypeOnly;
      const key = schema + "\0" + (typeOnly ? "type" : "value");
      if (!groups.has(key)) groups.set(key, { schema, typeOnly, items: [] });
      groups.get(key).items.push(
        target + (target === item.name.text ? "" : " as " + item.name.text)
      );
    }
    const lines = [];
    for (const group of groups.values()) {
      let relative = path.relative(path.dirname(file), group.schema).replaceAll(path.sep, "/");
      if (!relative.startsWith(".")) relative = "./" + relative;
      relative = relative.replace(/\.ts$/, "");
      lines.push("import " + (group.typeOnly ? "type " : "") +
                 "{ " + group.items.join(", ") + " } from " + JSON.stringify(relative) + ";");
    }
    return lines.join("\n");
  }

  const files = [];
  function walk(folder) {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && file.endsWith(".ts")) files.push(file);
      else if (entry.isSymbolicLink()) fail("unexpected symlink in generated endpoints: " + file);
    }
  }
  walk(endpoints);

  // Validate all operations first. A bad export never leaves a partly
  // rewritten tree for the publication pipeline to pick up.
  const writes = [];
  let imports = 0;
  for (const file of files) {
    const sf = parse(file);
    const edits = [];
    for (const statement of sf.statements) {
      if (!ts.isImportDeclaration(statement) || !modelImport(file, statement)) continue;
      if (statement.assertClause || statement.attributes) fail("unsupported model import attributes in " + file);
      edits.push({
        start: statement.getStart(sf),
        end: statement.end,
        newText: directImports(file, statement.importClause),
      });
      imports++;
    }
    if (!edits.length) continue;
    let result = sf.text;
    for (const edit of edits.reverse()) {
      result = result.slice(0, edit.start) + edit.newText + result.slice(edit.end);
    }
    writes.push({ file, result });
  }
  for (const { file, result } of writes) fs.writeFileSync(file, result, "utf8");
  process.stdout.write(JSON.stringify({
    models: schemasCount, endpointFiles: files.length,
    rewrittenFiles: writes.length, rewrittenImports: imports,
  }) + "\n");
}

try {
  scriptMain(process.argv[2], process.argv[3]);
} catch (error) {
  process.stderr.write(String(error?.stack ?? error) + "\n");
  process.exitCode = 1;
}
