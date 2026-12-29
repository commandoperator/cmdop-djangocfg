/* Correct Orval 8.48 Faker defaults for generated zod.enum schemas.
 *
 * Orval emits faker.helpers.arrayElement(Object.values(MyZodEnum)), which
 * samples the Zod *validator object*, not one of the schema's literal values.
 * With Zod 4, the string values are on MyZodEnum.options.
 *
 * Only generated endpoints/*.faker.ts are inspected. The script resolves
 * actual named model imports and AST-proves that the imported export is a
 * zod.enum([...]) before replacing the Object.values call. No arbitrary
 * regex transformations and no edits to models or consumer-written files.
 * All files are parsed and validated before any rewrite is committed.
 *
 * Args: <frontend workspace> <generated tree>
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

function fail(message) {
  throw new Error("faker zod enum options: " + message);
}

function main(workspace, treeArg) {
  if (!workspace || !treeArg) fail("expected frontend workspace and generated tree");
  const tree = path.resolve(treeArg);
  const models = path.join(tree, "models");
  const endpoints = path.join(tree, "endpoints");
  const ts = createRequire(path.resolve(workspace, "package.json"))("typescript");
  const parsed = new Map();
  const schemas = new Map();

  function source(file) {
    if (!fs.existsSync(file)) fail("missing generated file " + path.relative(tree, file));
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) fail("expected regular generated file " + file);
    if (!parsed.has(file)) {
      const text = fs.readFileSync(file, "utf8");
      const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
      if (sf.parseDiagnostics.length) fail("TypeScript parse errors in " + path.relative(tree, file));
      parsed.set(file, sf);
    }
    return parsed.get(file);
  }

  function schemaInfo(file) {
    if (schemas.has(file)) return schemas.get(file);
    if (path.dirname(file) !== models || !file.endsWith(".zod.ts")) {
      fail("schema outside generated model root: " + file);
    }
    const sf = source(file);
    const zodNames = new Set();
    const exports = new Set();
    const enums = new Set();
    for (const stmt of sf.statements) {
      if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier) &&
          stmt.moduleSpecifier.text === "zod") {
        const clause = stmt.importClause;
        if (clause && clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
          zodNames.add(clause.namedBindings.name.text);
        }
        if (clause && clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          for (const item of clause.namedBindings.elements) {
            if ((item.propertyName ?? item.name).text === "z") zodNames.add(item.name.text);
          }
        }
      }
    }
    for (const stmt of sf.statements) {
      const modifiers = ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) ?? [] : [];
      if (!modifiers.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name)) fail("destructured Zod schema export " + file);
          const name = decl.name.text;
          exports.add(name);
          let init = decl.initializer;
          // The pure wrapper of light_schemas.cjs, on a tree that is already finished: (() => zod.enum([...]))()
          if (init && ts.isCallExpression(init) && !init.arguments.length &&
              ts.isParenthesizedExpression(init.expression) && ts.isArrowFunction(init.expression.expression) &&
              !ts.isBlock(init.expression.expression.body)) {
            init = init.expression.expression.body;
            while (ts.isParenthesizedExpression(init)) init = init.expression;
          }
          // describe()/meta() leave ZodEnum intact; optional/default/nullable
          // wrappers do NOT guarantee .options and are not silently guessed.
          while (init && ts.isCallExpression(init) &&
                 ts.isPropertyAccessExpression(init.expression) &&
                 ["describe", "meta"].includes(init.expression.name.text)) {
            init = init.expression.expression;
          }
          if (!init || !ts.isCallExpression(init) ||
              !ts.isPropertyAccessExpression(init.expression) ||
              init.expression.name.text !== "enum" ||
              !ts.isIdentifier(init.expression.expression) ||
              !zodNames.has(init.expression.expression.text)) continue;
          if (init.arguments.length !== 1 || !ts.isArrayLiteralExpression(init.arguments[0]) ||
              !init.arguments[0].elements.length ||
              !init.arguments[0].elements.every(n => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))) {
            fail("unsupported zod.enum arguments for " + name + " in " + file);
          }
          enums.add(name);
        }
      } else if ((ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt) ||
                  ts.isEnumDeclaration(stmt) || ts.isFunctionDeclaration(stmt)) && stmt.name) {
        exports.add(stmt.name.text);
      } else {
        fail("unsupported exported declaration in generated model " + file);
      }
    }
    const result = { exports, enums };
    schemas.set(file, result);
    return result;
  }

  const barrelExports = new Map();
  const index = source(path.join(models, "index.ts"));
  for (const stmt of index.statements) {
    if (!ts.isExportDeclaration(stmt)) continue;
    if (!stmt.moduleSpecifier || !ts.isStringLiteral(stmt.moduleSpecifier)) {
      fail("unsupported model barrel declaration");
    }
    const spec = stmt.moduleSpecifier.text;
    if (!/^\.\/[a-zA-Z0-9_-]+\.zod$/.test(spec)) fail("unsafe model barrel path " + spec);
    const schema = path.resolve(models, spec + ".ts");
    const info = schemaInfo(schema);
    const add = (exported, target) => {
      if (!info.exports.has(target)) fail("unresolved model barrel export " + target);
      const existing = barrelExports.get(exported);
      if (existing && (existing.schema !== schema || existing.target !== target)) {
        fail("ambiguous model barrel export " + exported);
      }
      barrelExports.set(exported, { schema, target });
    };
    if (!stmt.exportClause) {
      for (const name of info.exports) add(name, name);
    } else if (ts.isNamedExports(stmt.exportClause)) {
      for (const item of stmt.exportClause.elements) {
        add(item.name.text, (item.propertyName ?? item.name).text);
      }
    } else {
      fail("unsupported namespace model barrel export");
    }
  }

  function modelFromImport(file, spec, exported) {
    if (!spec.startsWith(".")) return null;
    const resolved = path.resolve(path.dirname(file), spec.replace(/\.ts$/, ""));
    if (resolved === models || resolved === path.join(models, "index")) {
      const fromBarrel = barrelExports.get(exported);
      if (!fromBarrel) fail("unknown model barrel export " + exported);
      return fromBarrel;
    }
    const schema = resolved + ".ts";
    if (path.dirname(schema) !== models || !schema.endsWith(".zod.ts")) return null;
    if (!schemaInfo(schema).exports.has(exported)) fail("unresolved direct model import " + exported);
    return { schema, target: exported };
  }

  const files = [];
  function walk(folder) {
    if (!fs.statSync(folder).isDirectory()) fail("expected endpoint directory " + folder);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isSymbolicLink()) fail("symlink inside generated endpoints " + file);
      else if (entry.isFile() && file.endsWith(".faker.ts")) files.push(file);
    }
  }
  walk(endpoints);

  const writes = [];
  let rewrittenExpressions = 0;
  function member(expr, parts) {
    for (let i = parts.length - 1; i > 0; i--) {
      if (!ts.isPropertyAccessExpression(expr) || expr.name.text !== parts[i]) return false;
      expr = expr.expression;
    }
    return ts.isIdentifier(expr) && expr.text === parts[0];
  }
  for (const file of files) {
    const sf = source(file);
    const modelsByLocal = new Map();
    const fakerLocals = new Set();
    for (const stmt of sf.statements) {
      if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
      const spec = stmt.moduleSpecifier.text;
      const clause = stmt.importClause;
      if (!clause || !clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) continue;
      for (const item of clause.namedBindings.elements) {
        if (clause.isTypeOnly || item.isTypeOnly) continue;
        const exported = (item.propertyName ?? item.name).text;
        const local = item.name.text;
        if (spec === "@faker-js/faker" && exported === "faker") {
          fakerLocals.add(local);
          continue;
        }
        const model = modelFromImport(file, spec, exported);
        if (model) {
          if (modelsByLocal.has(local)) fail("duplicate model binding " + local + " in " + file);
          modelsByLocal.set(local, model);
        }
      }
    }
    const edits = [];
    function visit(node) {
      if (ts.isCallExpression(node) &&
          [...fakerLocals].some(name => member(node.expression, [name, "helpers", "arrayElement"])) &&
          node.arguments.length === 1 && ts.isCallExpression(node.arguments[0])) {
        const values = node.arguments[0];
        if (member(values.expression, ["Object", "values"])) {
          if (values.arguments.length !== 1 || !ts.isIdentifier(values.arguments[0])) {
            fail("unsupported Object.values Faker enum expression in " + path.relative(tree, file));
          }
          const local = values.arguments[0].text;
          const imported = modelsByLocal.get(local);
          if (imported) {
            if (!schemaInfo(imported.schema).enums.has(imported.target)) {
              fail("Faker Object.values(" + local + ") is not a direct ZodEnum in " + path.relative(tree, file));
            }
            edits.push({
              start: values.getStart(sf),
              end: values.end,
              replacement: local + ".options",
            });
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);
    if (!edits.length) continue;
    let result = sf.text;
    for (const edit of edits.reverse()) {
      result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end);
    }
    writes.push({ file, result });
    rewrittenExpressions += edits.length;
  }
  for (const { file, result } of writes) fs.writeFileSync(file, result, "utf8");
  process.stdout.write(JSON.stringify({
    fakerFiles: files.length, rewrittenFiles: writes.length, rewrittenExpressions,
  }) + "\n");
}

try {
  main(process.argv[2], process.argv[3]);
} catch (error) {
  process.stderr.write(String(error?.stack ?? error) + "\n");
  process.exitCode = 1;
}
