# Portfolio UI Component Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `get_portfolio` MCP UI tool to `chart-app` that renders a live-updating doughnut chart + position table by subscribing directly to CacheBadger from the browser.

**Architecture:** A new browser entry (`portfolio-app.html` + `src/portfolio-app.ts`) is registered as an MCP app resource alongside the existing price chart. The tool call returns initial portfolio data and the browser-facing CacheBadger URL; the browser then opens an `EventSource` subscription to `localhost:5050` for push updates — making the UI itself a CacheBadger subscriber, exactly like `portfolio-tracker`.

**Tech Stack:** TypeScript, Vite (single-file build via `vite-plugin-singlefile`), Chart.js (doughnut), `@modelcontextprotocol/ext-apps`, Express, CacheBadger SSE.

---

## File Map

| File | Change | Responsibility |
|------|--------|----------------|
| `packages/chart-app/src/cachebadger.ts` | Modify | Add `getRecord()` for server-side single-record reads |
| `packages/chart-app/server.ts` | Modify | Add `get_portfolio` tool, portfolio resource, `CACHEBADGER_BROWSER_URL` |
| `packages/chart-app/portfolio-app.html` | Create | HTML shell for the portfolio browser app |
| `packages/chart-app/src/portfolio-app.ts` | Create | Browser-side: App SDK connect, doughnut chart, table, SSE subscription |
| `packages/chart-app/package.json` | Modify | Add `build:ui:chart`, `build:ui:portfolio`, update `build:ui` |
| `packages/chart-app/docker-compose.dev.yml` | Modify | Mount `portfolio-app.html` into dev container |
| `docker-compose.yml` | Modify | Add `CACHEBADGER_BROWSER_URL=http://localhost:5050` to chart-app |

---

## Task 1: Add getRecord() to chart-app's CacheBadger client

**Files:**
- Modify: `packages/chart-app/src/cachebadger.ts`

The server needs to read `default/portfolio/value` (a single record) when the `get_portfolio` tool is called. The chart-app's `cachebadger.ts` currently only has `listRecords`. Add `getRecord()`, mirroring the same function in `packages/portfolio-tracker/src/cachebadger.ts`.

- [ ] **Step 1: Open the file and locate the end**

  File: `packages/chart-app/src/cachebadger.ts`

  Current contents:
  ```typescript
  // src/cachebadger.ts — read-only subset (chart-app only reads)
  const BASE_URL = process.env.CACHEBADGER_URL ?? "http://localhost:5050";

  export interface StoreRecord { ... }

  export async function listRecords(pathPrefix: string): Promise<StoreRecord[]> { ... }
  ```

- [ ] **Step 2: Add getRecord() after listRecords**

  Append this to the end of `packages/chart-app/src/cachebadger.ts`:

  ```typescript
  export async function getRecord(path: string): Promise<StoreRecord | null> {
    const res = await fetch(`${BASE_URL}/records/${path}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`CacheBadger GET ${path} failed: ${res.status} ${await res.text()}`);
    return res.json() as Promise<StoreRecord>;
  }
  ```

- [ ] **Step 3: Commit**

  ```bash
  git add packages/chart-app/src/cachebadger.ts
  git commit -m "feat(chart-app): add getRecord to CacheBadger client"
  ```

---

## Task 2: Add get_portfolio tool and resource to server

**Files:**
- Modify: `packages/chart-app/server.ts`

Add the `get_portfolio` tool (using `registerAppTool`) and its MCP resource. The tool reads `default/portfolio/value` from CacheBadger and returns `{ cacheBadgerUrl, initialValue }`. The resource serves the compiled `dist/portfolio-app.html`.

- [ ] **Step 1: Add imports and env var at the top of server.ts**

  In `packages/chart-app/server.ts`, the current first lines are:
  ```typescript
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
  import { listRecords } from "./src/cachebadger.js";
  ```

  Replace the `listRecords` import line with:
  ```typescript
  import { listRecords, getRecord } from "./src/cachebadger.js";
  ```

  Then add this constant after the `PORT` line:
  ```typescript
  const PORT = parseInt(process.env.PORT ?? "", 10) || 3001;
  const CACHEBADGER_BROWSER_URL = process.env.CACHEBADGER_BROWSER_URL ?? "http://localhost:5050";
  ```

- [ ] **Step 2: Register the portfolio resource URI constant**

  Currently server.ts has:
  ```typescript
  const resourceUri = "ui://price-chart/app.html";
  ```

  Add a second constant immediately after:
  ```typescript
  const portfolioResourceUri = "ui://portfolio/value/app.html";
  ```

- [ ] **Step 3: Add get_portfolio tool inside createServer()**

  In `createServer()`, after the existing `registerAppTool(server, "get_price_chart", ...)` block and before the `server.resource(...)` call, add:

  ```typescript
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
  ```

- [ ] **Step 4: Register the portfolio resource inside createServer()**

  After the existing `server.resource("Price Chart UI", ...)` block, add:

  ```typescript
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
  ```

- [ ] **Step 5: Commit**

  ```bash
  git add packages/chart-app/server.ts
  git commit -m "feat(chart-app): add get_portfolio MCP tool and portfolio resource"
  ```

---

## Task 3: Update docker-compose files

**Files:**
- Modify: `docker-compose.yml`
- Modify: `packages/chart-app/docker-compose.dev.yml`

- [ ] **Step 1: Add CACHEBADGER_BROWSER_URL to docker-compose.yml**

  In `docker-compose.yml`, the `chart-app` service currently has:
  ```yaml
    environment:
      - CACHEBADGER_URL=http://cachebadger:5050
  ```

  Change it to:
  ```yaml
    environment:
      - CACHEBADGER_URL=http://cachebadger:5050
      - CACHEBADGER_BROWSER_URL=http://localhost:5050
  ```

- [ ] **Step 2: Mount portfolio-app.html in dev docker-compose**

  In `packages/chart-app/docker-compose.dev.yml`, the volumes section currently has:
  ```yaml
      volumes:
        - ./src:/app/src
        - ./mcp-app.html:/app/mcp-app.html
        - ./vite.config.ts:/app/vite.config.ts
        - ./tsconfig.json:/app/tsconfig.json
        - ./dist:/app/dist
  ```

  Add the new entry:
  ```yaml
      volumes:
        - ./src:/app/src
        - ./mcp-app.html:/app/mcp-app.html
        - ./portfolio-app.html:/app/portfolio-app.html
        - ./vite.config.ts:/app/vite.config.ts
        - ./tsconfig.json:/app/tsconfig.json
        - ./dist:/app/dist
  ```

- [ ] **Step 3: Commit**

  ```bash
  git add docker-compose.yml packages/chart-app/docker-compose.dev.yml
  git commit -m "chore(chart-app): add CACHEBADGER_BROWSER_URL env and mount portfolio-app.html in dev"
  ```

---

## Task 4: Create portfolio-app.html

**Files:**
- Create: `packages/chart-app/portfolio-app.html`

This is the Vite entry point (same role as `mcp-app.html`). All CSS lives here.

- [ ] **Step 1: Create the file**

  Create `packages/chart-app/portfolio-app.html` with these contents:

  ```html
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Portfolio</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: sans-serif; margin: 16px; background: #fff; }
      .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
      h2 { margin: 0; font-size: 18px; }
      .indicator { font-size: 12px; color: #9ca3af; }
      .indicator.live { color: #16a34a; }
      .indicator.reconnecting { color: #9ca3af; }
      .layout { display: flex; gap: 24px; align-items: flex-start; }
      .chart-col { flex: 0 0 200px; }
      .chart-wrap { position: relative; width: 200px; height: 200px; }
      .chart-wrap canvas { display: block; }
      .chart-center {
        position: absolute; top: 50%; left: 50%;
        transform: translate(-50%, -50%);
        text-align: center; pointer-events: none;
      }
      .total-value { font-size: 15px; font-weight: 700; }
      .total-currency { font-size: 11px; color: #6b7280; }
      .timestamp { font-size: 11px; color: #9ca3af; margin-top: 8px; text-align: center; }
      .table-col { flex: 1; min-width: 0; }
      table { width: 100%; border-collapse: collapse; font-size: 13px; }
      th { text-align: left; font-weight: 600; padding: 4px 8px; border-bottom: 1px solid #e5e7eb; }
      td { padding: 4px 8px; }
      tr:hover td { background: #f9fafb; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      .empty { color: #9ca3af; font-style: italic; margin-top: 8px; }
      @keyframes flash { 0%, 100% { background: transparent; } 50% { background: #fef08a; } }
      .flash { animation: flash 200ms ease-in-out; }
    </style>
  </head>
  <body>
    <div class="header">
      <h2>Portfolio</h2>
      <span class="indicator" id="indicator">connecting…</span>
    </div>
    <div class="empty" id="empty" hidden>
      No portfolio value computed yet. Fetch stock prices first.
    </div>
    <div id="content" hidden>
      <div class="layout">
        <div class="chart-col">
          <div class="chart-wrap">
            <canvas id="chart"></canvas>
            <div class="chart-center">
              <div class="total-value" id="total">–</div>
              <div class="total-currency">USD</div>
            </div>
          </div>
          <div class="timestamp" id="timestamp"></div>
        </div>
        <div class="table-col">
          <table>
            <thead>
              <tr>
                <th>Ticker</th>
                <th class="num">Shares</th>
                <th class="num">Price</th>
                <th class="num">Value</th>
                <th class="num">%</th>
              </tr>
            </thead>
            <tbody id="rows"></tbody>
          </table>
        </div>
      </div>
    </div>
    <script type="module" src="/src/portfolio-app.ts"></script>
  </body>
  </html>
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add packages/chart-app/portfolio-app.html
  git commit -m "feat(chart-app): add portfolio-app.html entry point"
  ```

---

## Task 5: Create portfolio-app.ts

**Files:**
- Create: `packages/chart-app/src/portfolio-app.ts`

The browser-side app. On tool result: parse payload, render initial data, start CacheBadger SSE subscription. On each `put` event: re-fetch and re-render.

- [ ] **Step 1: Create the file**

  Create `packages/chart-app/src/portfolio-app.ts`:

  ```typescript
  // src/portfolio-app.ts
  import { App } from "@modelcontextprotocol/ext-apps";
  import { Chart, DoughnutController, ArcElement, Tooltip, Legend } from "chart.js";

  Chart.register(DoughnutController, ArcElement, Tooltip, Legend);

  const SLICE_COLORS = ["#4f46e5", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];

  interface Position {
    ticker: string;
    shares: number;
    price: number;
    value: number;
  }

  interface PortfolioValue {
    total: number;
    currency: string;
    computed_at: string;
    positions: Position[];
  }

  interface ToolPayload {
    cacheBadgerUrl: string;
    initialValue: PortfolioValue | null;
  }

  // DOM refs
  const indicatorEl = document.getElementById("indicator") as HTMLSpanElement;
  const emptyEl = document.getElementById("empty") as HTMLDivElement;
  const contentEl = document.getElementById("content") as HTMLDivElement;
  const totalEl = document.getElementById("total") as HTMLDivElement;
  const timestampEl = document.getElementById("timestamp") as HTMLDivElement;
  const rowsEl = document.getElementById("rows") as HTMLTableSectionElement;
  const canvas = document.getElementById("chart") as HTMLCanvasElement;

  let chart: Chart | null = null;
  let computedAt: string | null = null;
  let cacheBadgerUrl = "http://localhost:5050";

  // Refresh "Updated Xs ago" every second
  setInterval(() => {
    if (!computedAt) return;
    const secs = Math.round((Date.now() - new Date(computedAt).getTime()) / 1000);
    timestampEl.textContent = `Updated ${secs}s ago`;
  }, 1000);

  function isValidPortfolioValue(v: unknown): v is PortfolioValue {
    if (typeof v !== "object" || v === null) return false;
    const pv = v as Record<string, unknown>;
    return (
      typeof pv.total === "number" &&
      typeof pv.currency === "string" &&
      typeof pv.computed_at === "string" &&
      Array.isArray(pv.positions) &&
      (pv.positions as unknown[]).every((p) => {
        const pos = p as Record<string, unknown>;
        return (
          typeof pos.ticker === "string" &&
          typeof pos.shares === "number" &&
          typeof pos.price === "number" &&
          typeof pos.value === "number"
        );
      })
    );
  }

  function flash(): void {
    totalEl.classList.remove("flash");
    void totalEl.offsetWidth; // force reflow to restart animation
    totalEl.classList.add("flash");
  }

  function formatUSD(n: number): string {
    return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function render(value: PortfolioValue): void {
    computedAt = value.computed_at;

    // Total — flash if the number changed
    const newTotal = `$${formatUSD(value.total)}`;
    if (totalEl.textContent && totalEl.textContent !== "–" && totalEl.textContent !== newTotal) {
      flash();
    }
    totalEl.textContent = newTotal;

    // Position table
    rowsEl.innerHTML = "";
    for (const p of value.positions) {
      const pct = value.total > 0 ? ((p.value / value.total) * 100).toFixed(1) : "0.0";
      const tr = document.createElement("tr");
      tr.innerHTML =
        `<td>${p.ticker}</td>` +
        `<td class="num">${p.shares}</td>` +
        `<td class="num">$${p.price.toFixed(2)}</td>` +
        `<td class="num">$${formatUSD(p.value)}</td>` +
        `<td class="num">${pct}%</td>`;
      rowsEl.appendChild(tr);
    }

    // Doughnut chart
    const labels = value.positions.map((p) => p.ticker);
    const data = value.positions.map((p) => p.value);
    const colors = value.positions.map((_, i) => SLICE_COLORS[i % SLICE_COLORS.length]);

    if (chart) {
      chart.data.labels = labels;
      chart.data.datasets[0].data = data;
      (chart.data.datasets[0].backgroundColor as string[]) = colors;
      chart.update();
    } else {
      chart = new Chart(canvas, {
        type: "doughnut",
        data: {
          labels,
          datasets: [{
            data,
            backgroundColor: colors,
            borderWidth: 2,
          }],
        },
        options: {
          responsive: false,
          cutout: "65%",
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => ` $${formatUSD(ctx.raw as number)}`,
              },
            },
          },
        },
      });
    }

    emptyEl.hidden = true;
    contentEl.hidden = false;
  }

  async function fetchAndRender(): Promise<void> {
    try {
      const res = await fetch(`${cacheBadgerUrl}/records/default/portfolio/value`);
      if (res.status === 404) {
        emptyEl.hidden = false;
        contentEl.hidden = true;
        return;
      }
      if (!res.ok) {
        console.warn("[portfolio-app] fetch failed:", res.status);
        return;
      }
      const record = (await res.json()) as { content: unknown };
      if (isValidPortfolioValue(record.content)) {
        render(record.content);
      } else {
        console.warn("[portfolio-app] malformed portfolio record", record);
        emptyEl.hidden = false;
        contentEl.hidden = true;
      }
    } catch (err) {
      console.warn("[portfolio-app] fetch error:", err);
    }
  }

  function startSubscription(): void {
    const es = new EventSource(`${cacheBadgerUrl}/subscribe?path=default/portfolio/value`);

    es.onopen = () => {
      indicatorEl.textContent = "● live";
      indicatorEl.className = "indicator live";
    };

    es.onmessage = (event: MessageEvent) => {
      let data: { action?: string };
      try {
        data = JSON.parse(event.data as string) as { action?: string };
      } catch {
        return;
      }
      if (data.action === "put") void fetchAndRender();
    };

    es.onerror = () => {
      indicatorEl.textContent = "● reconnecting";
      indicatorEl.className = "indicator reconnecting";
    };
  }

  const app = new App({ name: "Portfolio App", version: "1.0.0" });
  app.connect();

  app.ontoolresult = (result) => {
    const text = result.content?.find(
      (c: { type: string }) => c.type === "text"
    ) as { text: string } | undefined;
    if (!text) return;
    try {
      const payload = JSON.parse(text.text) as ToolPayload;
      cacheBadgerUrl = payload.cacheBadgerUrl;
      if (payload.initialValue && isValidPortfolioValue(payload.initialValue)) {
        render(payload.initialValue);
      } else {
        emptyEl.hidden = false;
      }
      startSubscription();
    } catch {
      console.warn("[portfolio-app] failed to parse tool result");
    }
  };
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add packages/chart-app/src/portfolio-app.ts
  git commit -m "feat(chart-app): add portfolio browser app with CacheBadger SSE subscription"
  ```

---

## Task 6: Update build scripts in package.json

**Files:**
- Modify: `packages/chart-app/package.json`

Split the `build:ui` script into two named targets (one per HTML entry) and a composite that runs both. The existing `INPUT=...` env-var pattern is kept intact.

- [ ] **Step 1: Update the scripts section**

  In `packages/chart-app/package.json`, the current `scripts` section is:
  ```json
  "scripts": {
    "build:ui": "INPUT=mcp-app.html vite build",
    "serve": "npx tsx server.ts"
  }
  ```

  Replace it with:
  ```json
  "scripts": {
    "build:ui:chart": "INPUT=mcp-app.html vite build",
    "build:ui:portfolio": "INPUT=portfolio-app.html vite build",
    "build:ui": "npm run build:ui:chart && npm run build:ui:portfolio",
    "serve": "npx tsx server.ts"
  }
  ```

- [ ] **Step 2: Commit**

  ```bash
  git add packages/chart-app/package.json
  git commit -m "chore(chart-app): add build:ui:portfolio script and composite build:ui"
  ```

---

## Task 7: Build both outputs and verify locally

**Files:** none (verification only)

- [ ] **Step 1: Build both UI bundles**

  ```bash
  cd packages/chart-app && npm run build:ui
  ```

  Expected output (two separate Vite builds):
  ```
  ✓ built in ...ms   (chart build)
  ✓ built in ...ms   (portfolio build)
  ```

- [ ] **Step 2: Verify both dist files exist**

  ```bash
  ls -lh packages/chart-app/dist/
  ```

  Expected: both `mcp-app.html` and `portfolio-app.html` present, each ~1MB (single-file bundle with inlined JS/CSS).

- [ ] **Step 3: Start services and run manual checklist**

  ```bash
  docker compose up -d
  ```

  Then in Claude Desktop (with chart-app MCP connected), run through the demo flow:

  1. Call `fetch_prices` for AAPL, GOOGL, MSFT on stock-server.
  2. Call `get_portfolio` on chart-app → portfolio UI opens. Confirm:
     - Doughnut chart renders with one slice per ticker.
     - Position table shows ticker, shares, price, value, %.
     - Connection indicator shows "● live" (green).
     - "Updated Xs ago" text increments each second.
  3. Call `get_price_chart` for AAPL on chart-app → price chart opens (existing behaviour unchanged).
  4. Call `set_holdings` with a changed map (e.g. `{ AAPL: 20, GOOGL: 10, MSFT: 5 }`) → within ~1s the portfolio UI re-renders, doughnut slices animate to new proportions, total flashes yellow briefly.
  5. Call `fetch_prices` again → total updates, slices re-animate.
  6. (Optional) With a fresh CacheBadger (no portfolio record yet), call `get_portfolio` → empty state "No portfolio value computed yet" shown.

- [ ] **Step 4: Commit verification note**

  No code changes — but if any issues were found and fixed during Step 3, commit them before closing out.

---

## Self-Review Checklist

**Spec coverage:**
- ✅ `get_portfolio` tool registered with `registerAppTool` — Task 2
- ✅ `ui://portfolio/value/app.html` resource registered — Task 2
- ✅ `CACHEBADGER_BROWSER_URL` env var — Task 2, Task 3
- ✅ `getRecord()` added to chart-app cachebadger client — Task 1
- ✅ Browser subscribes to CacheBadger SSE directly — Task 5 (`startSubscription`)
- ✅ Initial data rendered from tool result — Task 5 (`app.ontoolresult`)
- ✅ Doughnut chart with Chart.js, updates via `chart.update()` (no destroy/recreate) — Task 5
- ✅ Position table with ticker, shares, price, value, % — Task 5
- ✅ "Updated Xs ago" timestamp — Task 5 (`setInterval`)
- ✅ Connection indicator ("● live" / "● reconnecting") — Task 5
- ✅ Total flash on update — Task 5 (`flash()`)
- ✅ Empty state — Task 4 (HTML), Task 5 (logic)
- ✅ `isValidPortfolioValue()` type guard — Task 5
- ✅ 404 → empty state, non-OK → log + keep render — Task 5 (`fetchAndRender`)
- ✅ Both HTML entries built — Task 6
- ✅ `docker-compose.dev.yml` mounts `portfolio-app.html` — Task 3
- ✅ Manual verification checklist — Task 7

**No placeholders, no TODOs, no contradictions found.**
