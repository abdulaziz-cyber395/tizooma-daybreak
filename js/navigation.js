// Hash-based routing: screens change without reloading the page, and work from any host.
import { challengesView } from "./views/challenges.js";
import { calendarView } from "./calendar.js";
import { isDateKey } from "./utils.js";
import { h, icon } from "./ui.js";
import { todayView } from "./views/today.js";
import { detailView, habitsView } from "./views/habits.js";
import { statisticsView } from "./views/statistics.js";
import { settingsView } from "./views/settings.js";

const DESTINATIONS = [
  ["today", "Today"], ["habits", "Habits"], ["challenges", "Challenges", "target"], ["calendar", "Calendar"], ["statistics", "Progress", "stats"], ["settings", "Settings"],
];

export function currentRoute() {
  const [, name = "today", param] = location.hash.split("/");
  return DESTINATIONS.some(([key]) => key === name) ? { name, param } : { name: "today" };
}

export function renderNav(route) {
  const nav = document.getElementById("nav-list");
  if (!nav.childElementCount)
    nav.append(...DESTINATIONS.map(([key, label, iconName]) =>
      h("li", null, h("a", { href: `#/${key}`, "data-route": key }, icon(iconName ?? key, 22), h("span", null, label)))));
  for (const link of nav.querySelectorAll("a")) {
    if (link.dataset.route === route.name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

export function viewFor(ctx, route) {
  if (route.name === "habits") return route.param ? detailView(ctx, route.param) : habitsView(ctx);
  if (route.name === "challenges") return challengesView(ctx);
  if (route.name === "calendar") return calendarView(ctx, isDateKey(route.param) ? route.param : null);
  if (route.name === "statistics") return statisticsView(ctx);
  if (route.name === "settings") return settingsView(ctx);
  return todayView(ctx);
}
