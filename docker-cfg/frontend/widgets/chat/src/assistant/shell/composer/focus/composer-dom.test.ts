import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The shell's composer behaviour finds the chat's composer by two DOM facts:
 * the `.composer-box` frame, and the `.composer-mic` and `.composer-main` buttons. In one package that is a coupling between two
 * folders, and a rename on either side breaks dictation, focus and the caret
 * with no error: the selector just matches nothing.
 *
 * Reads sources as strings, like `voice.test.ts`, because the point is that
 * both sides name the same strings, not what either renders.
 */
const SRC = join(import.meta.dirname, "../../../..");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

describe("the shell reads the composer's DOM", () => {
  const nodes = read("assistant/shell/composer/focus/use-composer-nodes.ts");
  const main = read("assistant/shell/composer/focus/use-main-button.ts");
  const row = read("assistant/shell/composer/dictation/dictation-row.tsx");
  const chatComposer = read("chat/ui/chat/composer.tsx");

  it("the frame class the shell closes over is the one the chat draws", () => {
    expect(nodes).toContain(".composer-box");
    expect(chatComposer).toContain("composer-box ");
  });

  it("the microphone and the main button are the ones the chat draws, and the row has a main button too", () => {
    expect(nodes).toContain(".composer-mic");
    expect(chatComposer).toContain('className="composer-mic"');
    expect(main).toContain(".composer-main");
    expect(chatComposer).toContain("composer-main");
    expect(row).toContain("composer-main");
  });
});
