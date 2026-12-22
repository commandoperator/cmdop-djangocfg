import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { pickConsent, readRequestHuman } from "./payload";
import { RequestHumanBlock, requestHumanRenderer } from "./request-human";

const DATA = { summary: "Wants a quote for a villa.", consent: { text: "We pass your contact to our sales team.", version: "2026-12" }, fields: ["name", "email", "phone"] as const };

describe("request_human card", () => {
  it("shows the server's consent text, the summary and only the asked fields; Send waits for consent", () => {
    const html = renderToStaticMarkup(<RequestHumanBlock data={DATA} onSubmit={async () => undefined} />);
    expect(html).toContain("We pass your contact to our sales team.");
    expect(html).toContain("Wants a quote for a villa.");
    expect(html).toContain('type="email"');
    expect(html).not.toContain("<textarea");
    expect(html).toMatch(/<button(?=[^>]*type="submit")(?=[^>]*disabled)/);
  });
  it("Send waits while the answer still streams", () => {
    const html = renderToStaticMarkup(<RequestHumanBlock data={DATA} pending onSubmit={async () => undefined} />);
    expect(html).toMatch(/<button(?=[^>]*type="submit")(?=[^>]*disabled)/);
  });
  it("the assistant renderer draws the card from raw data and the message status", () => {
    const draw = requestHumanRenderer(async () => undefined);
    const props = { part: { type: "data", kind: "request_human", data: DATA }, message: { status: { state: "complete" } } } as never;
    expect(renderToStaticMarkup(<>{draw(DATA, props)}</>)).toContain('data-block="request_human"');
    expect(draw({ summary: "no consent" }, props)).toBeNull();
  });
  it("a request stored as sent shows only that", () => {
    const html = renderToStaticMarkup(<RequestHumanBlock data={{ ...DATA, state: "sent" }} onSubmit={async () => undefined} />);
    expect(html).toContain('data-state="sent"');
    expect(html).not.toContain("<input");
  });
  it("shows the consent in the page's language, else the default text", () => {
    const consent = { text: "English", version: "1", texts: { en: "English", ru: "Русский", "pt-BR": "Português" } };
    expect(["ru", "ru-RU", "pt-BR", "pt", "de"].map((language) => pickConsent(consent, language).text)).toEqual(["Русский", "Русский", "Português", "Português", "English"]);
    expect(pickConsent(DATA.consent, "ru")).toEqual({ text: DATA.consent.text });
    expect(pickConsent(consent, "de").language).toBe("en");
    expect(readRequestHuman({ ...DATA, consent: { ...consent, texts: { ru: "Русский", de: 7 } } })?.consent.texts).toEqual({ ru: "Русский" });
  });
});
