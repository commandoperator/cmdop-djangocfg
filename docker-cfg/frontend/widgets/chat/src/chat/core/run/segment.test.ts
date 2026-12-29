import { describe, expect, it } from "vitest";

import { step } from "../../ui/run/stories/steps";
import type { MessagePart } from "../conversation/parts";
import { planRuns } from "./segment";
import { endsInStep, isVisiblePart } from "./view";

const text = (id: string): MessagePart => ({ type: "text", id, text: id });
const card: MessagePart = { type: "data", id: "d", kind: "citations", data: {} };

describe("planRuns", () => {
  it("makes one run of adjacent steps, thoughts and tool calls, and keeps the text between runs", () => {
    const thought: MessagePart = { type: "reasoning", id: "r", text: "", streaming: false };
    const items = planRuns([thought, step("s1"), text("a"), step("s2"), card, step("s3")]);
    expect(items.map((i) => (i.kind === "run" ? `run:${i.part.parts.length}` : i.part.id))).toEqual(["run:2", "a", "run:1", "d", "run:1"]);
  });

  it("an ordinary card is never a step", () => {
    expect(planRuns([card]).map((i) => i.kind)).toEqual(["part"]);
  });

  // MUTANT: build a new RunPart on every call -> a delta in the answer re-renders every settled run above it.
  it("reuses the run while its parts are the same objects, and replaces it when one changes", () => {
    const a = step("s1");
    const b = step("s2");
    const first = planRuns([a, b])[0]!.part;
    expect(planRuns([a, b, text("t")])[0]!.part).toBe(first);
    expect(planRuns([a, step("s2", { status: "error" })])[0]!.part).not.toBe(first);
  });

  const shape = (parts: MessagePart[]) => planRuns(parts).map((i) => (i.kind === "run" ? i.part.parts.map((p) => p.id.split(":")[1]).join("+") : i.part.id));
  const model = step("s1", { kind: "model", name: "m" });
  const usage = step("s9", { kind: "usage", name: "usage" });

  // MUTANT: open a run for any step -> "Worked" stands below every answer, for its usage line alone.
  it("bookkeeping alone opens no run; the closing usage goes to the run before it", () => {
    expect(shape([model, text("a"), usage])).toEqual(["a"]);
    expect(shape([model, step("s2"), text("a"), usage])).toEqual(["s1+s2+s9", "a"]);
    expect(shape([step("s2"), text("a"), step("s3", { kind: "model", name: "m", status: "running" })])).toEqual(["s2", "a"]);
  });

  it("a text without words parts nothing", () => {
    expect(shape([step("s1"), { type: "text", id: "t", text: "" }, step("s2")])).toEqual(["s1+s2"]);
  });

  it("only what draws something ends the word Thinking", () => {
    expect([model, usage, { type: "text", id: "t", text: "" } as const, step("s4", { kind: "reasoning" })].some(isVisiblePart)).toBe(false);
    expect([step("s2"), text("a"), card].every(isVisiblePart)).toBe(true);
    expect(endsInStep([step("s2"), model, { type: "text", id: "t", text: "" }])).toBe(true);
    expect(endsInStep([step("s2"), text("a"), usage])).toBe(false);
  });
});
