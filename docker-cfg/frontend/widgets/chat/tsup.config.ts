import { defineConfig } from "tsup";

// Built JS for the framework-free entries only, so plain Node (`node --test`, scripts) can import them from
// node_modules, where it never strips types. Every other entry stays TypeScript source for bundlers.
// Types keep pointing at src (package.json "types" condition), so no d.ts build is needed.
export default defineConfig({
  entry: { core: "src/chat/core/index.ts", wire: "src/assistant/wire/index.ts" },
  format: ["esm"],
  outDir: "dist",
  target: "es2022",
  platform: "neutral",
  sourcemap: true,
  dts: false,
  splitting: false,
  external: [/^@djangocfg\//],
  outExtension: () => ({ js: ".mjs" }),
});
