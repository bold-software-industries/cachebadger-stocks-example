// tests/tracker.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { computePortfolioValue, getHoldings, setHoldings, loadHoldings } from "../src/tracker.js";

beforeEach(() => {
  setHoldings({ AAPL: 10, GOOGL: 5, MSFT: 20 });
  vi.stubGlobal("fetch", vi.fn());
});

describe("computePortfolioValue", () => {
  it("computes total value from prices and holdings", () => {
    const holdings = { AAPL: 10, GOOGL: 5, MSFT: 20 };
    const result = computePortfolioValue({ AAPL: 175.0, GOOGL: 170.0, MSFT: 415.0 }, holdings);

    // AAPL: 10 × 175 = 1750, GOOGL: 5 × 170 = 850, MSFT: 20 × 415 = 8300
    expect(result.total).toBe(10900.0);
    expect(result.positions).toHaveLength(3);

    const aapl = result.positions.find((p) => p.ticker === "AAPL")!;
    expect(aapl.shares).toBe(10);
    expect(aapl.price).toBe(175.0);
    expect(aapl.value).toBe(1750.0);
  });

  it("uses 0 for missing tickers", () => {
    const result = computePortfolioValue({ AAPL: 100.0 }, { AAPL: 10, GOOGL: 5, MSFT: 20 });

    const googl = result.positions.find((p) => p.ticker === "GOOGL")!;
    expect(googl.value).toBe(0);
  });

  it("includes computed_at timestamp", () => {
    const before = new Date().toISOString();
    const result = computePortfolioValue({ AAPL: 100 }, { AAPL: 10 });
    const after = new Date().toISOString();

    expect(result.computed_at >= before).toBe(true);
    expect(result.computed_at <= after).toBe(true);
  });

  it("works with any ticker/shares from the supplied holdings", () => {
    const result = computePortfolioValue({ TSLA: 300 }, { TSLA: 5 });
    expect(result.positions).toHaveLength(1);
    expect(result.positions[0].ticker).toBe("TSLA");
    expect(result.positions[0].value).toBe(1500);
  });
});

describe("getHoldings / setHoldings", () => {
  it("getHoldings returns defaults initially", () => {
    expect(getHoldings()).toEqual({ AAPL: 10, GOOGL: 5, MSFT: 20 });
  });

  it("setHoldings replaces in-memory state", () => {
    setHoldings({ TSLA: 5 });
    expect(getHoldings()).toEqual({ TSLA: 5 });
  });

  it("getHoldings returns a copy — mutations do not affect internal state", () => {
    const h = getHoldings();
    h.AAPL = 999;
    expect(getHoldings().AAPL).toBe(10);
  });
});

describe("loadHoldings", () => {
  it("loads holdings from CacheBadger when record exists", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        uri: "mstore://default/portfolio/holdings",
        content: { TSLA: 7, NVDA: 3 },
        metadata: {
          type: "holdings",
          content_summary: "",
          created_at: "",
          updated_at: "",
          ttl: null,
          blob_ref: null,
        },
      }),
    } as Response);

    await loadHoldings();
    expect(getHoldings()).toEqual({ TSLA: 7, NVDA: 3 });
  });

  it("writes defaults to CacheBadger when record is not found (404)", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce({ ok: false, status: 404 } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response);

    await loadHoldings();
    expect(getHoldings()).toEqual({ AAPL: 10, GOOGL: 5, MSFT: 20 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
