import { describe, it, expect, vi, beforeEach } from "vitest";
import { putRecord, getRecord, listRecords } from "../src/cachebadger.js";

const MOCK_RECORD = {
  uri: "mstore://default/stocks/prices/AAPL",
  content: { price: 175.25, currency: "USD" },
  metadata: {
    type: "stock_price",
    content_summary: "AAPL: $175.25",
    created_at: "2026-04-07T10:00:00.000Z",
    updated_at: "2026-04-07T10:00:00.000Z",
    ttl: null,
    blob_ref: null,
  },
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

describe("putRecord", () => {
  it("PUTs to /records/{path} and returns the stored record", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => MOCK_RECORD,
    } as Response);

    const result = await putRecord(
      "default/stocks/prices/AAPL",
      { price: 175.25, currency: "USD" },
      "stock_price",
      "AAPL: $175.25"
    );

    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:5050/records/default/stocks/prices/AAPL",
      expect.objectContaining({
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: { price: 175.25, currency: "USD" },
          metadata: { type: "stock_price", content_summary: "AAPL: $175.25" },
        }),
      })
    );
    expect(result).toEqual(MOCK_RECORD);
  });

  it("throws on non-ok response", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => "Internal server error",
    } as Response);

    await expect(
      putRecord("default/stocks/prices/AAPL", { price: 175.25, currency: "USD" }, "stock_price", "AAPL: $175.25")
    ).rejects.toThrow("CacheBadger PUT default/stocks/prices/AAPL failed: 500");
  });
});

describe("getRecord", () => {
  it("returns the record on success", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => MOCK_RECORD,
    } as Response);

    const result = await getRecord("default/stocks/prices/AAPL");
    expect(result).toEqual(MOCK_RECORD);
  });

  it("returns null on 404", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 404,
    } as Response);

    const result = await getRecord("default/stocks/prices/AAPL");
    expect(result).toBeNull();
  });

  it("throws on non-404 error", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => "Internal server error",
    } as Response);

    await expect(getRecord("default/stocks/prices/AAPL")).rejects.toThrow(
      "CacheBadger GET default/stocks/prices/AAPL failed: 500"
    );
  });
});

describe("listRecords", () => {
  it("GETs /records/{prefix}?prefix=true and returns array", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => [MOCK_RECORD],
    } as Response);

    const results = await listRecords("default/stocks/history/AAPL");
    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:5050/records/default/stocks/history/AAPL?prefix=true"
    );
    expect(results).toHaveLength(1);
    expect(results[0]).toEqual(MOCK_RECORD);
  });
});
