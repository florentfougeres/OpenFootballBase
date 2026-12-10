import { describe, expect, it } from "vitest";
import { DEFAULT_FORMATION, FORMATIONS, FORMATION_NAMES, decodeLineup, decodeStyle, defaultStyle, emptyLineup, encodeLineup, encodeStyle } from "../src/lib/lineup";

describe("formations", () => {
  it("every formation has 11 distinct slots with one goalkeeper, inside the pitch", () => {
    for (const name of FORMATION_NAMES) {
      const slots = FORMATIONS[name];
      expect(slots, name).toHaveLength(11);
      expect(slots.filter((s) => s.line === "GK"), name).toHaveLength(1);
      expect(new Set(slots.map((s) => `${s.x},${s.y}`)).size, name).toBe(11);
      for (const s of slots) { expect(s.x).toBeGreaterThanOrEqual(0); expect(s.x).toBeLessThanOrEqual(100); expect(s.y).toBeGreaterThanOrEqual(0); expect(s.y).toBeLessThanOrEqual(100); }
    }
    expect(FORMATIONS[DEFAULT_FORMATION]).toBeDefined();
  });
});

describe("line-up address", () => {
  it("round-trips a full line-up through the address", () => {
    const l = emptyLineup("4-4-2", "photo");
    l.players[0] = "Q42"; l.players[3] = "name:Mbappé, Kylian"; l.nums[0] = 1; l.nums[3] = 10;
    l.title = "Mon équipe"; l.subtitle = "2024/25"; l.tag = "club"; l.opts = { formation: false, badge: true, gkTop: true };
    l.style = { ...defaultStyle(), marker: "jersey", color: "#112233", pattern: "hoops", size: 120 };
    const back = decodeLineup(new URLSearchParams(encodeLineup(l)));
    expect(back).toEqual(l);
  });

  it("refuses an unknown formation", () => {
    expect(decodeLineup(new URLSearchParams("f=9-9-9"))).toBeNull();
    expect(decodeLineup(new URLSearchParams(""))).toBeNull();
  });

  it("clamps the lengths, the shirt numbers and the style sizes", () => {
    const qs = new URLSearchParams({ f: "4-3-3", t: "x".repeat(100), u: "y".repeat(100), n: "150,-3,7", st: "c.ffffff.1d4ed8.p.eab308.10.999.100" });
    const l = decodeLineup(qs)!;
    expect(l.title).toHaveLength(40);
    expect(l.subtitle).toHaveLength(60);
    expect(l.nums.slice(0, 3)).toEqual([null, null, 7]);
    expect([l.style.size, l.style.label]).toEqual([100, 100]);
  });

  it("does not throw on a malformed escape in a shared link", () => {
    expect(() => decodeLineup(new URLSearchParams("f=4-3-3&p=%E0%A4%A,Q1"))).not.toThrow();
  });

  it("falls back to the default style for a bad or short style code", () => {
    expect(decodeStyle(null)).toEqual(defaultStyle());
    expect(decodeStyle("j.zzzzzz.1d4ed8.h.eab308.100.100.100").color).toBe(defaultStyle().color);
    const s = { ...defaultStyle(), marker: "jersey" as const, pattern: "stripes" as const };
    expect(decodeStyle(encodeStyle(s))).toEqual(s);
  });
});
