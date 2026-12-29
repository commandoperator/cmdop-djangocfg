import { describe, expect, it } from "vitest";

import { CHAT_DICTIONARIES } from "../../../i18n";
import type { MessagePart } from "../../core/conversation/parts";
import { foldedLine } from "../../core/run/line";
import { stepPhrase } from "../../core/run/phrase";
import { selectRun, stepTitle } from "../../core/run/view";
import { lineText, lineWords, runSummary } from "./summary";
import { step } from "./stories/steps";

const title = (s: Parameters<typeof stepTitle>[0]) => stepTitle(s, undefined, (k) => k);
const spoken = (ms: number) => say([step("s1", { started_ms: 0, duration_ms: ms })]).text;
const say = (parts: Parameters<typeof selectRun>[0], language: keyof typeof CHAT_DICTIONARIES = "en") => runSummary(selectRun(parts), CHAT_DICTIONARIES[language], language, title);

describe("the collapsed line", () => {
  it("names the live step while it works, and counts nothing", () => {
    expect(say([step("s1"), step("s2", { status: "running", label: "Reading 3 emails" })])).toEqual({ text: "Reading 3 emails…", tone: "live" });
  });

  it("does not double an ellipsis the server already wrote", () => {
    expect(say([step("s1", { status: "running", label: "Reading…" })]).text).toBe("Reading…");
  });

  it("settled: only how long it worked, never a tool count", () => {
    expect(say([step("s1", { started_ms: 0, duration_ms: 4000 }), step("s2", { started_ms: 4000, duration_ms: 6000 })])).toEqual({ text: "Worked for 10s", tone: "ok" });
  });

  it("rounds to whole seconds (never 0s), and switches to minutes", () => {
    expect(spoken(400)).toBe("Worked for 1s");
    expect(spoken(12_400)).toBe("Worked for 12s");
    expect(spoken(65_000)).toBe("Worked for 1m 5s");
  });

  it("says just Worked when the server sent no timing", () => {
    expect(say([step("s1")]).text).toBe("Worked");
  });

  it("a failed call is counted after the time, in warning tone", () => {
    expect(say([step("s1", { started_ms: 0, duration_ms: 10_000 }), step("s2", { status: "error" })])).toEqual({ text: "Worked for 10s · 1 failed", tone: "warn" });
  });

  it("a stopped turn says Stopped and keeps the count", () => {
    expect(say([step("s1"), step("s2", { status: "cancelled" })])).toEqual({ text: "Stopped · 2 tools", tone: "muted" });
  });

  it("uses the language's plural (Russian: one, few, many)", () => {
    const tools = (n: number) => say(Array.from({ length: n }, (_, i) => step(`s${i + 1}`, { status: "cancelled" })), "ru").text;
    expect(tools(1)).toContain("1 инструмент");
    expect(tools(2)).toContain("2 инструмента");
    expect(tools(5)).toContain("5 инструментов");
  });

  const site = (name: string, over: Record<string, unknown> = {}) => ({ name: undefined, role: "read", redaction: "omitted", place: { kind: "site", name }, started_ms: 0, duration_ms: 8000, ...over });
  const refused = { status: "error", error: { code: "not_opened", retryable: false } };
  const line = (parts: MessagePart[], language: keyof typeof CHAT_DICTIONARIES = "en", complete = false) => {
    const words = lineWords(CHAT_DICTIONARIES[language]);
    const folded = foldedLine(selectRun(parts, complete), words, (s, part) => stepPhrase(s, words, undefined, undefined, part));
    return [lineText(folded, CHAT_DICTIONARIES[language], language), folded.tone];
  };

  it("names the first place and counts the others once each, in words for a screen reader", () => {
    expect(line([step("s1", site("example.com")), step("s2", site("docs.example.org")), step("s3", site("example.com")), step("s4", site("a.example"))])).toEqual(["Read example.com and 2 more · 8s", "ok"]);
  });

  // MUTANT: leave a refused page to the list -> a confident answer stands over a page nobody saw.
  it("always names what was not read, by code", () => {
    expect(line([step("s1", site("shop.example", refused))])).toEqual(["Not read: shop.example · 8s", "refused"]);
    expect(line([step("s1", site("example.com")), step("s2", site("shop.example", refused))])).toEqual(["Read example.com · 8s · not read: shop.example", "ok"]);
    expect(line([step("s1", site("example.com")), ...["a.example", "b.example", "c.example"].map((name, i) => step(`s${i + 2}`, site(name, refused)))])[0]).toBe("Read example.com · 8s · not read: a.example, b.example and 1 more");
    expect(line([step("s1", site("shop.example", refused))], "de")[0]).toBe("Nicht gelesen: shop.example · 8 s");
  });

  it("a site of which one page did not open was read in part", () => {
    expect(line([step("s1", site("example.com")), step("s2", site("example.com", refused))])[0]).toBe("Read part of example.com · 8s");
    expect(line([step("s1", site("example.com", { place: { kind: "site", name: "example.com", partial: true } }))])[0]).toBe("Read part of example.com · 8s");
  });

  it("a change wins over reading, a failure is counted, a stop names where it stopped", () => {
    expect(line([step("s1", site("example.com")), step("s2", { name: undefined, role: "propose", place: { kind: "letter", name: "the offer for Ann" } })])[0]).toBe("Prepared the offer for Ann and 1 more · 8s");
    expect(line([step("s1", site("example.com")), step("s2", { name: undefined, role: "write", status: "error" })])).toEqual(["Read example.com · 8s · 1 failed", "ok"]);
    expect(line([step("s1", site("example.com", { status: "cancelled", duration_ms: undefined }))])).toEqual(["Stopped · example.com", "muted"]);
  });

  // MUTANT: lead with the page that was read -> red words over a site that did nothing wrong, and a letter believed sent.
  it("names the change that did not happen, before anything that was read", () => {
    const letter = (over: object = {}) => ({ name: undefined, role: "write", status: "error", place: { kind: "letter", name: "the offer for Ann" }, ...over });
    expect(line([step("s1", site("example.com")), step("s2", letter())])).toEqual(["Not done: the offer for Ann · 8s", "warn"]);
    expect(line([step("s1", letter()), step("s2", { name: "x", status: "error" })])[0]).toBe("Not done: the offer for Ann · 1 failed");
    expect(line([step("s1", site("shop.example", refused)), step("s2", letter({ status: "timeout" }))])[0]).toBe("Not done: the offer for Ann · 8s · not read: shop.example");
  });

  // MUTANT: read a step closed by the turn's end as a stop -> "Stopped" over a finished answer.
  it("a server that loses a step's end stops nothing, and nothing is claimed of that step", () => {
    const lost = step("s2", site("docs.example.org", { status: "cancelled", duration_ms: undefined }));
    expect(line([step("s1", site("example.com")), lost], "en", true)).toEqual(["Read example.com · 8s", "ok"]);
    expect(line([lost], "en", true)[0]).not.toMatch(/Stopped|Read/);
    expect(line([step("s1", site("example.com")), lost])[0]).toBe("Stopped · example.com");
  });

  it("a search without a name is only a search; the time of the answer itself is not counted", () => {
    const search = step("s2", { name: undefined, role: "retriever", place: { kind: "search" }, started_ms: 500, duration_ms: 1500 });
    const writing = step("s3", { kind: "model", name: "m", started_ms: 2000, duration_ms: 30_000 });
    expect(line([step("s1", { kind: "model", name: "m", started_ms: 0, duration_ms: 500 }), search, writing])[0]).toBe("Searched · 2s");
  });

  it("the pages a tool opened by itself speak for the tool", () => {
    const parent = step("s1", { name: undefined, role: "read", status: "ok" });
    expect(line([parent, step("s2", site("example.com", { parent_id: "s1" })), step("s3", site("docs.example.org", { parent_id: "s1" })), step("s4", { name: "inner", parent_id: "s1" })])[0]).toBe("Read example.com and 1 more · 8s");
  });
});
