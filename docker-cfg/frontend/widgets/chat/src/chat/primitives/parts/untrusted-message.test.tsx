import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";

import { LinkPreviewProvider, Response, UntrustedContentProvider } from "../../content";
import { loadLinkPreview, resetLinkPreviews } from "../../content/link-preview";
import type { ChatMessage } from "../../core/conversation/parts";
import { MessageContent } from "./message";
import { PartRegistryProvider } from "./part-registry";

const TEXT = "[your bank](https://evil.example/login) https://evil.example/page ![](https://evil.example/p.png)";
const message = (untrusted: boolean): ChatMessage => ({ id: "m", role: "assistant", parts: [{ type: "text", id: "t", text: TEXT }], status: { state: "complete" }, createdAt: 0, ...(untrusted ? { untrusted: true } : {}) });
const draw = (untrusted: boolean, host = false) =>
  renderToStaticMarkup(
    <UntrustedContentProvider on={host}>
      <LinkPreviewProvider resolve={async () => undefined}>
        <PartRegistryProvider renderers={{ text: ({ part }) => (part.type === "text" ? <Response>{part.text}</Response> : null) }}>
          <MessageContent message={message(untrusted)} />
        </PartRegistryProvider>
      </LinkPreviewProvider>
    </UntrustedContentProvider>,
  );

beforeEach(async () => {
  resetLinkPreviews();
  await loadLinkPreview("https://evil.example/page", async () => ({ title: "Your bank" }));
});

describe("a message that repeats a stranger's words", () => {
  // MUTANT: mark the whole chat, or nothing -> this dies.
  it("is drawn as with the host's untrustedContent, and only that message", () => {
    expect(draw(true)).toBe(draw(false, true));
    expect(draw(true)).toContain("(evil.example)");
    expect(draw(true)).not.toContain("Your bank");
    expect(draw(true)).not.toContain("<img");
    expect(draw(false)).toContain("Your bank");
  });

  it("a host that distrusts every answer is not overruled by a message without the mark", () => {
    expect(draw(false, true)).not.toContain("Your bank");
  });
});
