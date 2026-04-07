// src/index.ts
import { startTracker } from "./tracker.js";
import { startMcpServer } from "./server.js";

// Start SSE tracker in background — returns immediately, runs event-driven
startTracker();

// Start MCP stdio server — blocks until stdin closes
await startMcpServer();
