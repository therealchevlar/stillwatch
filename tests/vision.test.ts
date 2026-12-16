import { describe, it, expect } from "vitest";
import {
  classifyColor,
  defaultRule,
  parseTarget,
  RuleEngine,
  Tracker,
  type Detection,
} from "../src/lib/vision";
const detection = (
  object = "person",
  color: Detection["color"] = "blue",
): Detection => ({
  bbox: [20, 30, 70, 100],
  class: object,
  score: 0.92,
  color,
});
describe("supported language rules", () => {
  it("parses red cars and counts", () => {
    expect(parseTarget("Red car").rule).toMatchObject({
      object: "car",
      color: "red",
      minCount: 1,
    });
    expect(parseTarget("Three or more people").rule).toMatchObject({
      object: "person",
      minCount: 3,
    });
    expect(parseTarget("more than five people").rule.minCount).toBe(6);
  });
  it("rejects unsupported semantics instead of pretending", () => {
    expect(parseTarget("Package").error).toBeTruthy();
    expect(parseTarget("Person wearing a blue shirt").error).toBeTruthy();
    expect(parseTarget("This specific person").error).toBeTruthy();
  });
});
describe("dominant color", () => {
  it.each([
    [230, 20, 20, "red"],
    [20, 30, 220, "blue"],
    [20, 180, 30, "green"],
    [5, 5, 5, "black"],
    [245, 245, 245, "white"],
    [110, 70, 25, "brown"],
  ])("classifies %s %s %s", (r, g, b, c) =>
    expect(classifyColor(+r, +g, +b)).toBe(c),
  );
});
describe("tracking and rules", () => {
  it("keeps IDs through brief occlusion and expires stale tracks", () => {
    const t = new Tracker();
    const a = t.update([detection()], 1000)[0];
    expect(t.update([], 1500)[0].missing).toBe(true);
    const b = t.update([detection()], 1800)[0];
    expect(b.id).toBe(a.id);
    expect(b.returned).toBe(true);
    t.update([], 7000);
    expect(t.update([detection()], 8000)[0].id).not.toBe(a.id);
  });
  it("assigns unique tracks to multiple people", () => {
    const t = new Tracker();
    const people = [
      detection(),
      {
        ...detection(),
        bbox: [200, 30, 70, 100] as [number, number, number, number],
      },
    ];
    expect(new Set(t.update(people, 1000).map((t) => t.id)).size).toBe(2);
    expect(new Set(t.update(people, 1250).map((t) => t.id)).size).toBe(2);
  });
  it("requires stabilization and suppresses per-frame duplicates", () => {
    const t = new Tracker(),
      e = new RuleEngine();
    expect(
      e.update(t.update([detection()], 1000), defaultRule, 1000).fire,
    ).toBe(false);
    expect(
      e.update(t.update([detection()], 1500), defaultRule, 1500).fire,
    ).toBe(true);
    for (let now = 2000; now < 50000; now += 250)
      expect(
        e.update(t.update([detection()], now), defaultRule, now).fire,
      ).toBe(false);
  });
  it("supports color and count and ignores low confidence", () => {
    const t = new Tracker(),
      e = new RuleEngine(),
      rule = {
        ...defaultRule,
        object: "car",
        color: "red" as const,
        minCount: 2,
        duration: 0,
      };
    const ds = [
      detection("car", "red"),
      {
        ...detection("car", "red"),
        bbox: [200, 30, 70, 100] as [number, number, number, number],
      },
    ];
    expect(
      e.update(t.update([detection("car", "blue")], 1000), rule, 1000).count,
    ).toBe(0);
    expect(e.update(t.update(ds, 1200), rule, 1200).fire).toBe(false);
    expect(e.update(t.update(ds, 1400), rule, 1400).fire).toBe(true);
  });
  it("handles lost, cooldown, and return after absence", () => {
    const t = new Tracker(),
      e = new RuleEngine(),
      rule = { ...defaultRule, duration: 0, cooldown: 5 };
    e.update(t.update([detection()], 1000), rule, 1000);
    expect(e.update(t.update([detection()], 1200), rule, 1200).fire).toBe(true);
    expect(e.update(t.update([], 1500), rule, 1500).phase).toBe("LOST");
    expect(e.update(t.update([], 4000), rule, 4000).phase).toBe("COOLDOWN");
    e.update(t.update([detection()], 7000), rule, 7000);
    expect(e.update(t.update([detection()], 7200), rule, 7200)).toMatchObject({
      fire: true,
      kind: "return",
    });
  });
  it("exit alerts use the occlusion grace period", () => {
    const t = new Tracker(),
      e = new RuleEngine(),
      rule = { ...defaultRule, duration: 0, trigger: "exit" as const };
    e.update(t.update([detection()], 1000), rule, 1000);
    e.update(t.update([detection()], 1300), rule, 1300);
    expect(e.update(t.update([], 2000), rule, 2000).fire).toBe(false);
    expect(e.update(t.update([], 3500), rule, 3500)).toMatchObject({
      fire: true,
      kind: "exit",
    });
    expect(e.update([], rule, 4000).fire).toBe(false);
  });
  it("reference gating never treats unscored objects as matches", () => {
    const e = new RuleEngine(),
      t = new Tracker(),
      rule = { ...defaultRule, reference: true };
    expect(e.update(t.update([detection()], 1000), rule, 1000).count).toBe(0);
    expect(
      e.update(
        t.update([{ ...detection(), similarity: 0.9 }], 1300),
        rule,
        1300,
      ).count,
    ).toBe(1);
  });
  it("repeat only fires after cooldown", () => {
    const t = new Tracker(),
      e = new RuleEngine(),
      rule = { ...defaultRule, duration: 0, repeat: true, cooldown: 5 };
    e.update(t.update([detection()], 1000), rule, 1000);
    expect(e.update(t.update([detection()], 1200), rule, 1200).fire).toBe(true);
    expect(e.update(t.update([detection()], 6000), rule, 6000).fire).toBe(
      false,
    );
    expect(e.update(t.update([detection()], 6300), rule, 6300).fire).toBe(true);
  });
});
