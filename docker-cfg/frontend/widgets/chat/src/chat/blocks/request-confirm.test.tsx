// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendRequest } from "../../assistant/session/threads/lead";
import { readRequestConfirm } from "./payload";
import { RequestConfirmBlock, requestConfirmRenderer } from "./request-confirm";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CARD = {
  id: "7d0f", text: "I would like to see the villa on Saturday.", contact: ["a•••@example.com"],
  recipient: "Our agents", recipients: { en: "Our agents", de: "Unsere Makler" }, about: { slug: "v7", label: "Villa 7" },
  consent: { text: "We pass this to our team.", version: "3" }, write_url: "/ask/v7",
};
let host: HTMLDivElement;
let root: Root;
const draw = (raw: object, onSend: React.ComponentProps<typeof RequestConfirmBlock>["onSend"], pending = false) =>
  act(() => root.render(<RequestConfirmBlock data={readRequestConfirm(raw)!} onSend={onSend} pending={pending} />));
const button = () => host.querySelector<HTMLButtonElement>('button[type="submit"]');
const press = () => act(async () => button()!.click());

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("request_confirm card", () => {
  it("shows exactly what goes, to whom and with which contact, and nothing to edit", () => {
    draw(CARD, vi.fn());
    for (const shown of [CARD.text, "Our agents", "a•••@example.com", "Villa 7", "We pass this to our team."]) expect(host.textContent).toContain(shown);
    expect(host.querySelector("input, textarea")).toBeNull();
    expect(host.querySelector("a")!.getAttribute("href")).toBe("/ask/v7");
    expect(button()!.disabled).toBe(false);
  });

  it("one press sends the agreement and never the text; the button is gone afterwards", async () => {
    const onSend = vi.fn(async () => ({ state: "sent" as const, reference: "INQ-7" }));
    draw(CARD, onSend);
    await press();
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]).toEqual([expect.objectContaining({ consent: true, consent_version: "3", page: "/" })]);
    expect(JSON.stringify(onSend.mock.calls[0])).not.toContain("villa on Saturday");
    expect(host.textContent).toContain("INQ-7");
    expect(button()).toBeNull();
  });

  it("waits for the end of the answer, and for a contact the account lacks", async () => {
    draw(CARD, vi.fn(), true);
    expect(button()!.disabled).toBe(true);
    const onSend = vi.fn(async () => ({ state: "sent" as const }));
    draw({ ...CARD, contact: [], asks: ["email", "phone"] }, onSend);
    expect(button()!.disabled).toBe(true);
    const phone = host.querySelector<HTMLInputElement>('input[type="tel"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(phone, " +1 555 0100 ");
      phone.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press();
    expect(onSend.mock.calls[0]).toEqual([expect.objectContaining({ contact: { phone: "+1 555 0100" } })]);
  });

  it.each([
    [{ status: 503, code: "unavailable" }, "Could not send. Try again.", false],
    [{ status: 409, code: "running" }, "Could not send. Try again.", false],
    [{ status: 409, code: "superseded" }, "This card can no longer be sent.", false],
    [{ status: 429, code: "rate_limited" }, "Too many requests today.", false],
  ])("%o says why and keeps the button", async (error, words) => {
    draw(CARD, async () => { throw error; });
    await press();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain(words);
    expect(button()!.disabled).toBe(false);
  });

  it("a refusal shows the project's reason and ends the card; a stored one looks the same", async () => {
    draw(CARD, async () => ({ state: "refused", reason: "No longer for sale." }));
    await press();
    expect(host.textContent).toContain("No longer for sale.");
    expect(button()).toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    draw({ ...CARD, state: "refused", reason: "Gone." }, vi.fn());
    expect(host.textContent).toContain("Gone.");
    expect(button()).toBeNull();
  });

  it("not now: the reason is shown and the same card can be sent again", async () => {
    const answers = [{ state: "later" as const, reason: "Too many within the hour." }, { state: "sent" as const, reference: "INQ-9" }];
    draw(CARD, async () => answers.shift()!);
    await press();
    expect(host.querySelector('[role="alert"]')!.textContent).toBe("Too many within the hour.");
    expect(button()!.disabled).toBe(false);
    await press();
    expect(host.textContent).toContain("INQ-9");
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("draws nothing it could not send, and no link that is not one", () => {
    expect(readRequestConfirm({ text: "x" })).toBeNull();
    expect(readRequestConfirm({ ...CARD, consent: { text: "no version" } })).toBeNull();
    for (const url of ["javascript:alert(1)", "//evil.test", "/\\evil.test", "http://x.test"]) expect(readRequestConfirm({ ...CARD, write_url: url })!.writeUrl).toBeUndefined();
    const draw2 = requestConfirmRenderer(vi.fn());
    expect(draw2({}, { message: { status: { state: "complete" } } } as never)).toBeNull();
  });

  it("goes to the request's own address with the bearer", async () => {
    const call = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ state: "sent" }), { status: 200 }));
    const base = { baseUrl: "https://api.test", mount: "/cfg/chat", threadId: "t1", requestId: "7d0f", body: { consent: true }, getToken: () => "tok" };
    expect(await sendRequest({ ...base, fetch: call as never })).toEqual({ state: "sent" });
    expect(call.mock.calls[0]![0]).toBe("https://api.test/cfg/chat/threads/t1/requests/7d0f/");
    expect((call.mock.calls[0]![1].headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });
});
