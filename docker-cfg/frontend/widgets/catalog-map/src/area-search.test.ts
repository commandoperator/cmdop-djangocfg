import { describe, expect, it } from "vitest";
import {
  areaSearchReducer as reduce,
  initialAreaSearch as initial,
} from "./area-search";
import { bali } from "./fixtures/markets";
import { homesInViewport } from "./fixtures/viewport-homes";

const ubud = "115.25,-8.51,115.27,-8.48";
const canggu = "115.13,-8.66,115.15,-8.63";
describe("catalogue area search", () => {
  it("keeps a manual search until the buyer applies the next settled viewport", () => {
    const first = reduce(initial, { type: "settle", bbox: ubud });
    expect(first.appliedBbox).toBeNull();
    const applied = reduce(first, { type: "apply" });
    const moved = reduce(applied, { type: "settle", bbox: canggu });
    expect(moved.appliedBbox).toBe(ubud);
    expect(reduce(moved, { type: "apply" }).appliedBbox).toBe(canggu);
  });
  it("follows the current viewport immediately, freezes on disable and clears on exit", () => {
    const first = reduce(initial, { type: "settle", bbox: ubud });
    const following = reduce(first, { type: "follow", enabled: true });
    expect(following.appliedBbox).toBe(ubud);
    const moved = reduce(following, { type: "settle", bbox: canggu });
    expect(moved.appliedBbox).toBe(canggu);
    expect(reduce(moved, { type: "settle", bbox: canggu })).toBe(moved);
    const frozen = reduce(moved, { type: "follow", enabled: false });
    expect(reduce(frozen, { type: "settle", bbox: ubud }).appliedBbox).toBe(
      canggu,
    );
    expect(reduce(moved, { type: "clear" })).toEqual({
      ...initial,
      liveBbox: canggu,
    });
    expect(reduce(moved, { type: "reset" })).toEqual(initial);
  });
  it("includes unplaced homes again after clearing bounds", () => {
    expect(homesInViewport(bali.homes, ubud).map((h) => h.id)).toEqual([
      "garden",
    ]);
    expect(homesInViewport(bali.homes, null)).toEqual(bali.homes);
  });
  it("includes both edges of a viewport across the date line", () => {
    const home = bali.homes[0]!;
    const homes = [-179, 179, 0].map((longitude) => ({
      ...home,
      pin: { ...home.pin!, longitude },
    }));
    for (const bbox of ["179,-9,-179,-8", "179,-9,181,-8"]) {
      expect(homesInViewport(homes, bbox)).toEqual(homes.slice(0, 2));
    }
  });
});
