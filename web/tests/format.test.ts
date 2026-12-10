import { describe, expect, it } from "vitest";
import { ageAt, compKind, hostLang, isOngoing, kitColours, loanClub, money, pct, seniorTeam, titleYear, wikiUrl } from "../src/lib/format";
import { fold } from "../src/lib/fold";
import { ageSlot, bounds, seasonLine, seasonSpan } from "../src/lib/trends";
import { tripleTap } from "../src/lib/triple";
import { awardName } from "../src/lib/awards";

describe("format", () => {
  it("computes an age on a given day", () => {
    expect(ageAt("2000-08-02", 2024, 8, 1)).toBe(23);
    expect(ageAt("2000-08-01", 2024, 8, 1)).toBe(24);
    expect(ageAt("2000-12-31", 2024, 1, 1)).toBe(23);
  });
  it("percentages never divide by zero", () => { expect(pct(1, 0)).toBe(0); expect(pct(1, 3)).toBe(33); });
  it("builds a Wikipedia address with the title encoded", () => {
    expect(wikiUrl("fr", "Paris Saint-Germain")).toBe("https://fr.wikipedia.org/wiki/Paris_Saint-Germain");
    expect(wikiUrl("en", "A?b#c")).not.toMatch(/[?#]/);
  });
  it("finds the language of a Wikipedia link", () => {
    expect(hostLang("https://fr.wikipedia.org/wiki/X")).toBe("fr");
    expect(hostLang("https://example.org/wiki/X")).toBeNull();
    expect(hostLang(null)).toBeNull();
  });
  it("rewrites the loan mention of a club", () => { expect(loanClub("Marseille (loan)", "prêt")).toBe("Marseille (prêt)"); expect(loanClub("Marseille", "prêt")).toBe("Marseille"); });
  it("detects an ongoing spell", () => { expect(isOngoing("2019–")).toBe(true); expect(isOngoing("2019–2021")).toBe(false); expect(isOngoing(null)).toBe(false); });
  it("labels a title year", () => { expect(titleYear("FRA-L1", 2023)).toBe("2023/24"); expect(titleYear("UEFA-SC", 2023)).toBe("2023"); expect(titleYear("FRA-L1", 1999)).toBe("1999/00"); });
  it("formats money", () => {
    expect(money(2e8, "en")).toBe("200 M€");
    expect(money(4.1e6, "en")).toBe("4.1 M€");
    expect(money(8.7e5, "en")).toBe("870 k€");
  });
  it("keeps only valid kit colours, the tint first", () => {
    expect(kitColours("#ffffff | #77b5fe")).toEqual(["#77b5fe", "#ffffff"]);
    expect(kitColours("#ff0000 | not-a-colour")).toEqual(["#ff0000"]);
    expect(kitColours(undefined)).toEqual([]);
  });
  it("places a reserve team where its first team is", () => {
    const rows = [{ club_name: "Lille", lat: 50.6, lon: 3.1 }, { club_name: "Lille", lat: 10, lon: 10 }, { club_name: "Lille II", lat: 50.62, lon: 3.12 }];
    const pick = seniorTeam(rows);
    expect(pick(rows[2])).toBe(rows[0]);
    expect(pick(rows[1])).toBe(rows[1]);
  });
  it("treats a competition without a known country as international", () => { expect(compKind("ZZZ-UNKNOWN")).toBe("intl"); });
});

describe("fold", () => {
  it("removes accents, case and punctuation", () => { expect(fold("  Mbappé-Lottin, Kylian! ")).toBe("mbappe lottin kylian"); });
});

describe("trends", () => {
  it("puts ages in six slots", () => {
    expect([19, 20, 21, 23, 24, 29, 30, 32, 33, 40].map(ageSlot)).toEqual([0, 0, 1, 1, 2, 3, 4, 4, 5, 5]);
  });
  it("keeps a gap for a missing season", () => { expect(seasonSpan(["2019/20", "2022/23"])).toEqual(["2019/20", "2020/21", "2021/22", "2022/23"]); expect(seasonSpan([])).toEqual([]); });
  it("rounds the bounds to the step and never goes below zero", () => { expect(bounds([22, 47], 5, 10)).toEqual({ lo: 10, hi: 60 }); expect(bounds([2], 5, 10).lo).toBe(0); });
  it("needs two known points for a line and heads with the shown season", () => {
    expect(seasonLine([{ season: "2020/21", v: 5 }, { season: "2021/22", v: null }], "2020/21", 1, 5)).toBeNull();
    const l = seasonLine([{ season: "2020/21", v: 5 }, { season: "2022/23", v: 9 }], "2022/23", 1, 5)!;
    expect(l.values).toEqual([5, null, 9]);
    expect(l.head.v).toBe(9);
    expect(l.mark).toBe(2);
  });
});

describe("tripleTap", () => {
  it("fires on the third quick tap only", () => {
    let n = 0;
    const tap = tripleTap(() => n++, 10_000);
    tap(); tap(); expect(n).toBe(0);
    tap(); expect(n).toBe(1);
    tap(); expect(n).toBe(1);
  });
});

describe("awards", () => {
  it("falls back to the code for an unknown award", () => { expect(awardName("NOPE", "fr")).toBe("NOPE"); expect(awardName("BALLON_DOR", "fr")).not.toBe("BALLON_DOR"); });
});
