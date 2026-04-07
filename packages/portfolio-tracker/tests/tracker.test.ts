import { describe, it, expect } from "vitest";
import { computePortfolioValue, HOLDINGS } from "../src/tracker.js";

describe("computePortfolioValue", () => {
  it("computes total value from prices", () => {
    const result = computePortfolioValue({ AAPL: 175.0, GOOGL: 170.0, MSFT: 415.0 });

    // AAPL: 10 × 175 = 1750, GOOGL: 5 × 170 = 850, MSFT: 20 × 415 = 8300
    expect(result.total).toBe(10900.0);
    expect(result.positions).toHaveLength(3);

    const aapl = result.positions.find((p) => p.ticker === "AAPL")!;
    expect(aapl.shares).toBe(10);
    expect(aapl.price).toBe(175.0);
    expect(aapl.value).toBe(1750.0);
  });

  it("uses 0 for missing tickers", () => {
    const result = computePortfolioValue({ AAPL: 100.0 });

    const googl = result.positions.find((p) => p.ticker === "GOOGL")!;
    expect(googl.value).toBe(0);
  });

  it("includes computed_at timestamp", () => {
    const before = new Date().toISOString();
    const result = computePortfolioValue({ AAPL: 100, GOOGL: 100, MSFT: 100 });
    const after = new Date().toISOString();

    expect(result.computed_at >= before).toBe(true);
    expect(result.computed_at <= after).toBe(true);
  });

  it("HOLDINGS exports AAPL:10, GOOGL:5, MSFT:20", () => {
    expect(HOLDINGS).toEqual({ AAPL: 10, GOOGL: 5, MSFT: 20 });
  });
});
