import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/lib/app.svelte";
import { better, feeLabel, feeTip } from "../src/lib/transfer";

const fee = (over: Record<string, unknown>) => ({ fee_kind: "fee", fee_amount: 12_000_000, fee_currency: "GBP", fee_eur: 14_000_000, moved_on: null, ...over });

describe("transfer fees", () => {
  beforeEach(() => { app.lang = "en"; });
  it("shows euros: converted when the list uses another currency", () => {
    expect(feeLabel(fee({}))).toBe("€14m");
    expect(feeLabel(fee({ fee_eur: null }))).toBe("£12m");
    expect(feeLabel(fee({ fee_amount: 750_000, fee_currency: "EUR" }))).toBe("€750k");
    expect(feeLabel(fee({ fee_amount: 2_500_000, fee_currency: "EUR" }))).toBe("€2.5m");
  });
  it("puts the unit after the number in French", () => {
    app.lang = "fr";
    expect(feeLabel(fee({ fee_amount: 30_000_000, fee_currency: "EUR" }))).toBe("30 M€");
    expect(feeLabel(fee({}))).toBe("14 M€");
  });
  it("says free or loan, and shows nothing for an undisclosed fee", () => {
    expect(feeLabel({ fee_kind: "free" })).toBeTruthy();
    expect(feeLabel({ fee_kind: "loan" })).toBeTruthy();
    expect(feeLabel({ fee_kind: "undisclosed", fee_amount: null })).toBeNull();
    expect(feeLabel({ fee_kind: "fee", fee_amount: null })).toBeNull();
  });
  it("gives the published amount in the tooltip only when converted", () => {
    expect(feeTip(fee({}))).toContain("£12m");
    expect(feeTip(fee({ fee_currency: "EUR" }))).toBeUndefined();
  });
  it("keeps the row that carries a price, then the dated one", () => {
    const undisclosed = { fee_kind: "undisclosed", moved_on: "2024-07-01" }, priced = fee({});
    expect(better(undisclosed, priced)).toBe(priced);
    expect(better(priced, undisclosed)).toBe(priced);
    expect(better(undefined, undisclosed)).toBe(undisclosed);
    const dated = { fee_kind: "free", moved_on: "2024-07-01" }, undated = { fee_kind: "free", moved_on: null };
    expect(better(undated, dated)).toBe(dated);
  });
});
