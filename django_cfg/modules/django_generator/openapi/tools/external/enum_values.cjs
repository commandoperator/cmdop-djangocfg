/* The values of each enum in a file without zod: `export const StatusEnumValues = ["new", "done"] as const satisfies readonly StatusEnum[];`
 *
 * Arguments: <frontend workspace> <generated tree>
 * Reads the plain `export const X = zod.enum([...])` that Orval writes, so it runs before light_schemas.cjs. Writes <tree>/enum-values.ts,
 * or nothing when there is no enum.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

function main(workspace, tree) {
  if (!workspace || !tree) throw new Error("enum values: expected workspace and generated tree");
  const ts = createRequire(path.resolve(workspace, "package.json"))("typescript");
  const models = path.resolve(tree, "models");
  const found = [];
  for (const name of fs.readdirSync(models).filter((file) => file.endsWith(".zod.ts")).sort()) {
    const file = path.join(models, name);
    const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const types = new Set(sf.statements.filter(ts.isTypeAliasDeclaration).map((statement) => statement.name.text));
    for (const statement of sf.statements) {
      if (!ts.isVariableStatement(statement) || !statement.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword)) continue;
      for (const { name: id, initializer } of statement.declarationList.declarations) {
        // `zod.enum([...])`, with or without `.describe(...)` behind it. Anything else (nullable, optional) is not a plain list.
        let call = initializer;
        while (call && ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === "describe") call = call.expression.expression;
        if (!call || !ts.isIdentifier(id) || !types.has(id.text) || !ts.isCallExpression(call) || call.expression.getText(sf) !== "zod.enum") continue;
        const [list] = call.arguments;
        if (!list || !ts.isArrayLiteralExpression(list) || !list.elements.every(ts.isStringLiteral)) continue;
        found.push({ name: id.text, from: "./models/" + name.slice(0, -3), values: list.elements.map((element) => element.text) });
      }
    }
  }
  if (found.length) {
    const lines = found.map(({ name, from }) => `import type { ${name} } from ${JSON.stringify(from)};`);
    lines.push("", "// The values of each enum, for a list of choices. `XEnum.enum` and `XEnum.options` say the same and bring zod to the page.");
    for (const { name, values } of found) lines.push(`export const ${name}Values = ${JSON.stringify(values)} as const satisfies readonly ${name}[];`);
    fs.writeFileSync(path.join(tree, "enum-values.ts"), lines.join("\n") + "\n", "utf8");
  }
  process.stdout.write(JSON.stringify({ enums: found.length }) + "\n");
}

try {
  main(process.argv[2], process.argv[3]);
} catch (error) {
  process.stderr.write(String(error?.stack ?? error) + "\n");
  process.exitCode = 1;
}
