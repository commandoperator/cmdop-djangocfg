import assert from "node:assert/strict";
import { test } from "vitest";

import fixture from "./objects.fixture.json";
import { bestColumns, readCompare, type CompareRow } from "./card";

test("the shared fixture parses as sent", () => {
  const data = readCompare(fixture.compare);
  assert.ok(data && "items" in data);
  assert.equal(data.items.length, 3);
  assert.equal(data.rows.length, 4);
  assert.deepEqual(data.rows[0]!.values, ["$18,900", "$21,400", null]);
  assert.equal(data.more?.label, "Open the full comparison");
  const ids = readCompare(fixture.compare_ids);
  assert.ok(ids && "ids" in ids);
  assert.deepEqual(ids.ids, ["veh-1", "veh-2"]);
});

test("the best value: low, high, ties, all equal, and null never wins", () => {
  const [price, mileage, year, fuel] = readCompare(fixture.compare)!.rows as CompareRow[];
  assert.deepEqual([...bestColumns(price!)], [0]); // the unknown price is not the cheapest
  assert.deepEqual([...bestColumns(mileage!)], [1]);
  assert.deepEqual([...bestColumns(year!)], [1]);
  assert.deepEqual([...bestColumns(fuel!)], []); // no `better`
  const tie: CompareRow = { label: "Seats", values: ["7", "7", "5"], better: "high", numbers: [7, 7, 5] };
  assert.deepEqual([...bestColumns(tie)], [0, 1]);
  const same: CompareRow = { label: "Doors", values: ["5", "5"], better: "high", numbers: [5, 5] };
  assert.deepEqual([...bestColumns(same)], []);
});

test("a column no longer available never wins, and one number alone marks nothing", () => {
  const row: CompareRow = { label: "Price", values: ["$1", "$2", "$3"], better: "low", numbers: [1, 2, 3] };
  assert.deepEqual([...bestColumns(row, [false, true, true])], [1]);
  assert.deepEqual([...bestColumns(row, [false, true, false])], []);
});

test("malformed payloads draw nothing", () => {
  const rows = [{ label: "Year", values: ["2019", "2020"] }];
  const card = (id: string) => ({ id, title: id });
  assert.equal(readCompare({ items: [card("a")], rows }), null); // one object is not a comparison
  assert.equal(readCompare({ items: [card("a"), { title: "no id" }], rows }), null); // a bad card would shift the rows
  assert.equal(readCompare({ ids: ["a", "a"], rows }), null); // duplicate ids
  assert.equal(readCompare({ ids: ["a", "b"], rows: [] }), null);
  assert.equal(readCompare({ ids: ["a", "b"], rows: [{ values: ["1", "2"] }] }), null); // a row with no label is dropped
});

test("values and numbers fit the columns; more than four objects are cut", () => {
  const data = readCompare({
    ids: ["a", "b", "c", "d", "e"],
    rows: [{ label: "Year", values: ["2019", 2020], better: "high", numbers: [2019] }],
  })!;
  assert.ok("ids" in data);
  assert.equal(data.ids.length, 4);
  assert.deepEqual(data.rows[0]!.values, ["2019", "2020", null, null]);
  assert.deepEqual(data.rows[0]!.numbers, [2019, null, null, null]);
  const noNumbers = readCompare({ ids: ["a", "b"], rows: [{ label: "Year", values: ["1", "2"], better: "high" }] })!;
  assert.equal(noNumbers.rows[0]!.better, undefined); // `better` without numbers marks nothing
});
