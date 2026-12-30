import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import "../../styles/index.css";

import { AssistantChat } from "../../assistant/shell";
import { createChatStore } from "../store";
import type { ChatMessage } from "../core/conversation/parts";

/**
 * The copy button of a link. It takes no room in the sentence: the full stop stands at the link's end. Over the link, or by Tab, it comes on a ground of
 * its own at the end of the link and never leaves the bubble. Where nothing hovers (a phone) it stands in the text all the time.
 */

const REPLY = [
  "See [Services](https://example.com/services). Then [Prices](https://example.com/prices), and write to us.",
  "The whole of it is in [the terms of delivery and the return of goods in 2026](https://example.com/terms). Read them first.",
  "An address: https://example.com/a/rather/long/path/to/a/page. It goes on.",
].join("\n\n");

const adapter = { sendMessage: () => Promise.reject(new Error("nothing is sent here")) };
const message = (id: string, role: "user" | "assistant", text: string): ChatMessage => ({ id, role, parts: [{ type: "text", id: `${id}:t`, text }], status: { state: "complete" }, createdAt: Date.UTC(2026, 11, 29, 10) });

function Links({ width = 480, dir = "ltr" }: { readonly width?: number; readonly dir?: "ltr" | "rtl" }) {
  const store = createChatStore({ adapter, makeId: () => "x", now: () => 0 });
  store.load([message("u1", "user", "Is it [Services](https://example.com/services)"), message("a1", "assistant", REPLY)]);
  return (
    <div dir={dir} style={{ width, height: 420, maxWidth: "100%" }} className="flex flex-col rounded-xl border border-border bg-background ps-4 text-foreground">
      <AssistantChat adapter={adapter} store={store} readOnly={<></>} className="h-full min-h-0" />
    </div>
  );
}

const meta = {
  title: "Widgets/Chat/Link copy",
  component: Links,
  tags: ["contract"],
  parameters: { layout: "padded" },
} satisfies Meta<typeof Links>;

export default meta;
type Story = StoryObj<typeof meta>;

const EDGE = 0.5;

/** Where the sentence goes on behind a link: the box of the next character. */
function nextLetter(wrap: Element): DOMRect {
  const text = wrap.nextSibling as Text;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, 1);
  return range.getBoundingClientRect();
}

const play: Story["play"] = async ({ canvasElement }) => {
  await within(canvasElement).findByText("Prices");
  const wraps = [...canvasElement.querySelectorAll<HTMLElement>(".chat-link-wrap")];
  await expect(wraps).toHaveLength(5);
  const log = within(canvasElement).getByRole("log");
  for (const wrap of wraps) {
    const link = wrap.querySelector("a")!;
    const button = wrap.querySelector("button")!;
    const end = [...link.getClientRects()].at(-1)!;
    if (wrap.nextSibling) {
      const next = nextLetter(wrap);
      // On the link's last line, the full stop begins at its end (or it broke to the next line).
      if (Math.abs(next.top - end.top) < 8) await expect(Math.abs(next.left - end.right)).toBeLessThanOrEqual(2);
    }
    await expect(getComputedStyle(button).pointerEvents).toBe("none");
    await expect(button.getBoundingClientRect().width).toBe(0);

    const bubble = wrap.closest("[data-message-id] > * > *")!.getBoundingClientRect();
    const there = async () => {
      const box = button.getBoundingClientRect();
      await expect(box.width).toBeGreaterThan(16);
      await expect(box.left).toBeGreaterThanOrEqual(bubble.left - EDGE);
      await expect(box.right).toBeLessThanOrEqual(bubble.right + EDGE);
      // At the link's end, on its last line, and nothing lies over it.
      await expect(Math.abs(box.left - end.right)).toBeLessThan(box.width + 2);
      // One pixel is rounding: the line's height is odd with the fonts of a Mac.
      await expect(Math.abs(box.top + box.height / 2 - (end.top + end.height / 2))).toBeLessThanOrEqual(1);
      await expect(button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))).toBe(true);
    };
    await userEvent.hover(link);
    await there();
    await userEvent.unhover(link);
    await expect(button.getBoundingClientRect().width).toBe(0);
    link.focus();
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await there();
    button.blur();
    await expect(button.getBoundingClientRect().width).toBe(0);
  }
  await expect(log.scrollWidth).toBeLessThanOrEqual(log.clientWidth);
};

export const InASentence: Story = { play };
export const OnAPhonesWidth: Story = { args: { width: 320 }, play };
export const RightToLeft: Story = { args: { width: 320, dir: "rtl" }, play };
