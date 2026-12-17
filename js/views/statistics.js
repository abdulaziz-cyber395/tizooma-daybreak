import {
  activeToday, dayEntries, firstDate, habitOpportunities, overallOpportunities, overallStreaks, rate, summarise, weeklyReview,
} from "../analytics.js";
import { barChart } from "../charts.js";
import { dayLevel, describeDay } from "../calendar.js";
import { addDays, addMonths, eachDay, endOfMonth, formatDate, startOfMonth, startOfWeek } from "../utils.js";
import { button, emptyState, h, icon, iconButton, pageHeader, segmented, stat } from "../ui.js";

let tab = "overview";
let weeksBack = 0;
let period = 30;

const HEAT_WEEKS = 26;

export function heatmap(ctx, habits, title) {
  const { index, today, settings } = ctx;
  const start = addDays(startOfWeek(today, settings.weekStart), -7 * (HEAT_WEEKS - 1));
  return h("section", { class: "panel" }, h("h2", null, title),
    h("p", { class: "muted small" }, `The last ${HEAT_WEEKS} weeks. Select a day to open it in the calendar.`),
    h("div", { class: "heatmap" }, eachDay(start, addDays(start, HEAT_WEEKS * 7 - 1)).map((date) => {
      if (date > today) return h("span", null);
      const summary = summarise(dayEntries(habits, index, date, today));
      const label = describeDay(summary, date);
      return h("a", { class: `level-${dayLevel(summary, date, today)}`, href: `#/calendar/${date}`, title: label, "aria-label": label, tabindex: "-1" });
    })),
    h("ul", { class: "legend" }, [["full", "All completed"], ["partial", "Partly"], ["missed", "Missed"], ["none", "Nothing due"]].map(([level, text]) =>
      h("li", null, h("span", { class: `swatch level-${level}` }), text))));
}

const pct = (value) => (value === null ? "–" : `${value}%`);

function overview(ctx) {
  const { habits, records, index, today, settings } = ctx;
  const opp = (from, to) => overallOpportunities(habits, index, from, to, today, settings.weekStart);
  const thisWeek = startOfWeek(today, settings.weekStart);
  const all = opp(firstDate(habits, today), today);
  const week = opp(thisWeek, addDays(thisWeek, 6));
  const month = opp(startOfMonth(today), endOfMonth(today));
  const streak = overallStreaks(habits, index, today);
  const days = (n) => `${n} day${n === 1 ? "" : "s"}`;

  const daily = Array.from({ length: period }, (_, i) => {
    const date = addDays(today, i - period + 1);
    const s = summarise(dayEntries(habits, index, date, today));
    // Today is left out until something is recorded, so an unfinished day is not shown as 0%.
    const open = date === today && s.completed === 0;
    return { label: formatDate(date, { day: "numeric", month: "short" }), done: s.completed, total: open ? 0 : s.total };
  });
  const weekly = Array.from({ length: 12 }, (_, i) => {
    const from = addDays(thisWeek, -7 * (11 - i));
    return { label: formatDate(from, { day: "numeric", month: "short" }), ...opp(from, addDays(from, 6)) };
  });
  const monthly = Array.from({ length: 6 }, (_, i) => {
    const from = addMonths(today, i - 5);
    return { label: formatDate(from, { month: "short", year: "2-digit" }), ...opp(from, endOfMonth(from)) };
  });
  const from30 = addDays(today, 1 - period);
  const inPeriod = opp(from30, today);
  const perHabit = habits
    .map((habit) => ({ habit, o: habitOpportunities(habit, index, from30, today, today, settings.weekStart) }))
    .filter((x) => x.o.total > 0)
    .sort((a, b) => rate(b.o) - rate(a.o));

  return [
    segmented("Reporting period", [[7, "7 days"], [30, "30 days"], [90, "90 days"]], period, (v) => { period = v; ctx.render(); }),
    h("section", { class: "hero" },
      h("div", null, h("strong", null, pct(rate(inPeriod))), h("p", null, `${inPeriod.done} of ${inPeriod.total} completed in ${period} days`)),
      h("ul", { class: "figures" }, [["Current streak", days(streak.current)], ["Best streak", days(streak.best)], ["This week", pct(rate(week))], ["This month", pct(rate(month))],
        ["All time", pct(rate(all))], ["Total completed", records.filter((r) => r.status === "completed").length], ["Active habits", activeToday(habits, today).length]]
        .map(([label, n]) => h("li", null, h("b", null, String(n)), label)))),
    barChart("Daily trend", `Share of each day's habits completed, last ${period} days.`, daily),
    barChart("Weekly performance", "Last 12 weeks, including the current one.", weekly),
    barChart("Monthly trend", "Last 6 months.", monthly),
    h("section", { class: "panel" }, h("h2", null, "Habit performance"), h("p", { class: "muted small" }, `Last ${period} days, highest first.`),
      perHabit.length === 0
        ? h("p", { class: "muted" }, "No habit has been due in this period.")
        : h("ul", { class: "performance" }, perHabit.map(({ habit, o }) =>
            h("li", null, h("a", { href: `#/habits/${habit.id}` },
              h("span", null, icon(habit.icon, 18), habit.name),
              h("span", { class: "muted" }, `${rate(o)}% · ${o.done}/${o.total}`),
              h("span", { class: "meter", "aria-hidden": "true" }, h("span", { style: `width:${rate(o)}%` }))))))),
    heatmap(ctx, habits, "Consistency heatmap"),
    h("details", { class: "panel" }, h("summary", null, "How these numbers are calculated"),
      h("ul", null, [
        "Rate = completed ÷ scheduled occurrences. A habit set for three times a week counts three per week, not seven.",
        "Days before a habit's start date, and paused or archived periods, are not counted.",
        "Skipped and partly done habits count as scheduled but not completed.",
        "Today and the current week count against you only once they can no longer be completed.",
        "A week of a “times a week” habit belongs to the month in which the week ends.",
        "The overall streak is consecutive days with every daily or chosen-day habit completed. Skips and days with nothing due neither break nor extend it. “Times a week” habits have their own streak, in weeks.",
      ].map((text) => h("li", null, text)))),
  ];
}

function review(ctx) {
  const { habits, index, today, settings } = ctx;
  const day = addDays(today, -7 * weeksBack);
  const r = weeklyReview(habits, index, day, today, settings.weekStart);
  const list = (title, rows, empty, detail) =>
    h("section", { class: "panel" }, h("h2", null, title),
      rows.length === 0
        ? h("p", { class: "muted" }, empty)
        : h("ul", { class: "history" }, rows.slice(0, 5).map((row) => h("li", null, h("a", { href: `#/habits/${row.habit.id}` }, row.habit.name), h("span", null, detail(row))))));
  const now = (row) => `${row.rate}% (${row.done} of ${row.total})`;
  const change = (row) => `${row.previousRate}% → ${row.rate}%`;
  const short = (d) => formatDate(d, { day: "numeric", month: "short" });

  return [
    h("div", { class: "month-nav" },
      iconButton("left", "Previous week", { "data-key": "week-prev", onclick: () => { weeksBack += 1; ctx.render(); } }),
      h("h2", { "aria-live": "polite" }, `${short(r.from)} – ${short(r.to)}`),
      iconButton("right", "Next week", { "data-key": "week-next", disabled: weeksBack === 0, onclick: () => { weeksBack -= 1; ctx.render(); } })),
    h("ol", { class: "week-strip" }, eachDay(r.from, r.to).map((date) => {
      const s = summarise(dayEntries(habits, index, date, today));
      const p = s.total && date <= today ? Math.round((s.completed / s.total) * 100) : 0;
      return h("li", null, h("a", { href: `#/calendar/${date}`, "aria-label": describeDay(s, date) },
        h("span", { class: "bar" }, h("i", { style: `height:${p}%` })), formatDate(date, { weekday: "short" })));
    })),
    h("section", { class: "panel review-head" },
      h("strong", null, pct(r.rate)),
      h("div", null, weeksBack === 0 && h("p", { class: "muted small" }, "This week so far"), r.summary.map((line) => h("p", null, line)))),
    list("Most consistent", r.consistent, "No habit reached 80% this week.", now),
    list("Needs attention", r.needsAttention, "No habit fell below 50% this week.", now),
    list("Improved", r.improved, "No habit improved on the week before.", change),
    list("Declined", r.declined, "No habit declined from the week before.", change),
  ];
}

export function statisticsView(ctx) {
  const header = pageHeader("Progress", "Based only on what you have recorded.");
  if (ctx.habits.length === 0 || !ctx.records.some((r) => r.status !== "none"))
    return [header, emptyState("Nothing to measure yet", "Add a habit and record a few days. Your statistics will appear here.", button("Go to My Habits", { kind: "primary", onclick: () => { location.hash = "#/habits"; } }))];
  return [
    header,
    segmented("Statistics view", [["overview", "Overview"], ["review", "Weekly review"]], tab, (v) => { tab = v; weeksBack = 0; ctx.render(); }),
    ...(tab === "overview" ? overview(ctx) : review(ctx)),
  ];
}
