// src/index.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { fetchPrice } from "./yahoo.js";
import { putRecord, getRecord } from "./cachebadger.js";

const TICKERS = ["AAPL", "GOOGL", "MSFT"] as const;

const server = new McpServer({ name: "stock-server", version: "1.0.0" });

server.tool(
  "fetch_prices",
  "Fetch current stock prices for AAPL, GOOGL, and MSFT from Yahoo Finance and store them in CacheBadger. Falls back to a random walk if Yahoo Finance is unavailable.",
  {},
  async () => {
    const lines: string[] = [];

    for (const ticker of TICKERS) {
      // get last price for random-walk fallback
      const existing = await getRecord(`default/stocks/prices/${ticker}`);
      const lastPrice = (existing?.content?.price as number) ?? null;

      const result = await fetchPrice(ticker, lastPrice);

      // store current price (overwrite)
      await putRecord(
        `default/stocks/prices/${ticker}`,
        { price: result.price, currency: result.currency },
        "stock_price",
        `${ticker}: $${result.price} (${result.source})`
      );

      // append history snapshot (unique timestamp key)
      const ts = Date.now().toString();
      await putRecord(
        `default/stocks/history/${ticker}/${ts}`,
        { price: result.price, currency: result.currency },
        "stock_price_history",
        `${ticker} at ${new Date(parseInt(ts)).toISOString()}: $${result.price}`
      );

      lines.push(`${ticker}: $${result.price} ${result.currency} [${result.source}]`);
    }

    return { content: [{ type: "text" as const, text: lines.join("\n") }] };
  }
);

server.tool(
  "get_price",
  "Get the current stored price for a stock ticker from CacheBadger.",
  { ticker: z.enum(["AAPL", "GOOGL", "MSFT"]) },
  async ({ ticker }) => {
    const record = await getRecord(`default/stocks/prices/${ticker}`);
    if (!record?.content) {
      return {
        content: [{ type: "text" as const, text: `No price stored for ${ticker}. Call fetch_prices first.` }],
      };
    }
    const { price, currency } = record.content as { price: number; currency: string };
    return {
      content: [{ type: "text" as const, text: `${ticker}: $${price} ${currency} (as of ${record.metadata.updated_at})` }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
