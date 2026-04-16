# CacheBadger Stocks Example

A three-server MCP demo showing [CacheBadger](https://github.com/bold-software-industries/cachebadger) as a shared data layer.

**What it demonstrates:** MCP servers pass references through CacheBadger instead of raw data through the agent's context window. The portfolio tracker reacts to price changes autonomously via SSE — the agent never sees the raw price arrays. The portfolio UI panel is itself a CacheBadger subscriber: it updates live in the browser whenever prices or holdings change, without any extra tool call from the agent.

![Demo in MCPJam](assets/demo.png)

## Architecture

```
Agent ──stdio──► stock-server       (writes prices to CacheBadger)
      ──stdio──► portfolio-tracker  (reads/writes portfolio via CacheBadger)
      ──http───► chart-app          (renders live portfolio UI)
                                            │
                           CacheBadger ◄────┘ (port 5050)
                           (SSE) ────────► portfolio-tracker background loop
                           (SSE) ────────► portfolio browser UI (live updates)
```

## Prerequisites

- Docker
- An MCP client that supports MCP Apps (Claude Desktop, Claude.ai, VS Code Copilot, etc.)

## Setup

### 1. Start CacheBadger and the chart-app

From the `cachebadger-stocks-example/` directory:

```bash
docker compose up --build
```

This starts:

- CacheBadger on `http://localhost:5050`
- chart-app MCP server on `http://localhost:3001/mcp`

### 2. Build the stdio server images

```bash
docker build -t cachebadger-stocks/stock-server packages/stock-server
docker build -t cachebadger-stocks/portfolio-tracker packages/portfolio-tracker
```

### 3. Configure your MCP client

Add the following to your MCP client configuration (e.g., Claude Desktop's `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "stock-server": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "--network=cachebadger-stocks-example_default", "-e", "CACHEBADGER_URL=http://cachebadger:5050", "cachebadger-stocks/stock-server"]
    },
    "portfolio-tracker": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "--network=cachebadger-stocks-example_default", "-e", "CACHEBADGER_URL=http://cachebadger:5050", "cachebadger-stocks/portfolio-tracker"]
    },
    "chart-app": {
      "type": "http",
      "url": "http://localhost:3001/mcp"
    }
  }
}
```

> **Note:** `cachebadger-stocks-example_default` is the Docker network created by `docker compose up`. The stdio servers join this network to reach CacheBadger by service name.

### 4. Try it

Start a new chat and use the prompt from [`prompt.md`](./prompt.md).

## MCP tools

| Server            | Tool                  | What it does                                                                            |
| ----------------- | --------------------- | --------------------------------------------------------------------------------------- |
| stock-server      | `fetch_prices`        | Fetches live prices for AAPL, GOOGL, MSFT and writes them to CacheBadger                |
| portfolio-tracker | `get_portfolio_value` | Returns current portfolio total and position breakdown                                  |
| portfolio-tracker | `get_holdings`        | Returns current holdings with last known prices                                         |
| portfolio-tracker | `set_holdings`        | Replaces holdings map; immediately recomputes portfolio value                           |
| chart-app         | `get_portfolio`       | Opens a live portfolio panel (doughnut chart + table); auto-updates via CacheBadger SSE |

## CacheBadger URIs used

| URI                              | Content                                       | Written by                         |
| -------------------------------- | --------------------------------------------- | ---------------------------------- |
| `default/stocks/prices/{TICKER}` | `{ price, currency }`                         | stock-server                       |
| `default/portfolio/holdings`     | `{ TICKER: shares, … }`                       | portfolio-tracker (`set_holdings`) |
| `default/portfolio/value`        | `{ total, currency, positions, computed_at }` | portfolio-tracker                  |

## Default portfolio

| Ticker | Shares |
| ------ | ------ |
| AAPL   | 10     |
| GOOGL  | 5      |
| MSFT   | 20     |

Change it at any time with `set_holdings` on the portfolio-tracker. The portfolio UI panel updates automatically.
