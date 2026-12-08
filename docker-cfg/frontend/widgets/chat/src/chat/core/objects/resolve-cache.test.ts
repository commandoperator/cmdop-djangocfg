import assert from "node:assert/strict";
import { test } from "vitest";

import type { ObjectCard } from "./card";
import { resolveCached } from "./resolve-cache";

const card = (id: string): ObjectCard => ({ id, title: id });

function counting() {
  const calls: string[][] = [];
  const resolve = (ids: readonly string[]) => {
    calls.push([...ids]);
    return Promise.resolve(ids.map(card));
  };
  return { calls, resolve };
}

test("the same ids are asked once while fresh", async () => {
  const { calls, resolve } = counting();
  await resolveCached(resolve, ["a", "b"], "objects", 1000, 0);
  const again = await resolveCached(resolve, ["a", "b"], "objects", 1000, 500);
  assert.equal(calls.length, 1);
  assert.deepEqual(again.map((c) => c.id), ["a", "b"]);
});

test("other ids, another kind or an expired entry ask again", async () => {
  const { calls, resolve } = counting();
  await resolveCached(resolve, ["a"], "objects", 1000, 0);
  await resolveCached(resolve, ["b"], "objects", 1000, 0);
  await resolveCached(resolve, ["a"], "object", 1000, 0);
  await resolveCached(resolve, ["a"], "objects", 1000, 1000);
  assert.equal(calls.length, 4);
});

test("a request in flight is shared", async () => {
  const { calls, resolve } = counting();
  const [one, two] = await Promise.all([resolveCached(resolve, ["a"], "objects", 1000, 0), resolveCached(resolve, ["a"], "objects", 1000, 1)]);
  assert.equal(calls.length, 1);
  assert.equal(one, two);
});

test("a failure is not kept", async () => {
  let n = 0;
  const resolve = (ids: readonly string[]) => (n++ === 0 ? Promise.reject(new Error("offline")) : Promise.resolve(ids.map(card)));
  await assert.rejects(resolveCached(resolve, ["a"], "objects", 1000, 0));
  await Promise.resolve();
  const cards = await resolveCached(resolve, ["a"], "objects", 1000, 1);
  assert.equal(cards.length, 1);
  assert.equal(n, 2);
});

test("a resolver that throws is a rejection, and cacheMs 0 asks every time", async () => {
  const thrower = () => {
    throw new Error("bad");
  };
  await assert.rejects(resolveCached(thrower, ["a"], "objects"));
  const { calls, resolve } = counting();
  await resolveCached(resolve, ["a"], "objects", 0, 0);
  await resolveCached(resolve, ["a"], "objects", 0, 0);
  assert.equal(calls.length, 2);
});

test("a new resolve function starts with an empty cache", async () => {
  const first = counting();
  const second = counting();
  await resolveCached(first.resolve, ["a"], "objects", 1000, 0);
  await resolveCached(second.resolve, ["a"], "objects", 1000, 0);
  assert.equal(first.calls.length + second.calls.length, 2);
});
