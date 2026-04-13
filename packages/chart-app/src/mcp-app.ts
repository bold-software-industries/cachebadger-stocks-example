// src/mcp-app.ts
import { App } from "@modelcontextprotocol/ext-apps";
import { Chart, LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend } from "chart.js";

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend);

interface DataPoint { timestamp: string; price: number; }
interface ToolResult { ticker: string; dataPoints: DataPoint[]; }

const canvas = document.getElementById("chart") as HTMLCanvasElement;
const statusEl = document.getElementById("status") as HTMLSpanElement;
const emptyEl = document.getElementById("empty") as HTMLParagraphElement;
const selectEl = document.getElementById("ticker") as HTMLSelectElement;

let chart: Chart | null = null;

const app = new App({ name: "Price Chart App", version: "1.0.0" });
app.connect();

function renderChart(data: ToolResult): void {
  const { ticker, dataPoints } = data;

  if (!Array.isArray(dataPoints)) {
    statusEl.textContent = "Invalid data received";
    return;
  }

  if (dataPoints.length === 0) {
    canvas.hidden = true;
    emptyEl.hidden = false;
    statusEl.textContent = `No data for ${ticker}`;
    return;
  }

  canvas.hidden = false;
  emptyEl.hidden = true;

  const labels = dataPoints.map((d) =>
    new Date(d.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  );
  const values = dataPoints.map((d) => d.price);

  if (chart) chart.destroy();
  chart = new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: `${ticker} price (USD)`,
        data: values,
        borderColor: "#4f46e5",
        backgroundColor: "rgba(79,70,229,0.08)",
        tension: 0.2,
        pointRadius: 3,
        fill: true,
      }],
    },
    options: {
      responsive: true,
      plugins: { legend: { display: true } },
      scales: {
        y: { beginAtZero: false },
      },
    },
  });

  const latest = values[values.length - 1];
  statusEl.textContent = `${ticker}: $${latest.toFixed(2)} (${dataPoints.length} data points)`;
}

app.ontoolresult = (result) => {
  const text = result.content?.find((c: { type: string }) => c.type === "text") as { text: string } | undefined;
  if (!text) return;
  try {
    renderChart(JSON.parse(text.text) as ToolResult);
  } catch {
    statusEl.textContent = "Failed to parse chart data";
  }
};

selectEl.addEventListener("change", async () => {
  statusEl.textContent = "Loading…";
  try {
    const result = await app.callServerTool({
      name: "get_price_chart",
      arguments: { ticker: selectEl.value },
    });
    const text = result.content?.find((c: { type: string }) => c.type === "text") as { text: string } | undefined;
    if (text) renderChart(JSON.parse(text.text) as ToolResult);
  } catch {
    statusEl.textContent = "Error fetching chart data";
  }
});
