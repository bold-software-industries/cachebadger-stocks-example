// src/server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { getRecord, putRecord } from "./cachebadger.js";
import { getHoldings, setHoldings, computePortfolioValue, type PortfolioValue } from "./tracker.js";

const server = new McpServer({ name: "portfolio-tracker", version: "1.0.0" });

server.tool(
  "get_portfolio_value",
  "Get the current portfolio value computed from the latest CacheBadger stock prices. Returns total value and a breakdown by position.",
  {},
  async () => {
    const record = await getRecord("default/portfolio/value");
    if (!record?.content) {
      return {
        content: [{
          type: "text" as const,
          text: "No portfolio value computed yet. Call fetch_prices on the stock-server first.",
        }],
      };
    }
    const value = record.content as unknown as PortfolioValue;
    const lines = [
      `Portfolio value: $${value.total} ${value.currency}`,
      `Computed at: ${value.computed_at}`,
      "",
      "Positions:",
    ];
    for (const p of value.positions) {
      lines.push(`  ${p.ticker}: ${p.shares} shares × $${p.price} = $${p.value}`);
    }
    return { content: [{ type: "text" as const, text: lines.join("\n") }] };
  }
);

server.tool(
  "get_holdings",
  "Get the current portfolio positions and their last known prices from CacheBadger.",
  {},
  async () => {
    const holdings = getHoldings();
    const lines = ["Holdings:"];
    for (const [ticker, shares] of Object.entries(holdings)) {
      const record = await getRecord(`default/stocks/prices/${ticker}`);
      const price = (record?.content?.price as number | undefined) ?? null;
      const priceStr = price !== null ? `$${price}` : "not fetched yet";
      lines.push(`  ${ticker}: ${shares} shares, last price: ${priceStr}`);
    }
    return { content: [{ type: "text" as const, text: lines.join("\n") }] };
  }
);

server.tool(
  "set_holdings",
  "Replace the portfolio holdings with a new ticker/shares map. Immediately recomputes and stores portfolio value using current prices from CacheBadger. Any ticker is accepted; tickers without a fetched price will show $0.",
  { holdings: z.record(z.string().min(1), z.number().int().min(0)) },
  async ({ holdings }) => {
    setHoldings(holdings);
    await putRecord(
      "default/portfolio/holdings",
      holdings,
      "holdings",
      `Portfolio holdings: ${Object.entries(holdings).map(([t, s]) => `${t}:${s}`).join(", ")}`
    );

    const prices: Record<string, number> = {};
    for (const ticker of Object.keys(holdings)) {
      const record = await getRecord(`default/stocks/prices/${ticker}`);
      const price = record?.content?.price;
      if (typeof price === "number") prices[ticker] = price;
    }

    const value = computePortfolioValue(prices, holdings);
    await putRecord(
      "default/portfolio/value",
      value as unknown as Record<string, unknown>,
      "portfolio_value",
      `Portfolio: $${value.total} (${value.positions.length} positions)`
    );

    const missingPriceTickers = Object.keys(holdings).filter((t) => !(t in prices));

    const lines = [
      "Holdings updated.",
      "",
      "New holdings:",
      ...Object.entries(holdings).map(([t, s]) => `  ${t}: ${s} shares`),
      "",
      `Portfolio value: $${value.total} USD`,
      "",
      "Positions:",
      ...value.positions.map((p) => `  ${p.ticker}: ${p.shares} shares × $${p.price} = $${p.value}`),
    ];

    if (missingPriceTickers.length > 0) {
      lines.push("");
      lines.push(`Note: no price data for ${missingPriceTickers.join(", ")} — counted as $0. Call fetch_prices to update.`);
    }

    return { content: [{ type: "text" as const, text: lines.join("\n") }] };
  }
);

export async function startMcpServer(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
