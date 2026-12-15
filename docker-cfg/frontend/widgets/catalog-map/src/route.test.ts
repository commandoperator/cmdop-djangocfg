import { describe, expect, it } from "vitest";
import { routePath } from "./route";

const stop = (id: string, latitude: number) => ({ id, group: id, latitude, longitude: 10, label: id, count: 1 });
const markers = [stop("a", 1), stop("b", 2), stop("c", 3)];

describe("routePath", () => {
  it("follows the given order, not the markers' order", () => {
    expect(routePath(markers, ["c", "a", "b"]).map((p) => p.latitude)).toEqual([3, 1, 2]);
  });
  it("skips unknown ids and back-to-back repeats", () => {
    expect(routePath(markers, ["a", "x", "a", "b"]).map((p) => p.latitude)).toEqual([1, 2]);
  });
  it("draws nothing for one stop", () => {
    expect(routePath(markers, ["a", "x"])).toEqual([]);
  });
});
