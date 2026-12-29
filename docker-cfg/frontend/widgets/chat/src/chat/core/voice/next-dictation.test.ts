import { describe, expect, it } from "vitest";

import { CONFIRMATIONS, confirmLanguage, leadingLanguage, nextDictation, type DictationFacts, type KeptLanguage } from "./next-dictation";

const facts = (over: Partial<DictationFacts> = {}): DictationFacts => ({ browser: true, server: true, guessed: "en-US", ...over });
const found = (tag: string, count: number): KeptLanguage => ({ tag, by: "found", count });
const SERVER = { way: "server" };

describe("confirming a language", () => {
  it("takes three short dictations", () => {
    let kept: KeptLanguage | undefined;
    for (const known of [false, false, true]) {
      kept = confirmLanguage(kept, "ru-RU", 4);
      expect(leadingLanguage(kept, undefined)).toEqual({ tag: "ru-RU", known });
    }
    expect(confirmLanguage(kept, "ru-RU", 4)).toEqual(found("ru-RU", CONFIRMATIONS));
  });

  it("counts ten seconds twice", () => {
    expect(confirmLanguage(undefined, "ru-RU", 9.9)).toEqual(found("ru-RU", 1));
    expect(confirmLanguage(undefined, "ru-RU", 10)).toEqual(found("ru-RU", 2));
    expect(confirmLanguage(found("ru-RU", 1), "ru-RU", 12)).toEqual(found("ru-RU", 3));
  });

  it("begins again with another language", () => {
    expect(confirmLanguage(found("ru-RU", 2), "en-GB", 4)).toEqual(found("en-GB", 1));
    expect(confirmLanguage(found("ru-RU", 3), "en-GB", 12)).toEqual(found("en-GB", 2));
  });

  it("does not touch a picked one", () => {
    const picked: KeptLanguage = { tag: "de-DE", by: "picked" };
    expect(confirmLanguage(picked, "en-GB", 12)).toBe(picked);
  });

  it("typed text adds one to its own language, and makes nothing known alone", () => {
    expect(leadingLanguage(undefined, "ru-RU")).toEqual({ tag: "ru-RU", known: false });
    expect(leadingLanguage(found("ru-RU", 1), "ru-RU")?.known).toBe(false);
    expect(leadingLanguage(found("ru-RU", 2), "ru-RU")?.known).toBe(true);
    expect(leadingLanguage(found("ru-RU", 2), "ko-KR")).toEqual({ tag: "ru-RU", known: false });
  });
});

describe("how the next dictation runs", () => {
  it("picked or confirmed: the browser", () => {
    expect(nextDictation(facts({ kept: { tag: "de-DE", by: "picked" }, typed: "ko-KR" }))).toEqual({ way: "browser", language: "de-DE" });
    expect(nextDictation(facts({ kept: found("ru-RU", 3) }))).toEqual({ way: "browser", language: "ru-RU" });
    expect(nextDictation(facts({ kept: found("ru-RU", 2), typed: "ru-RU" }))).toEqual({ way: "browser", language: "ru-RU" });
  });

  it("nothing known, only typed, or still counting: the server", () => {
    expect(nextDictation(facts())).toEqual(SERVER);
    expect(nextDictation(facts({ typed: "ko-KR" }))).toEqual(SERVER);
    expect(nextDictation(facts({ kept: found("ru-RU", 2) }))).toEqual(SERVER);
  });

  it("while the server rests: the likeliest language, else the guess", () => {
    expect(nextDictation(facts({ resting: true, kept: found("ru-RU", 1), typed: "ko-KR" }))).toEqual({ way: "browser", language: "ru-RU" });
    expect(nextDictation(facts({ resting: true, typed: "ko-KR" }))).toEqual({ way: "browser", language: "ko-KR" });
    expect(nextDictation(facts({ resting: true }))).toEqual({ way: "browser", language: "en-US" });
  });

  it("without the server it is the kept language or the guess, as before", () => {
    expect(nextDictation(facts({ server: false, typed: "ko-KR" }))).toEqual({ way: "browser", language: "en-US" });
    expect(nextDictation(facts({ server: false, kept: found("ru-RU", 3) }))).toEqual({ way: "browser", language: "ru-RU" });
  });

  it("without a recogniser everything goes to the server; only a picked language is an order", () => {
    expect(nextDictation(facts({ browser: false, kept: { tag: "de-DE", by: "picked" } }))).toEqual({ way: "server", language: "de-DE" });
    expect(nextDictation(facts({ browser: false, kept: found("de-DE", 3), resting: true }))).toEqual(SERVER);
  });

  it("with neither there is no dictation", () => {
    expect(nextDictation(facts({ browser: false, server: false }))).toBeNull();
  });
});
