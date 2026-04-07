// src/yahoo.ts
const SEEDS: Record<string, number> = { AAPL: 175, GOOGL: 170, MSFT: 415 };

export interface PriceResult {
  ticker: string;
  price: number;
  currency: string;
  source: "yahoo" | "fallback";
}

export async function fetchPrice(
  ticker: string,
  lastPrice: number | null
): Promise<PriceResult> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?interval=1d&range=1d`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      chart: { result: { meta: { regularMarketPrice?: number; currency?: string } }[] };
    };
    const price = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (typeof price !== "number") throw new Error("No price in response");
    const currency = data?.chart?.result?.[0]?.meta?.currency ?? "USD";
    return { ticker, price, currency, source: "yahoo" };
  } catch {
    const base = lastPrice ?? SEEDS[ticker] ?? 100;
    const change = base * (Math.random() * 0.04 - 0.02);
    return {
      ticker,
      price: parseFloat((base + change).toFixed(2)),
      currency: "USD",
      source: "fallback",
    };
  }
}
