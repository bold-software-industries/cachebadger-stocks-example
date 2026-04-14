# Portfolio UI Component — Design

**Date:** 2026-04-14
**Scope:** `packages/chart-app` + minor `docker-compose.yml` tweak
**Goal:** Add a second MCP UI component to `chart-app` that displays the current portfolio breakdown and updates live when CacheBadger data changes.

## Motivation

The cachebadger-stocks-example demonstrates CacheBadger's subscribe-driven architecture: `stock-server` writes prices, `portfolio-tracker` subscribes and recomputes portfolio value on every change, writing it back to CacheBadger. There is no UI surface today that visualizes the portfolio itself — only a price history chart.

The portfolio UI should demonstrate CacheBadger's core value end-to-end: **the browser UI is itself a CacheBadger subscriber.** When holdings change via the `set_holdings` MCP tool, the UI updates automatically — no extra tool call, no poll — because it subscribes to `default/portfolio/value` directly via CacheBadger's SSE endpoint. This makes every layer of the stack (server, tracker, UI) a CacheBadger client using the same `put`/`subscribe` pattern.

## Architecture

New MCP UI component lives in the `chart-app` package alongside the existing price chart.

- **Tool:** `get_portfolio` — registered with `registerAppTool` (same pattern as `get_price_chart`). Takes no arguments. Returns `{ cacheBadgerUrl, initialValue }` in the tool result so the browser can bootstrap immediately and then stream updates.
- **Resource:** `ui://portfolio/value/app.html` — served from `dist/portfolio-app.html`, built by Vite single-file plugin.
- **Browser entry points:** `portfolio-app.html` + `src/portfolio-app.ts`.

### Live update flow

```
Claude calls set_holdings (MCP)
  → portfolio-tracker writes default/portfolio/value
  → CacheBadger fires SSE (path=default/portfolio/value)
  → browser portfolio UI receives event
  → browser fetches fresh record from CacheBadger
  → UI re-renders (doughnut + table + total flash)
```

The browser's relationship to CacheBadger mirrors `portfolio-tracker/src/tracker.ts` exactly: open `EventSource` on `/subscribe?path=...`, on each `put` action fetch the current record.

## Data flow

### Tool call (initial open)

`get_portfolio` returns:

```json
{
  "cacheBadgerUrl": "http://localhost:5050",
  "initialValue": {
    "total": 12345.67,
    "currency": "USD",
    "computed_at": "2026-04-14T12:00:00.000Z",
    "positions": [
      { "ticker": "AAPL", "shares": 10, "price": 182.50, "value": 1825.00 }
    ]
  }
}
```

- `cacheBadgerUrl` is read from `process.env.CACHEBADGER_BROWSER_URL`, defaulting to `http://localhost:5050`. This is distinct from `CACHEBADGER_URL`, which is the Docker-internal address (`http://cachebadger:5050`).
- `initialValue` is read from CacheBadger via a new `getRecord()` in `chart-app/src/cachebadger.ts` at path `default/portfolio/value`. If the record doesn't exist yet, `initialValue` is `null`.

### Browser bootstrap

1. `app.ontoolresult` receives tool result → parse JSON → render `initialValue` (or empty state if null).
2. Open `new EventSource(`${cacheBadgerUrl}/subscribe?path=default/portfolio/value`)`.
3. On each SSE message with `action === "put"`: fetch `${cacheBadgerUrl}/records/default/portfolio/value`, re-render.

### Why fetch-on-tick instead of using event payload

CacheBadger's SSE events are change *notifications*, not full records. This matches how `portfolio-tracker` consumes them (see `tracker.ts` — it calls `fetchCurrentPrices()` on each tick). Keeping the browser consistent with the server-side subscriber pattern is deliberate.

## UI component

### Layout

```
┌─────────────────────────────────────────────┐
│  Portfolio                     ● live       │
├──────────────────┬──────────────────────────┤
│                  │  AAPL   10 sh × $182.50  │
│    ┌──────┐      │         = $1,825.00  15%│
│    │$12.3k│      │  GOOGL   5 sh × $142.30  │
│    │ USD  │      │         =   $711.50   6% │
│    └──────┘      │  MSFT   20 sh × $415.20  │
│                  │         = $8,304.00  68% │
│  Updated 2s ago  │  ...                     │
└──────────────────┴──────────────────────────┘
```

### Elements

- **Header:** "Portfolio" + connection indicator (small dot + label: "● live" in green when SSE is open, "● reconnecting" in grey after `onerror`).
- **Left panel:** Chart.js doughnut chart. One slice per position, colored from a small palette. Total value and currency rendered inside the doughnut hole via CSS overlay positioned over the canvas center. Below the chart: "Updated Xs ago" — computed from `computed_at`, refreshed on a 1s `setInterval`.
- **Right panel:** position table with columns: ticker, shares, price, value, % of total.
- **Empty state:** "No portfolio value computed yet. Fetch stock prices first." — shown when `initialValue` is null and no subsequent update has arrived.
- **Update flash:** on each SSE-triggered re-render, apply a 200ms background highlight to the total. This makes the push visible during demos.

### Chart update

On each update, call `chart.data.datasets[0].data = newValues` and `chart.update()` — native Chart.js animation. Do not `destroy()` and recreate the chart.

### Styling

Plain CSS in `<style>`. No frameworks. Sans-serif, white background — consistent with `mcp-app.html`.

### Dependencies

- `@modelcontextprotocol/ext-apps` — `App.connect()`, `ontoolresult`.
- `chart.js` — `Chart, DoughnutController, ArcElement, Tooltip, Legend`.

Both are already dependencies of `chart-app`.

## Error handling

Scaled to demo needs — no defensive overkill.

- **SSE `onerror`:** set connection indicator to "reconnecting". Browser `EventSource` auto-reconnects; we don't manage retries. On reconnect, next `put` event triggers fresh fetch — state converges naturally.
- **Record fetch 404:** show empty state.
- **Record fetch other non-OK:** log to console, keep previous render. Connection indicator remains "live" as long as SSE is open.
- **Tool call when CacheBadger is unreachable server-side:** `initialValue` returns null; browser shows empty state; SSE still attempts to connect.
- **Malformed portfolio record:** `isValidPortfolioValue()` type guard in browser (mirrors `isValidHoldings` in `tracker.ts`). Invalid → empty state + console warning.
- **Tickers with no price:** already handled by `computePortfolioValue` (price defaults to 0). Render `$0.00`.

**Not handled (by design):**
- Retry logic, exponential backoff, offline caching — `EventSource` handles reconnect; CacheBadger is always up in the demo.
- Multiple UI instances — each opens its own SSE; works out of the box.

## Testing

- **No new unit tests.** `chart-app` has no existing test harness; adding one just for this component is scope creep.
- **Existing tests unchanged.** `portfolio-tracker/tests/tracker.test.ts` still covers `computePortfolioValue` and `isValidHoldings`.

### Manual verification checklist

1. `docker compose up -d` → all services healthy.
2. `fetch_prices` for AAPL/GOOGL/MSFT on stock-server.
3. `get_portfolio` on chart-app → UI opens with doughnut + table + total; indicator is "● live".
4. `set_holdings` with a changed map → within ~1s UI re-renders; total flashes.
5. `fetch_prices` again with changed prices → total updates; doughnut slices re-animate.
6. Fresh CacheBadger (no portfolio value record): open UI → empty state shown.

## File inventory

### New

- `packages/chart-app/portfolio-app.html` — HTML entry point.
- `packages/chart-app/src/portfolio-app.ts` — browser-side TS.

### Modified

- `packages/chart-app/src/cachebadger.ts` — add `getRecord()` (read-only, mirrors pattern from `portfolio-tracker/src/cachebadger.ts`).
- `packages/chart-app/server.ts`:
  - Add `get_portfolio` tool via `registerAppTool` returning `{ cacheBadgerUrl, initialValue }`.
  - Register resource `ui://portfolio/value/app.html` serving `dist/portfolio-app.html`.
  - Read `CACHEBADGER_BROWSER_URL` env (default `http://localhost:5050`).
- `packages/chart-app/package.json` — extend `build:ui` to build both entries. Use composite script:
  - `build:ui:chart`: `INPUT=mcp-app.html vite build`
  - `build:ui:portfolio`: `INPUT=portfolio-app.html vite build`
  - `build:ui`: runs both sequentially. Keeps the existing `INPUT` env-var pattern intact.
- `packages/chart-app/vite.config.ts` — unchanged (still reads `INPUT`).
- `docker-compose.yml` — add `CACHEBADGER_BROWSER_URL=http://localhost:5050` to `chart-app` environment. Explicit over default.

### Unchanged

- `portfolio-tracker/*` — already writes `default/portfolio/value` on price changes and on `set_holdings`.
- `stock-server/*` — unrelated.
- `cachebadger` sibling repo — CORS already enabled via `app.use(cors())` in `src/app.ts`.

## Demo flow this enables

1. `fetch_prices` for AAPL, GOOGL, MSFT (stock-server).
2. `get_portfolio` (chart-app) — UI opens with breakdown.
3. `get_price_chart` for AAPL (chart-app) — chart opens.
4. `set_holdings` with new shares (portfolio-tracker) — portfolio UI auto-updates without any further tool call, visibly flashing the new total.

Step 4 is the CacheBadger pitch: data changes anywhere → every subscriber reflects it, automatically.
