import { describe, expect, it } from "vitest";

import { CHAT_DICTIONARIES } from "../../../i18n";
import { step } from "../../ui/run/stories/steps";
import { lineWords } from "../../ui/run/summary";
import { phraseText, stepPhrase, stepVerb, type PhraseWords } from "./phrase";
import { selectRun } from "./view";

const wordsOf = (language: keyof typeof CHAT_DICTIONARIES): PhraseWords => ({ ...lineWords(CHAT_DICTIONARIES[language]), kind: (k) => `<${k}>` });
const words = wordsOf("en");
const first = (parts: Parameters<typeof selectRun>[0]) => selectRun(parts).steps[0]!;

describe("stepVerb", () => {
  // MUTANT: guess from the tool's name -> "Searching" stands over find_or_create_client, which creates.
  it("reads the kind of work from the place and the role, never from the tool's name", () => {
    expect(stepVerb(first([step("s1", { name: "find_or_create_client" })]))).toBe("other");
    expect(stepVerb(first([step("s1", { role: "read" })]))).toBe("read");
    expect(stepVerb(first([step("s1", { role: "retriever" })]))).toBe("search");
    expect(stepVerb(first([step("s1", { role: "propose" })]))).toBe("prepare");
    expect(stepVerb(first([step("s1", { role: "retriever", place: { kind: "document", name: "Delivery" } })]))).toBe("read");
    expect(stepVerb(first([step("s1", { role: "write", place: { kind: "record", name: "Order 1042" } })]))).toBe("write");
    expect(stepVerb(first([step("s1", { role: "write", place: { kind: "letter" } })]))).toBe("prepare");
    expect(stepVerb(first([step("s1", { place: { kind: "galaxy", name: "M31" } })]))).toBe("other");
    expect(stepVerb(first([{ type: "reasoning", id: "r", text: "" }]))).toBe("think");
  });
});

describe("stepPhrase", () => {
  it("a server label is the whole sentence, and the host's map comes first", () => {
    const s = first([step("s1", { name: "kb_search", label: "Searching the knowledge base" })]);
    expect(stepPhrase(s, words, undefined, "Ignored")).toMatchObject({ before: "Searching the knowledge base", after: "" });
    expect(phraseText(stepPhrase(s, words, { kb_search: "Looking it up" }, undefined))).toBe("Looking it up");
  });

  it("with no label a template speaks, around a server-named object", () => {
    const s = first([step("s1", { name: "read_page", role: "read" })]);
    expect(stepPhrase(s, words, undefined, "Sales")).toEqual({ before: "Read ", object: "Sales", after: "", named: true });
    // No name from the server: the tool's own readable name, plain (not a named chip).
    expect(stepPhrase(s, words, undefined, undefined)).toMatchObject({ object: "read_page", named: false });
  });

  it("uses the live form while the step runs", () => {
    const s = first([step("s1", { name: "search_pages", role: "retriever", status: "running" })]);
    expect(phraseText(stepPhrase(s, words, undefined, "Projects"))).toBe("Searching Projects");
  });

  it("puts the object where the language wants it", () => {
    const p = stepPhrase(first([step("s1", { name: "read_page", role: "read" })]), wordsOf("ja"), undefined, "Sales");
    expect(p).toMatchObject({ before: "", object: "Sales", after: " を読み取りました" });
  });

  it("a thought is named by its summary, else Thought / Thinking…; other kinds by their generic word", () => {
    const thought = (meta: object, streaming: boolean) => first([{ type: "reasoning", id: "r", text: "", streaming, meta }]);
    expect(phraseText(stepPhrase(thought({ summary: "Considering user needs" }, false), words, undefined, undefined))).toBe("Considering user needs");
    expect(phraseText(stepPhrase(thought({}, false), words, undefined, undefined))).toBe("Thought");
    expect(phraseText(stepPhrase(thought({}, true), words, undefined, undefined))).toBe("Thinking…");
    expect(phraseText(stepPhrase(first([step("s1", { kind: "approval", name: undefined })]), words, undefined, undefined))).toBe("<approval>");
  });

  const say = (over: Record<string, unknown>, language: keyof typeof CHAT_DICTIONARIES = "en") => phraseText(stepPhrase(first([step("s1", { name: undefined, ...over })]), wordsOf(language), undefined, undefined));

  it("a place is said in the reader's language, ahead of the author's label", () => {
    const place = { kind: "site", name: "example.com" };
    expect(say({ place, label: "Opening a page", status: "running" })).toBe("Reading example.com");
    expect(say({ place, label: "Opening a page" }, "de")).toBe("example.com gelesen");
    expect(say({ place: { ...place, partial: true } })).toBe("Read part of example.com");
    expect(say({ place: { kind: "letter", name: "the offer for Ann" }, status: "running" })).toBe("Preparing the offer for Ann");
  });

  // MUTANT: take the past tense for every settled step -> "Read shop.example" stands over a page nobody saw.
  it("never says that a page was read which did not open, nor that a failed or stopped step did its work", () => {
    const place = { kind: "site", name: "shop.example" };
    for (const over of [{ status: "ok", error: { code: "not_opened" } }, { status: "error", error: { code: "not_opened" } }, { status: "timeout" }]) expect(say({ place, ...over })).toBe("Not read: shop.example");
    expect(say({ place, status: "cancelled" })).toBe("Reading shop.example");
    expect(say({ place: { kind: "letter", name: "the offer" }, status: "error" })).toBe("Not done: the offer");
    expect(say({ place: { kind: "letter", name: "the offer" }, status: "cancelled" })).toBe("Preparing the offer");
    expect(say({ status: "error", error: { code: "not_opened" }, place: { kind: "site" } })).toBe("Not read");
  });

  it("without a name the bare verb speaks, and undeclared work is only work", () => {
    expect(say({ place: { kind: "search" }, status: "running" })).toBe("Searching");
    expect(say({ role: "read", label: undefined })).toBe("Read");
    expect(say({ status: "running" })).toBe("Working…");
  });

  it("the model's own step is thinking, in every language, whatever English word the server sent", () => {
    expect(say({ kind: "model", label: "Thinking", status: "running" }, "ru")).toBe("Думаю…");
  });
});
