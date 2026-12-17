// Chart.js bar charts, themed from the CSS custom properties.
import { h } from "./ui.js";

const live = new Set();
let pending = [];

export function destroyCharts() {
  for (const chart of live) chart.destroy();
  live.clear();
  pending = [];
}

/** Canvases can only be drawn once they are in the page. */
export function mountCharts() {
  for (const draw of pending) draw();
  pending = [];
}

/** points: [{ label, done, total }]. A null rate (nothing scheduled) is left as a gap, not a zero. */
export function barChart(title, description, points) {
  const values = points.map((p) => (p.total ? Math.round((p.done / p.total) * 100) : null));
  const figure = h("section", { class: "panel" }, h("h2", null, title), h("p", { class: "muted small" }, description));
  if (values.every((v) => v === null)) {
    figure.append(h("p", { class: "muted chart-empty" }, "Nothing was scheduled in this period yet."));
    return figure;
  }
  const canvas = h("canvas", { role: "img", "aria-label": `${title}. The same figures are in the table below.` });
  figure.append(
    h("div", { class: "chart" }, canvas),
    h("details", null, h("summary", null, "View as table"),
      h("table", null,
        h("thead", null, h("tr", null, ["Period", "Completed", "Scheduled", "Rate"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, points.map((p, i) =>
          h("tr", null, h("th", { scope: "row" }, p.label), h("td", null, String(p.done)), h("td", null, String(p.total)), h("td", null, values[i] === null ? "–" : `${values[i]}%`)))))));

  pending.push(() => {
    if (!window.Chart) return;
    const css = getComputedStyle(document.documentElement);
    const color = (name) => css.getPropertyValue(name).trim();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    live.add(new window.Chart(canvas, {
      type: "bar",
      data: { labels: points.map((p) => p.label), datasets: [{ data: values, backgroundColor: color("--accent"), borderRadius: 4, maxBarThickness: 28 }] },
      options: {
        maintainAspectRatio: false,
        animation: reduce ? false : { duration: 400 },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (c) => `${c.parsed.y}% (${points[c.dataIndex].done} of ${points[c.dataIndex].total})` } },
        },
        scales: {
          x: { grid: { display: false }, border: { color: color("--border") }, ticks: { color: color("--muted"), maxRotation: 0, autoSkipPadding: 12, font: { family: getComputedStyle(document.body).fontFamily, size: 12 } } },
          y: { min: 0, max: 100, border: { display: false }, grid: { color: color("--border") }, ticks: { color: color("--muted"), stepSize: 25, callback: (v) => `${v}%`, font: { family: getComputedStyle(document.body).fontFamily, size: 12 } } },
        },
      },
    }));
  });
  return figure;
}
