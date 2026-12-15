import { describe, expect, it } from "vitest";
import { cardPlacement } from "./card-placement";

const box = { width: 600, height: 400 };
const card = { width: 200, height: 120 };

describe("cardPlacement", () => {
  it("centres the card above the pin", () => {
    expect(cardPlacement({ x: 300, y: 300 }, card, box, 30)).toEqual({ left: 200, top: 142, below: false, hidden: false, tail: 100 });
  });
  it("goes below when there is no room above", () => {
    expect(cardPlacement({ x: 300, y: 60 }, card, box, 30)).toMatchObject({ top: 68, below: true });
    expect(cardPlacement({ x: 300, y: 60 }, card, box, 16, 16)).toMatchObject({ top: 84, below: true });
  });
  it("stays inside the map sideways", () => {
    expect(cardPlacement({ x: 10, y: 300 }, card, box, 30)).toMatchObject({ left: 8, tail: 16 });
    expect(cardPlacement({ x: 595, y: 300 }, card, box, 30).left).toBe(392);
  });
  it("hides while the pin is off the map", () => {
    expect(cardPlacement({ x: -5, y: 300 }, card, box, 30).hidden).toBe(true);
  });
});
