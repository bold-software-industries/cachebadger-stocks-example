// src/tracker.ts
import { putRecord, getRecord } from "./cachebadger.js";

const CACHEBADGER_URL = process.env.CACHEBADGER_URL ?? "http://localhost:5050";

const DEFAULT_HOLDINGS: Record<string, number> = { AAPL: 10, GOOGL: 5, MSFT: 20 };
let holdings: Record<string, number> = { ...DEFAULT_HOLDINGS };

export function getHoldings(): Record<string, number> {
  return { ...holdings };
}

export function setHoldings(h: Record<string, number>): void {
  holdings = { ...h };
}

export interface Position {
  ticker: string;
  shares: number;
  price: number;
  value: number;
}

export interface PortfolioValue {
  total: number;
  currency: string;
  computed_at: string;
  positions: Position[];
}

export function computePortfolioValue(
  prices: Record<string, number>,
  h: Record<string, number>
): PortfolioValue {
  const positions: Position[] = [];
  let total = 0;

  for (const [ticker, shares] of Object.entries(h)) {
    const price = prices[ticker] ?? 0;
    const value = parseFloat((shares * price).toFixed(2));
    positions.push({ ticker, shares, price, value });
    total += value;
  }

  return {
    total: parseFloat(total.toFixed(2)),
    currency: "USD",
    computed_at: new Date().toISOString(),
    positions,
  };
}

async function fetchCurrentPrices(): Promise<Record<string, number>> {
  const prices: Record<string, number> = {};
  for (const ticker of Object.keys(getHoldings())) {
    const record = await getRecord(`default/stocks/prices/${ticker}`);
    const price = record?.content?.price;
    if (typeof price === "number") prices[ticker] = price;
  }
  return prices;
}

function isValidHoldings(v: unknown): v is Record<string, number> {
  return (
    typeof v === "object" &&
    v !== null &&
    Object.values(v as Record<string, unknown>).every((x) => typeof x === "number")
  );
}

export async function loadHoldings(): Promise<void> {
  const record = await getRecord("default/portfolio/holdings");
  if (record?.content && isValidHoldings(record.content)) {
    setHoldings(record.content);
  } else if (record?.content) {
    console.error("[tracker] Ignoring malformed holdings record from CacheBadger — keeping defaults");
  } else if (!record) {
    await putRecord(
      "default/portfolio/holdings",
      holdings,
      "holdings",
      `Portfolio holdings: ${Object.entries(holdings).map(([t, s]) => `${t}:${s}`).join(", ")}`
    );
  }
}

export async function startTracker(): Promise<void> {
  // Polyfill EventSource for Node.js (available in undici)
  const { EventSource: UndiciEventSource } = await import("undici");
  (globalThis as Record<string, unknown>).EventSource ??= UndiciEventSource;

  await loadHoldings();

  const es = new EventSource(`${CACHEBADGER_URL}/subscribe?path=default/stocks/prices/*`);

  es.onmessage = async (event: MessageEvent) => {
    let data: { action?: string };
    try {
      data = JSON.parse(event.data as string);
    } catch {
      return;
    }
    if (data.action !== "put") return;

    try {
      const prices = await fetchCurrentPrices();
      const value = computePortfolioValue(prices, getHoldings());
      await putRecord(
        "default/portfolio/value",
        value as unknown as Record<string, unknown>,
        "portfolio_value",
        `Portfolio: $${value.total} (${value.positions.length} positions)`
      );
    } catch (err) {
      console.error("[tracker] Failed to compute/store portfolio value:", err);
    }
  };

  es.onerror = () => {
    console.error("[tracker] SSE connection error — will reconnect automatically");
  };

  console.error("[tracker] Subscribed to CacheBadger price changes");
}
