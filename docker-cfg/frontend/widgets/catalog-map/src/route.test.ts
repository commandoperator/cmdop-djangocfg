import { describe, expect, it } from "vitest";
import { curvedPath, routePath } from "./route";

const stop = (id: string, latitude: number) => ({ id, group: id, latitude, longitude: 10, label: id, count: 1 });
const markers = [stop("a", 1), stop("b", 2), stop("c", 3)];

describe("routePath", () => {
  it("follows the given order, not the markers' order", () => {
    expect(routePath(markers, ["c", "a", "b"]).map((p) => p.latitude)).toEqual([3, 1, 2]);
  });
  it("skips unknown ids and back-to-back repeats", () => {
    expect(routePath(markers, ["a", "x", "a", "b"]).map((p) => p.latitude)).toEqual([1, 2]);
  });
  it("bows each leg but keeps its ends on the stops", () => {
    const path = curvedPath([{ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 }], 0.2, 4);
    expect(path).toHaveLength(5);
    expect(path[4]).toEqual({ latitude: 0, longitude: 1 });
    expect(path[2]!.latitude).toBeCloseTo(0.1);
    expect(curvedPath(path.slice(0, 2), 0)).toEqual(path.slice(0, 2));
  });
  it("draws nothing for one stop", () => {
    expect(routePath(markers, ["a", "x"])).toEqual([]);
  });
});
