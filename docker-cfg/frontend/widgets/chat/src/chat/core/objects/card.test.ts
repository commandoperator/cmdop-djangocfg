import assert from "node:assert/strict";
import { test } from "vitest";

import fixture from "./objects.fixture.json";
import { priceText, readObjectCard, readObjects, usdText } from "./card";

test("the shared fixture parses as sent", () => {
  const one = readObjects("object", fixture.object);
  assert.ok(one && "items" in one);
  assert.equal(one.items[0]!.title, "Opel Meriva 2003");
  assert.equal(one.items[0]!.facts!.length, 3);
  const list = readObjects("objects", fixture.objects);
  assert.ok(list && "items" in list);
  assert.equal(list.items.length, 3);
  assert.equal(list.more!.href, "/en/search?area=canggu");
  assert.deepEqual(readObjects("objects", fixture.objects_ids), { title: "Similar cars", ids: ["veh-1", "veh-2"] });
});

test("a malformed card is dropped, a zero price is no price, facts stop at six", () => {
  assert.equal(readObjectCard({ title: "no id" }), null);
  assert.equal(readObjectCard({ id: "x" }), null);
  assert.equal(readObjectCard({ id: "x", title: "T", price: { amount: 0, currency: "USD" } })!.price, undefined);
  assert.equal(readObjectCard({ id: "x", title: "T", price: { amount: 10, currency: "dollars" } })!.price, undefined);
  const facts = Array.from({ length: 9 }, (_, i) => ({ label: `f${i}`, value: String(i) }));
  assert.equal(readObjectCard({ id: "x", title: "T", facts })!.facts!.length, 6);
  assert.equal(readObjects("objects", { items: [{ nope: 1 }] }), null);
  assert.equal(readObjects("objects", "[]"), null);
  assert.deepEqual(readObjects("objects", { ids: ["a", "a", 7, ""] }), { ids: ["a", "7"] });
});

test("price: the host formatter wins, then the host text, then Intl; usd only beside another currency", () => {
  const price = { amount: 3500000000, currency: "IDR", usd: 215000, text: "Rp 3.5 bn" };
  assert.equal(priceText(price, "en", () => "€198,000"), "€198,000");
  assert.equal(priceText(price, "en", () => undefined), "Rp 3.5 bn");
  assert.match(priceText({ amount: 4200, currency: "USD" }, "en"), /\$4,200/);
  assert.match(usdText(price, "en")!, /\$215,000/);
  assert.equal(usdText(price, "en", () => "€198,000"), undefined);
  assert.equal(readObjectCard({ id: "x", title: "T", price: { amount: 5, currency: "USD", usd: 5 } })!.price!.usd, undefined);
});
