// src/server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { getRecord } from "./cachebadger.js";
import { HOLDINGS } from "./tracker.js";
import type { PortfolioValue } from "./tracker.js";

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
  "Get the hardcoded portfolio positions and their last known prices from CacheBadger.",
  {},
  async () => {
    const lines = ["Holdings:"];
    for (const [ticker, shares] of Object.entries(HOLDINGS)) {
      const record = await getRecord(`default/stocks/prices/${ticker}`);
      const price = (record?.content?.price as number | undefined) ?? null;
      const priceStr = price !== null ? `$${price}` : "not fetched yet";
      lines.push(`  ${ticker}: ${shares} shares, last price: ${priceStr}`);
    }
    return { content: [{ type: "text" as const, text: lines.join("\n") }] };
  }
);

export async function startMcpServer(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
