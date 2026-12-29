import { describe, expect, it } from "vitest";

import { step } from "../../ui/run/stories/steps";
import type { MessagePart } from "../conversation/parts";
import { calm, calmStart, NOTHING_SAID, sayAt, type Said } from "./calm";
import { selectRun } from "./view";

/** A step of a script: when it starts, when it ends (never: it stays open). */
interface Beat {
  readonly id: string;
  readonly from: number;
  readonly to?: number;
  readonly over?: Record<string, unknown>;
}

const at = (beats: readonly Beat[], now: number): MessagePart[] =>
  beats.filter((b) => b.from <= now).map((b) => step(b.id, { ...b.over, status: b.to !== undefined && b.to <= now ? "ok" : "running" }));

/** Runs the rules on a fake clock as the hook does: at every change of the steps and whenever they ask to be woken. Gives each change of the line. */
function play(beats: readonly Beat[], until: number): string[] {
  const events = new Set([0, ...beats.flatMap((b) => [b.from, ...(b.to === undefined ? [] : [b.to])])]);
  let state = calmStart(0);
  const changes: string[] = [];
  let last = "";
  for (let now = 0; now <= until; now = Math.min(...[...events].filter((t) => t > now), until + 1)) {
    const next = calm(state, selectRun(at(beats, now)), now);
    state = next.state;
    if (next.wakeAt !== null) {
      expect(next.wakeAt, `woken at ${now} for the past`).toBeGreaterThan(now);
      events.add(next.wakeAt);
    }
    const { stepId, settled } = state.shown;
    const shown = stepId === null ? "thinking" : `${stepId.split(":")[1]}${settled ? " done" : ""}`;
    if (shown !== last) changes.push(`${now} ${shown}`);
    last = shown;
  }
  return changes;
}

describe("the calm rules", () => {
  it("a step takes the line after 400 ms, and one of 200 ms never does", () => {
    expect(play([{ id: "s1", from: 1000 }], 5000)).toEqual(["0 thinking", "1400 s1"]);
    expect(play([{ id: "s1", from: 1000, to: 1200 }], 5000)).toEqual(["0 thinking"]);
  });

  it("a phrase stays 800 ms, also when the next step is ready before", () => {
    expect(play([{ id: "s1", from: 1000, to: 1450 }, { id: "s2", from: 1500 }], 5000)).toEqual(["0 thinking", "1400 s1", "2200 s2"]);
  });

  it("between two steps the last phrase stands in its done form, and Thinking returns after 1.5 s", () => {
    expect(play([{ id: "s1", from: 1000, to: 3000 }, { id: "s2", from: 4000 }], 6000)).toEqual(["0 thinking", "1400 s1", "3000 s1 done", "4400 s2"]);
    expect(play([{ id: "s1", from: 1000, to: 3000 }], 9000)).toEqual(["0 thinking", "1400 s1", "3000 s1 done", "4500 thinking"]);
  });

  // MUTANT: drop the hold -> ten steps flicker.
  it("ten steps in two seconds change the line at most three times", () => {
    const beats = Array.from({ length: 10 }, (_, i) => ({ id: `s${i + 1}`, from: 1000 + i * 200, to: 1000 + i * 200 + 450 }));
    expect(play(beats, 3000).length - 1).toBeLessThanOrEqual(3);
  });

  it("a change that is being made wins over a newer reading", () => {
    expect(play([{ id: "s1", from: 1000, over: { role: "write" } }, { id: "s2", from: 1100 }], 4000)).toEqual(["0 thinking", "1400 s1"]);
  });

  it("a tool's own pages take the line from the tool, newest first, and give it back after a pause", () => {
    const page = (name: string) => ({ parent_id: "s1", place: { kind: "site", name } });
    const beats = [{ id: "s1", from: 0 }, { id: "s2", from: 1000, to: 3000, over: page("a.example") }, { id: "s3", from: 3000, to: 5000, over: page("b.example") }];
    expect(play(beats, 9000)).toEqual(["0 thinking", "800 s1", "1600 s2", "3000 s2 done", "3800 s3", "5000 s3 done", "6500 s1"]);
  });
});

describe("what is spoken", () => {
  it("once after ten seconds, then every twenty if it changed, three times in a minute and more", () => {
    let said: Said = NOTHING_SAID;
    const spoken: string[] = [];
    // A new site every three seconds for ninety seconds.
    for (let now = 0; now <= 90_000; now += 100) {
      const text = `Reading ${Math.floor(now / 3000)}.example`;
      const due = sayAt(said, text, 0);
      if (due !== null && now >= due) {
        said = { count: said.count + 1, at: now, text };
        spoken.push(`${now / 1000}`);
      }
    }
    expect(spoken).toEqual(["10", "30", "50"]);
  });

  it("the same words are not said twice", () => {
    expect(sayAt({ count: 1, at: 10_000, text: "Reading a.example" }, "Reading a.example", 0)).toBeNull();
  });
});
