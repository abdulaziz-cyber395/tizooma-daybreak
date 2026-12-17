// Monthly calendar with a heatmap and the selected day's habits.
import { dayEntries, summarise } from "./analytics.js";
import { addDays, addMonths, eachDay, endOfMonth, formatDate, orderedWeekdays, startOfMonth, startOfWeek, WEEKDAY_NAMES } from "./utils.js";
import { button, h, iconButton, pageHeader } from "./ui.js";
import { habitRow } from "./views/habit-list.js";

const state = { month: null, selected: null, filter: "" };

/** none | full | partial | missed | open: shared with the consistency heatmap. */
export function dayLevel(summary, date, today) {
  if (date > today || summary.total === 0) return "none";
  if (summary.completed === summary.total) return "full";
  if (summary.completed || summary.partial) return "partial";
  return summary.missed ? "missed" : "open";
}

export function describeDay(summary, date) {
  const day = formatDate(date, { weekday: "long", day: "numeric", month: "long" });
  if (summary.total === 0) return `${day}: nothing scheduled`;
  return `${day}: ${summary.completed} of ${summary.total} completed` + (summary.missed ? `, ${summary.missed} missed` : "") + (summary.partial ? `, ${summary.partial} partly done` : "");
}

export function calendarView(ctx, linkedDate) {
  const { today, index, settings } = ctx;
  if (linkedDate && linkedDate !== state.linked) { state.selected = linkedDate; state.month = startOfMonth(linkedDate); }
  state.linked = linkedDate;
  state.selected ??= today;
  state.month ??= startOfMonth(state.selected);
  const habits = state.filter ? ctx.habits.filter((x) => x.id === state.filter) : ctx.habits;
  if (state.filter && habits.length === 0) state.filter = "";

  const move = (n) => {
    state.month = addMonths(state.month, n);
    state.selected = state.month === startOfMonth(today) ? today : state.month;
    ctx.render();
  };
  const first = startOfWeek(state.month, settings.weekStart);
  const end = addDays(startOfWeek(endOfMonth(state.month), settings.weekStart), 6);

  const cells = eachDay(first, end).map((date) => {
    if (date.slice(0, 7) !== state.month.slice(0, 7)) return h("span", { class: "day day-outside" });
    const summary = summarise(dayEntries(habits, index, date, today));
    return h("button", {
      style: `--p:${summary.total && date <= today ? Math.round((summary.completed / summary.total) * 100) : 0}%`,
      type: "button", class: `day level-${dayLevel(summary, date, today)}${date === today ? " is-today" : ""}`,
      "aria-pressed": String(date === state.selected), "aria-label": describeDay(summary, date), "data-key": `day-${date}`,
      onclick: () => { state.selected = date; ctx.render(); },
    }, h("span", null, String(Number(date.slice(8)))), summary.missed > 0 && h("i", { class: "miss-dot", "aria-hidden": "true" }));
  });

  const past = eachDay(state.month, endOfMonth(state.month)).filter((d) => d <= today)
    .map((date) => ({ date, s: summarise(dayEntries(habits, index, date, today)) })).filter((x) => x.s.total);
  const done = past.reduce((n, x) => n + x.s.completed, 0);
  const due = past.reduce((n, x) => n + x.s.total, 0);
  const notes = ctx.records.filter((r) => r.note && r.date.startsWith(state.month.slice(0, 7)) && habits.some((x) => x.id === r.habitId))
    .sort((a, b) => b.date.localeCompare(a.date));

  const entries = dayEntries(habits, index, state.selected, today);
  const summary = summarise(entries);
  // Flexible habits have no fixed day, so offer them here for back-filling.
  const extra = habits.filter((x) => !entries.some((e) => e.habit.id === x.id) && state.selected <= today && state.selected >= x.startDate &&
    x.schedules.some((v) => v.frequency === "weekly") && !x.inactive.some((p) => state.selected >= p.from && (p.to === null || state.selected < p.to)));

  return [
    pageHeader("Calendar", "Your history, day by day."),
    h("div", { class: "toolbar" },
      h("div", { class: "month-nav" },
        iconButton("left", "Previous month", { "data-key": "prev", onclick: () => move(-1) }),
        h("h2", { "aria-live": "polite" }, formatDate(state.month, { month: "long", year: "numeric" })),
        iconButton("right", "Next month", { "data-key": "next", onclick: () => move(1) }),
        button("Today", { "data-key": "go-today", onclick: () => { state.month = startOfMonth(today); state.selected = today; ctx.render(); } })),
      ctx.habits.length > 0 && h("label", { class: "inline-field" }, h("span", { class: "sr-only" }, "Show habit"),
        h("select", { value: state.filter, "data-key": "filter", onchange: (e) => { state.filter = e.target.value; ctx.render(); } },
          h("option", { value: "" }, "All habits"), ctx.habits.map((x) => h("option", { value: x.id }, x.name))))),
    h("ul", { class: "figures" }, [["Perfect days", past.filter((x) => x.s.completed === x.s.total).length], ["Completed", done], ["Month so far", due ? `${Math.round((done / due) * 100)}%` : "–"]]
      .map(([label, n]) => h("li", null, h("b", null, String(n)), label))),
    h("div", { class: "calendar-layout" },
      h("section", { class: "panel" },
        h("div", { class: "calendar" }, orderedWeekdays(settings.weekStart).map((d) => h("span", { class: "weekday" }, WEEKDAY_NAMES[d])), cells),
        h("ul", { class: "legend" }, [["full", "All completed"], ["partial", "Partly"], ["missed", "Missed"], ["none", "Nothing due"]].map(([level, text]) =>
          h("li", null, h("span", { class: `swatch level-${level}` }, level === "missed" && h("i", { class: "miss-dot" })), text)))),
      h("section", { "aria-live": "polite" },
        h("h2", { class: "section-title" }, formatDate(state.selected, { weekday: "long", day: "numeric", month: "long" })),
        h("p", { class: "muted" }, summary.total === 0 ? "Nothing scheduled or recorded."
          : state.selected > today ? `${summary.total} scheduled` : `${summary.percent}% completed (${summary.completed} of ${summary.total})`),
        h("ul", { class: "habit-list" }, entries.map((e) => habitRow(ctx, e, state.selected))),
        extra.length > 0 && [h("h3", { class: "section-title" }, "Flexible habits"),
          h("ul", { class: "habit-list" }, extra.map((habit) => {
            const record = index.get(`${habit.id}|${state.selected}`);
            return habitRow(ctx, { habit, record, outcome: record?.status === "skipped" ? "skipped" : "pending" }, state.selected);
          }))])),
    notes.length > 0 && h("section", { class: "panel" }, h("h2", null, "Notes this month"),
      h("ul", { class: "history" }, notes.map((r) => h("li", null,
        h("a", { href: `#/calendar/${r.date}` }, `${formatDate(r.date, { day: "numeric", month: "short" })}, ${habits.find((x) => x.id === r.habitId).name}`),
        h("span", null, r.note))))),
  ];
}
