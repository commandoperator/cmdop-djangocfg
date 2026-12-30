/* Response schemas by import(): `schema: Order` -> `schema: () => import("../models/order.zod").then((m) => m.Order)`.
 *
 * Arguments: <frontend workspace> <generated tree>
 * Runs after direct_model_imports.cjs, on generated endpoint files only. A name that an endpoint file uses as a value for its answer alone is
 * imported as a type from then on, so a page that calls the endpoint does not bring zod. A name with another use as a value stays as it was.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

function fail(message) {
  throw new Error("lazy answers: " + message);
}

function main(workspace, tree) {
  if (!workspace || !tree) fail("expected workspace and generated tree");
  const ts = createRequire(path.resolve(workspace, "package.json"))("typescript");
  const endpoints = path.resolve(tree, "endpoints");

  const files = [];
  (function walk(folder) {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && file.endsWith(".ts") && !/\.(msw|faker)\.ts$/.test(file)) files.push(file);
    }
  })(endpoints);

  const writes = [];
  let lazy = 0;
  let kept = 0;
  for (const file of files) {
    const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    if (sf.parseDiagnostics.length) fail(path.relative(tree, file) + " contains TypeScript parse diagnostics");

    // name in this file -> where it comes from
    const models = new Map();
    for (const statement of sf.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const clause = statement.importClause;
      if (!statement.moduleSpecifier.text.endsWith(".zod") || !clause || clause.isTypeOnly || !clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) continue;
      for (const item of clause.namedBindings.elements) {
        if (item.isTypeOnly) continue;
        models.set(item.name.text, { from: statement.moduleSpecifier.text, target: (item.propertyName ?? item.name).text, statement, answers: [], other: 0 });
      }
    }
    if (!models.size) continue;

    (function visit(node) {
      if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
      if (ts.isIdentifier(node) && models.has(node.text)) {
        const parent = node.parent;
        const isAnswer = ts.isPropertyAssignment(parent) && parent.initializer === node && ts.isIdentifier(parent.name) && parent.name.text === "schema" &&
          ts.isObjectLiteralExpression(parent.parent) && ts.isCallExpression(parent.parent.parent) &&
          ts.isIdentifier(parent.parent.parent.expression) && parent.parent.parent.expression.text === "djangoFetch";
        const isName = (ts.isPropertyAssignment(parent) && parent.name === node) || (ts.isPropertyAccessExpression(parent) && parent.name === node);
        if (isAnswer) models.get(node.text).answers.push(node);
        else if (!isName) models.get(node.text).other++;
      }
      ts.forEachChild(node, visit);
    })(sf);

    const edits = [];
    const statements = new Set();
    for (const [name, model] of models) {
      if (!model.answers.length || model.other) {
        if (model.answers.length) kept += model.answers.length;
        continue;
      }
      model.lazy = true;
      statements.add(model.statement);
      for (const node of model.answers) {
        edits.push({ start: node.getStart(sf), end: node.end, text: "() => import(" + JSON.stringify(model.from) + ").then((m) => m." + model.target + ")" });
        lazy++;
      }
      void name;
    }
    if (!edits.length) continue;
    for (const statement of statements) {
      const items = statement.importClause.namedBindings.elements.map((item) => {
        const text = item.getText(sf);
        return models.get(item.name.text)?.lazy && !item.isTypeOnly ? "type " + text : text;
      });
      const all = items.every((text) => text.startsWith("type "));
      edits.push({
        start: statement.getStart(sf), end: statement.end,
        text: "import " + (all ? "type " : "") + "{ " + (all ? items.map((text) => text.slice(5)) : items).join(", ") + " } from " + statement.moduleSpecifier.getText(sf) + ";",
      });
    }
    let text = sf.text;
    for (const edit of edits.sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    writes.push({ file, text });
  }
  for (const { file, text } of writes) fs.writeFileSync(file, text, "utf8");
  process.stdout.write(JSON.stringify({ files: writes.length, lazy, kept }) + "\n");
}

try {
  main(process.argv[2], process.argv[3]);
} catch (error) {
  process.stderr.write(String(error?.stack ?? error) + "\n");
  process.exitCode = 1;
}
