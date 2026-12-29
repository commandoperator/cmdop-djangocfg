/* Make generated Zod schemas light for a browser, using the pinned TypeScript AST.
 *
 * Arguments: <frontend workspace> <generated tree>
 * Two changes in models/*.zod.ts, neither of which touches a type or a check:
 *
 * 1. `.describe("...")` becomes a JSDoc comment on the field, the schema and its type. An editor shows it there; a
 *    browser has no use for it and used to download every text.
 * 2. A schema is built inside one call marked pure. `zod.object({...})` at the top of a module is a call a bundler has
 *    to keep, because it cannot know that nothing else happens in it: every schema of a client went to every page.
 *
 * Called after the steps that read the plain `zod.enum([...])` shape, before Prettier. Unknown shapes stop generation
 * before the output is published.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

function fail(message) {
  throw new Error("light schemas: " + message);
}

function main(workspace, tree) {
  if (!workspace || !tree) fail("expected workspace and generated tree");
  const ts = createRequire(path.resolve(workspace, "package.json"))("typescript");
  const models = path.resolve(tree, "models");
  const report = { models: 0, descriptions: 0, pure: 0 };
  const writes = [];

  const jsdoc = (text) => {
    const lines = text.replaceAll("*/", "*\\/").split(/\r?\n/).map((line) => line.trimEnd());
    return lines.length === 1 ? `/** ${lines[0]} */\n` : `/**\n${lines.map((l) => (l ? ` * ${l}` : " *")).join("\n")}\n */\n`;
  };

  for (const name of fs.readdirSync(models).filter((file) => file.endsWith(".zod.ts")).sort()) {
    const file = path.join(models, name);
    const input = fs.readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, input, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    if (sf.parseDiagnostics.length) fail(name + " contains TypeScript parse diagnostics");
    report.models += 1;

    const zod = new Set();
    for (const statement of sf.statements) {
      if (!ts.isImportDeclaration(statement) || statement.moduleSpecifier.text !== "zod") continue;
      const bindings = statement.importClause?.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) zod.add(bindings.name.text);
      else for (const item of bindings?.elements ?? []) zod.add(item.name.text);
    }
    const chainRoot = (node) => {
      while (ts.isCallExpression(node) || ts.isPropertyAccessExpression(node)) node = node.expression;
      return node;
    };
    const isDescribe = (node) =>
      ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "describe" &&
      ts.isIdentifier(chainRoot(node)) && zod.has(chainRoot(node).text);

    const edits = [];
    /* Cuts the descriptions out of `node` and returns the one of the schema itself. Zod keeps the last call, which is
     * the outermost. A list or a union has none of its own at times: then the first one inside stands for it. */
    function lighten(node) {
      let own;
      const visit = (at) => {
        if (ts.isPropertyAssignment(at)) {
          const text = lighten(at.initializer);
          if (text) edits.push({ start: at.getStart(sf), end: at.getStart(sf), text: jsdoc(text) });
          return;
        }
        if (isDescribe(at)) {
          const [text] = at.arguments;
          if (at.arguments.length !== 1 || !ts.isStringLiteralLike(text)) fail("unsupported describe() in " + name);
          own ??= text.text;
          edits.push({ start: at.expression.expression.end, end: at.end, text: "" });
          report.descriptions += 1;
          visit(at.expression.expression);
          return;
        }
        ts.forEachChild(at, visit);
      };
      visit(node);
      return own;
    }
    const calls = (node) =>
      ts.isCallExpression(node) || ts.isNewExpression(node) || Boolean(ts.forEachChild(node, (child) => calls(child) || undefined));

    const texts = new Map();
    for (const statement of sf.statements) {
      const start = statement.getStart(sf);
      if (ts.isTypeAliasDeclaration(statement)) {
        const text = texts.get(statement.name.text);
        if (text) edits.push({ start, end: start, text: jsdoc(text) });
        continue;
      }
      if (!ts.isVariableStatement(statement)) continue;
      for (const { name: variable, initializer } of statement.declarationList.declarations) {
        if (!initializer || !calls(initializer)) continue;
        const from = initializer.getStart(sf);
        // Pushed around the cuts: edits at one place are applied in this order.
        edits.push({ start: from, end: from, text: "/* @__PURE__ */ (() => (" });
        const text = lighten(initializer);
        edits.push({ start: initializer.end, end: initializer.end, text: "))()" });
        report.pure += 1;
        if (!text) continue;
        texts.set(variable.text, text);
        edits.push({ start, end: start, text: jsdoc(text) });
      }
    }
    if (!edits.length) continue;
    let output = "";
    let at = 0;
    for (const edit of edits.map((e, i) => ({ ...e, i })).sort((a, b) => a.start - b.start || a.end - b.end || a.i - b.i)) {
      if (edit.start < at) fail("overlapping edits in " + name);
      output += input.slice(at, edit.start) + edit.text;
      at = edit.end;
    }
    writes.push({ file, output: output + input.slice(at) });
  }
  if (!report.models) fail("no generated models/*.zod.ts");
  for (const { file, output } of writes) fs.writeFileSync(file, output, "utf8");
  process.stdout.write(JSON.stringify(report) + "\n");
}

try {
  main(process.argv[2], process.argv[3]);
} catch (error) {
  process.stderr.write(String(error?.stack ?? error) + "\n");
  process.exitCode = 1;
}
