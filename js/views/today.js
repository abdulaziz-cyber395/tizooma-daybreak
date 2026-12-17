import { dayEntries, flexibleWeek, isFixedDue, isFlexibleOn, summarise } from "../analytics.js";
import { dayLevel, describeDay } from "../calendar.js";
import { addDays, formatDate, startOfWeek } from "../utils.js";
import { button, emptyState, h, pageHeader } from "../ui.js";
import { habitForm } from "./habit-form.js";
import { templates } from "./habits.js";
import { habitRow } from "./habit-list.js";

let lastPercent = 0;

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning." : hour < 18 ? "Good afternoon." : "Good evening.";
}

function ring(percent) {
  const circle = (cls) => {
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    for (const [k, v] of Object.entries({ class: cls, cx: 60, cy: 60, r: 52, pathLength: 100 })) c.setAttribute(k, v);
    return c;
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 120 120");
  svg.setAttribute("aria-hidden", "true");
  const value = circle("ring-value");
  value.style.strokeDashoffset = 100 - lastPercent;
  value.style.opacity = percent || lastPercent ? 1 : 0;
  svg.append(circle("ring-track"), value);
  // Animate from the previous value to the new one.
  requestAnimationFrame(() => requestAnimationFrame(() => { value.style.strokeDashoffset = 100 - percent; }));
  lastPercent = percent;
  return h("div", { class: "ring" }, svg, h("strong", null, `${percent}%`));
}

export function todayView(ctx) {
  const { habits, index, today, settings } = ctx;
  const add = () => button("New habit", { kind: "primary", icon: "plus", onclick: () => habitForm(ctx) });
  const header = pageHeader("Today", `${formatDate(today, { weekday: "long", day: "numeric", month: "long" })} · ${greeting()}`, habits.length > 0 && add());
  if (habits.length === 0)
    return [header, h("section", { class: "panel welcome" },
      h("h2", null, "Make progress. Build consistency."),
      h("p", { class: "muted" }, "Start with one activity that matters to you."),
      h("ol", { class: "steps" }, [["Plan", "Choose a habit and the days you will do it."], ["Act", "Tick it off or log an amount here."], ["Understand", "Watch your record build in Calendar and Progress."]]
        .map(([title, text]) => h("li", null, h("b", null, title), h("span", null, text)))),
      add(), templates(ctx))];

  const byTime = (a, b) => (a.habit.time || "99").localeCompare(b.habit.time || "99");
  const entries = dayEntries(habits, index, today, today).sort(byTime);
  // Flexible habits not yet done today sit apart, so resting does not lower the day's score.
  const week = startOfWeek(today, settings.weekStart);
  const flexible = habits
    .filter((x) => isFlexibleOn(x, today) && !entries.some((e) => e.habit.id === x.id))
    .map((habit) => ({ habit, record: index.get(`${habit.id}|${today}`), week: flexibleWeek(habit, index, week, today) }))
    .map((e) => ({ ...e, outcome: e.record?.status === "skipped" ? "skipped" : "pending" }));
  const progressText = (habit) => {
    const w = flexibleWeek(habit, index, week, today);
    return w && !isFixedDue(habit, today) ? `${w.done} of ${w.target} this week` : null;
  };

  const s = summarise(entries);
  const remaining = s.total - s.completed - s.skipped;
  const summary = h("section", { class: "progress glass", "aria-label": "Today's progress" },
    ring(s.percent ?? 0),
    h("div", null,
      h("h2", null, s.total === 0 ? "Nothing due today" : remaining === 0 && s.skipped === 0 ? "All done for today" : remaining === 0 ? "Nothing left for today" : `${remaining} to go`),
      s.total === 0
        ? h("p", { class: "muted" }, "Add progress to a flexible habit below, or take the day off.")
        : h("ul", { class: "tally" }, [["Completed", s.completed], ["Scheduled", s.total], s.partial && ["Partly done", s.partial], s.skipped && ["Skipped", s.skipped]]
          .filter(Boolean).map(([label, n]) => h("li", null, h("b", null, String(n)), label)))));

  // Group by time of day only when at least one habit has a time.
  const slot = ({ habit }) => !habit.time ? "Anytime" : habit.time < "12:00" ? "Morning" : habit.time < "17:00" ? "Afternoon" : "Evening";
  const timed = entries.some((e) => e.habit.time);
  const groups = (timed ? ["Morning", "Afternoon", "Evening", "Anytime"] : ["Today"])
    .map((title) => [title, timed ? entries.filter((e) => slot(e) === title) : entries])
    .filter(([, list]) => list.length);

  const strip = h("ol", { class: "week-days", "aria-label": "This week" }, Array.from({ length: 7 }, (_, i) => {
    const date = addDays(week, i);
    const day = summarise(dayEntries(habits, index, date, today));
    return h("li", null, h("a", { href: `#/calendar/${date}`, class: `level-${dayLevel(day, date, today)}`, "aria-label": describeDay(day, date), ...(date === today && { "aria-current": "date" }) },
      formatDate(date, { weekday: "short" }), h("b", null, String(Number(date.slice(8)))), h("i")));
  }));

  summary.append(strip);

  return [
    header,
    summary,
    ...groups.map(([title, list]) => h("section", null, h("h2", { class: "section-title" }, title),
      h("ul", { class: "habit-list" }, list.map((e) => habitRow(ctx, e, today, progressText(e.habit)))))),
    flexible.length > 0 && h("section", null, h("h2", { class: "section-title" }, "Flexible this week"),
      h("ul", { class: "habit-list" }, flexible.map((e) => habitRow(ctx, e, today, `${e.week.done} of ${e.week.target} this week${e.week.met ? ", goal met" : ""}`)))),
  ];
}
