import assert from "node:assert/strict";
import { test } from "vitest";

import fixture from "./objects.fixture.json";
import { amountText, breakdownDigits, readBreakdown } from "./card";

test("the shared fixture parses as sent", () => {
  const data = readBreakdown(fixture.breakdown)!;
  assert.equal(data.title, "Order 1042: standing desk, delivered and assembled");
  assert.equal(data.total, 854);
  assert.equal(data.lines.length, 5);
  assert.equal(data.lines[1]!.note, "Courier, 3 to 5 working days");
  assert.equal(data.more?.label, "Open the order");
});

test("malformed payloads draw nothing; bad lines are dropped", () => {
  assert.equal(readBreakdown({ currency: "USD", total: 1, lines: [{ label: "a", amount: 1 }] }), null); // no title
  assert.equal(readBreakdown({ title: "t", currency: "dollars", total: 1, lines: [{ label: "a", amount: 1 }] }), null);
  assert.equal(readBreakdown({ title: "t", currency: "USD", lines: [{ label: "a", amount: 1 }] }), null); // no total
  assert.equal(readBreakdown({ title: "t", currency: "USD", total: 1, lines: [{ label: "a" }] }), null); // no usable line
  const data = readBreakdown({ title: "t", currency: "usd", total: 3, lines: [{ label: "a", amount: 1 }, { amount: 2 }, { label: "b", amount: Number.NaN }] })!;
  assert.equal(data.currency, "USD");
  assert.equal(data.lines.length, 1);
});

test("href is read as more.href", () => {
  const data = readBreakdown({ title: "t", currency: "USD", total: 1, lines: [{ label: "a", amount: 1 }], href: "/en/calc" })!;
  assert.deepEqual(data.more, { href: "/en/calc" });
});

test("amounts: a real minus, zero, and the host formatter", () => {
  assert.equal(amountText(-550, "USD", "en"), "\u2212$550.00");
  assert.equal(amountText(0, "USD", "en", undefined, 0), "$0");
  assert.equal(amountText(-550, "USD", "en", undefined, 0), "\u2212$550");
  assert.equal(breakdownDigits(readBreakdown(fixture.breakdown)!), 0);
  assert.equal(breakdownDigits(readBreakdown({ title: "t", currency: "USD", total: 1.5, lines: [{ label: "a", amount: 1.5 }] })!), 2);
  assert.equal(amountText(4720, "USD", "en", () => "€4,350"), "€4,350");
  assert.equal(amountText(-10, "USD", "en", () => "€9"), "\u2212€9");
});
