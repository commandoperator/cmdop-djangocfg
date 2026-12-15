import { afterEach, describe, expect, it, vi } from "vitest";
import { installTwoFingerPan } from "./two-finger";

function touch(type: string, fingers: number) {
  const event = new Event(type, { cancelable: true });
  Object.defineProperty(event, "touches", { value: { length: fingers } });
  return event;
}

function setup() {
  const element = { style: { touchAction: "none" } };
  const node = new EventTarget();
  const hint = vi.fn();
  const remove = installTwoFingerPan(element, node, hint, 1000);
  return { element, node, hint, remove };
}

afterEach(() => vi.useRealTimers());

describe("two-finger pan", () => {
  it("keeps two fingers from the page, so the map pans and zooms", () => {
    const { node, hint } = setup();
    const start = touch("touchstart", 2);
    const move = touch("touchmove", 2);
    node.dispatchEvent(start);
    node.dispatchEvent(move);
    expect(start.defaultPrevented).toBe(true);
    expect(move.defaultPrevented).toBe(true);
    expect(hint).not.toHaveBeenCalledWith(true);
  });

  it("leaves one finger to the page and shows the hint until after it lifts", () => {
    vi.useFakeTimers();
    const { node, hint } = setup();
    const start = touch("touchstart", 1);
    const move = touch("touchmove", 1);
    node.dispatchEvent(start);
    node.dispatchEvent(move);
    expect(start.defaultPrevented).toBe(false);
    expect(move.defaultPrevented).toBe(false);
    expect(hint).toHaveBeenLastCalledWith(true);
    node.dispatchEvent(touch("touchend", 0));
    vi.advanceTimersByTime(999);
    expect(hint).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(1);
    expect(hint).toHaveBeenLastCalledWith(false);
  });

  it("lets the page scroll and stops page pinch only while installed", () => {
    const { element, node, remove } = setup();
    expect(element.style.touchAction).toBe("pan-x pan-y pinch-zoom");
    const pinch = new Event("gesturestart", { cancelable: true });
    node.dispatchEvent(pinch);
    expect(pinch.defaultPrevented).toBe(true);
    remove();
    expect(element.style.touchAction).toBe("none");
    const after = touch("touchmove", 2);
    node.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});
