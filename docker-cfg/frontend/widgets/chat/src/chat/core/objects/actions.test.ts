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
