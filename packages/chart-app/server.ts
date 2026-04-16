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
import { getRecord } from "./src/cachebadger.js";

const PORT = parseInt(process.env.PORT ?? "", 10) || 3001;
const CACHEBADGER_BROWSER_URL = process.env.CACHEBADGER_BROWSER_URL ?? "http://localhost:5050";
const portfolioResourceUri = "ui://portfolio/value/app.html";

function createServer(): McpServer {
  const server = new McpServer({ name: "chart-app", version: "1.0.0" });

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
