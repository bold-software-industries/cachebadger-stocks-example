// server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import cors from "cors";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { listRecords, getRecord } from "./src/cachebadger.js";

const PORT = parseInt(process.env.PORT ?? "", 10) || 3001;
const CACHEBADGER_BROWSER_URL = process.env.CACHEBADGER_BROWSER_URL ?? "http://localhost:5050";
const resourceUri = "ui://price-chart/app.html";
const portfolioResourceUri = "ui://portfolio/value/app.html";

function createServer(): McpServer {
  const server = new McpServer({ name: "chart-app", version: "1.0.0" });

  registerAppTool(
    server,
    "get_price_chart",
    {
      title: "Get Price Chart",
      description: "Returns an interactive line chart of historical prices for a stock ticker. Supported tickers: AAPL, GOOGL, MSFT.",
      inputSchema: { ticker: z.enum(["AAPL", "GOOGL", "MSFT"]) },
      _meta: { ui: { resourceUri } },
    },
    async ({ ticker }: { ticker: "AAPL" | "GOOGL" | "MSFT" }) => {
      const records = await listRecords(`default/stocks/history/${ticker}`);
      const dataPoints = records
        .filter((r) => r.content?.price !== undefined)
        .map((r) => ({
          timestamp: r.metadata.updated_at,
          price: r.content!.price as number,
        }))
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

      return {
        content: [{ type: "text" as const, text: JSON.stringify({ ticker, dataPoints }) }],
      };
    }
  );

  registerAppTool(
    server,
    "get_portfolio",
    {
      title: "Get Portfolio",
      description: "Returns an interactive portfolio breakdown with a doughnut chart showing position values. Updates live via CacheBadger subscription.",
      inputSchema: {},
      _meta: { ui: { resourceUri: portfolioResourceUri } },
    },
    async () => {
      const record = await getRecord("default/portfolio/value");
      const initialValue = record?.content ?? null;
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({ cacheBadgerUrl: CACHEBADGER_BROWSER_URL, initialValue }),
        }],
      };
    }
  );

  // Use server.resource() directly — registerAppResource swaps (name, uri) args,
  // causing the resource to be stored at "Price Chart UI" instead of the uri key.
  server.resource(
    "Price Chart UI",
    resourceUri,
    { mimeType: RESOURCE_MIME_TYPE },
    async () => {
      const html = await fs.readFile(
        path.join(import.meta.dirname, "dist", "mcp-app.html"),
        "utf-8"
      );
      return {
        contents: [{ uri: resourceUri, mimeType: RESOURCE_MIME_TYPE, text: html }],
      };
    }
  );

  server.resource(
    "Portfolio UI",
    portfolioResourceUri,
    { mimeType: RESOURCE_MIME_TYPE },
    async () => {
      const html = await fs.readFile(
        path.join(import.meta.dirname, "dist", "portfolio-app.html"),
        "utf-8"
      );
      return {
        contents: [{ uri: portfolioResourceUri, mimeType: RESOURCE_MIME_TYPE, text: html }],
      };
    }
  );

  return server;
}

const app = express();
app.use(cors());
app.use(express.json());

app.post("/mcp", async (req, res) => {
  try {
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request error:", err);
    if (!res.headersSent) res.status(500).end();
  }
});

app.listen(PORT, () => {
  console.log(`chart-app listening on http://localhost:${PORT}/mcp`);
});
