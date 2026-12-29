import assert from "node:assert/strict";
import { test } from "vitest";

import fixture from "./objects.fixture.json";
import { readActions } from "./card";

test("the shared fixture parses as sent", () => {
  assert.deepEqual(readActions(fixture.actions), fixture.actions);
});

test("a button needs an address and words; at most three; no button, no block", () => {
  const link = { href: "/a", label: "A" };
  assert.deepEqual(readActions({ links: [link, { href: "/b" }, { label: "C" }, null, link, link, link] })?.links.length, 3);
  for (const bad of [null, "x", {}, { links: "x" }, { links: [] }, { links: [{ href: "/b" }], note: "n" }, { links: [{ href: "javascript:alert(1)", label: "Bad" }], note: "n" }]) assert.equal(readActions(bad), null);
});

test("words and addresses per language are kept, an unsafe address is not", () => {
  const link = { href: "/en/a", label: "A", hrefs: { en: "/en/a", de: "/de/a", fr: "javascript:alert(1)" }, labels: { en: "A", de: "Ä", ru: 7 } };
  assert.deepEqual(readActions({ links: [link], note: "Next", notes: { de: "Weiter" } }), {
    links: [{ href: "/en/a", label: "A", hrefs: { en: "/en/a", de: "/de/a" }, labels: { en: "A", de: "Ä" } }],
    note: "Next",
    notes: { de: "Weiter" },
  });
});
