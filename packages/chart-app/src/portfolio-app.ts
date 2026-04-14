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
const currencyEl = document.getElementById("currency") as HTMLDivElement;

let chart: Chart | null = null;
let computedAt: string | null = null;
let cacheBadgerUrl = "http://localhost:5050";
let subscriptionStarted = false;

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
  currencyEl.textContent = value.currency;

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
  if (subscriptionStarted) return;
  subscriptionStarted = true;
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
