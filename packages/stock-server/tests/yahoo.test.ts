import { describe, it, expect, vi, beforeEach } from "vitest";
import { fetchPrice } from "../src/yahoo.js";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

describe("fetchPrice — Yahoo Finance success", () => {
  it("returns price and currency from Yahoo Finance response", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        chart: {
          result: [{ meta: { regularMarketPrice: 175.25, currency: "USD" } }],
        },
      }),
    } as Response);

    const result = await fetchPrice("AAPL", null);

    expect(result.ticker).toBe("AAPL");
    expect(result.price).toBe(175.25);
    expect(result.currency).toBe("USD");
    expect(result.source).toBe("yahoo");
  });
});

describe("fetchPrice — fallback on network failure", () => {
  it("returns random walk from lastPrice when fetch throws", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("Network error"));

    const result = await fetchPrice("AAPL", 200.0);

    expect(result.ticker).toBe("AAPL");
    expect(result.source).toBe("fallback");
    // price should be within ±2% of 200.0
    expect(result.price).toBeGreaterThan(200.0 * 0.98 - 0.01);
    expect(result.price).toBeLessThan(200.0 * 1.02 + 0.01);
  });

  it("uses seed price when lastPrice is null and fetch fails", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("Network error"));

    const result = await fetchPrice("AAPL", null);

    expect(result.source).toBe("fallback");
    // seed for AAPL is 175 — within ±2%
    expect(result.price).toBeGreaterThan(175 * 0.97);
    expect(result.price).toBeLessThan(175 * 1.03);
  });

  it("returns fallback when Yahoo response has no price field", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ chart: { result: [{ meta: {} }] } }),
    } as Response);

    const result = await fetchPrice("MSFT", 415.0);

    expect(result.source).toBe("fallback");
  });
});
