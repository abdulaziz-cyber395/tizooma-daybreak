// Start-up: load local data, render the current screen, and keep it fresh.
import { indexRecords } from "./analytics.js";
import { destroyCharts, mountCharts } from "./charts.js";
import { endOldChallengeHabits, listChallenges } from "./challenges.js";
import { keepSafetyCopy, protectStorage, recoverIfEmpty } from "./safety.js";
import { listRecords } from "./completions.js";
import { listHabits } from "./habits.js";
import { currentRoute, renderNav, viewFor } from "./navigation.js";
import { checkReminders } from "./reminders.js";
import { getSettings } from "./settings.js";
import { toKey } from "./utils.js";
import { button, emptyState, h, toast } from "./ui.js";

const main = document.getElementById("main");
const channel = "BroadcastChannel" in window ? new BroadcastChannel("tizooma") : null;
const ctx = { habits: [], records: [], challenges: [], index: new Map(), settings: null, today: toKey(new Date()) };
let shownPath = "";

function applyTheme(theme) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0E0E1C" : "#F2F2F7";
  // A non-critical copy so the next launch paints in the right theme straight away.
  try { localStorage.setItem("tizooma-theme", theme); } catch { /* storage may be blocked */ }
}

function render() {
  const route = currentRoute();
  const path = `${route.name}/${route.param ?? ""}`;
  const changedScreen = path !== shownPath;
  const focused = document.activeElement?.dataset?.key;
  const scroll = window.scrollY;
  destroyCharts();
  renderNav(route);
  main.replaceChildren(h("div", { class: changedScreen ? "screen enter" : "screen" }, viewFor(ctx, route)));
  mountCharts();
  document.title = `${main.querySelector("h1")?.textContent ?? "TIZOOMA"} · TIZOOMA`;
  if (changedScreen) {
    window.scrollTo(0, 0);
    if (shownPath) main.querySelector("h1")?.focus({ preventScroll: true });
  } else {
    window.scrollTo(0, scroll);
    if (focused && !document.querySelector("dialog[open]")) main.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }
  shownPath = path;
}

async function load() {
  const [habits, records, settings, challenges] = await Promise.all([listHabits(), listRecords(), getSettings(), listChallenges()]);
  Object.assign(ctx, { habits, records, settings, challenges, index: indexRecords(records), today: toKey(new Date()) });
  applyTheme(settings.theme);
  render();
}

function fail(error) {
  console.error(error);
  main.replaceChildren(emptyState("TIZOOMA could not open its storage",
    "Your browser may be blocking local storage, as some private windows do. Your data has not been changed.",
    button("Try again", { kind: "primary", onclick: () => location.reload() })));
}

ctx.render = render;
ctx.refresh = async () => {
  await load().catch(fail);
  await keepSafetyCopy();
  if (ctx.habits.length) ctx.protected = await protectStorage();
  channel?.postMessage("changed");
};

if (channel) channel.onmessage = () => load().catch(fail);
addEventListener("hashchange", () => {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  render();
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (ctx.settings?.theme === "system") { applyTheme("system"); render(); }
});

// Roll over at midnight and fire reminders.
function tick() {
  if (!ctx.settings) return;
  if (toKey(new Date()) !== ctx.today) load().catch(fail);
  checkReminders(ctx);
}
setInterval(tick, 20_000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
document.querySelector(".skip-link").addEventListener("click", (e) => { e.preventDefault(); main.focus(); });

async function start() {
  await endOldChallengeHabits();
  await load();
  if (await recoverIfEmpty(ctx.habits.length)) {
    await load();
    toast("Your habits were restored from the safety copy.", { duration: 8000 });
  }
  await keepSafetyCopy();
  if (ctx.habits.length) ctx.protected = await protectStorage();
}
start().catch(fail);

if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register("service-worker.js").catch((e) => console.warn("Offline support unavailable", e));
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) toast("A new version is ready. Reload to use it.");
  });
}
