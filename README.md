# CacheBadger Stocks Example

A three-server MCP demo showing [CacheBadger](../cachebadger) as a shared data layer.

**What it demonstrates:** MCP servers pass references through CacheBadger instead of raw data through the agent's context window. The portfolio tracker reacts to price changes autonomously via SSE — the agent never sees the raw price arrays.

## Architecture

```
Agent ──stdio──► stock-server       (writes prices to CacheBadger)
      ──stdio──► portfolio-tracker  (reads portfolio value from CacheBadger)
      ──http───► chart-app          (renders price history chart)
                                            │
                           CacheBadger ◄────┘ (port 5050)
                           (SSE) ────────► portfolio-tracker background loop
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
      "args": [
        "run", "--rm", "-i",
        "--network=cachebadger-stocks-example_default",
        "-e", "CACHEBADGER_URL=http://cachebadger:5050",
        "cachebadger-stocks/stock-server"
      ]
    },
    "portfolio-tracker": {
      "command": "docker",
      "args": [
        "run", "--rm", "-i",
        "--network=cachebadger-stocks-example_default",
        "-e", "CACHEBADGER_URL=http://cachebadger:5050",
        "cachebadger-stocks/portfolio-tracker"
      ]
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

## CacheBadger URIs used

| URI | Content | Written by |
|-----|---------|------------|
| `mstore://default/stocks/prices/{TICKER}` | `{ price, currency }` | stock-server |
| `mstore://default/stocks/history/{TICKER}/{timestamp}` | `{ price, currency }` | stock-server |
| `mstore://default/portfolio/value` | `{ total, currency, positions, computed_at }` | portfolio-tracker |

## Hardcoded portfolio

| Ticker | Shares |
|--------|--------|
| AAPL   | 10     |
| GOOGL  | 5      |
| MSFT   | 20     |
