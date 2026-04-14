import { startTracker } from "./tracker.js";
import { startMcpServer } from "./server.js";
await startTracker();
await startMcpServer();
