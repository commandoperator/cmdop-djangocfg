import assert from "node:assert/strict";
import { test } from "vitest";

import { sharedSlot } from "./shared-state";

test("a slot is created once per page and shared by every copy of the module", () => {
  const name = `test-${Math.random()}`;
  const first = sharedSlot(name, () => ({ n: 1 }));
  const second = sharedSlot(name, () => ({ n: 2 }));
  assert.equal(first, second);
  assert.equal(second.n, 1);
});
