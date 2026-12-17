// My Habits list and the individual habit page.
import { habitOpportunities, habitStreaks, latestSchedule, rate, recordKey, scheduleOn } from "../analytics.js";
import { barChart } from "../charts.js";
import { archiveHabit, deleteHabit, reorderHabits, pauseHabit, resumeHabit } from "../habits.js";
import { addDays, addMonths, endOfMonth, formatDate, formatTime, startOfMonth, startOfWeek, WEEKDAY_NAMES } from "../utils.js";
import { attempt, button as textButton, confirmDialog, emptyState, h, icon, iconButton, pageHeader, segmented, stat, toast } from "../ui.js";
import { habitForm } from "./habit-form.js";
import { ideaPicker } from "../ideas.js";
import { heatmap } from "./statistics.js";

export function frequencyText(s) {
  if (s.frequency === "daily") return "Every day";
  if (s.frequency === "weekly") return `${s.weeklyTarget}× a week`;
  return s.weekdays.map((d) => WEEKDAY_NAMES[d]).join(", ");
}

let tab = "active";
let query = "";
let category = "";
let group = "none";
let state = "";
let editing = false;

const STATES = [["", "Any status today"], ["done", "Done today"], ["open", "Not done today"], ["off", "Not due today"]];
const slotOf = (habit) => !habit.time ? "Anytime" : habit.time < "12:00" ? "Morning" : habit.time < "17:00" ? "Afternoon" : "Evening";

function todayState(ctx, habit) {
  if (ctx.index.get(`${habit.id}|${ctx.today}`)?.status === "completed") return "done";
  const s = latestSchedule(habit);
  const due = habit.status === "active" && habit.startDate <= ctx.today &&
    (s.frequency !== "weekdays" || s.weekdays.includes(new Date(`${ctx.today}T12:00`).getDay()));
  return due ? "open" : "off";
}

// Moves one habit to another's position and saves the whole order.
async function move(ctx, id, targetId) {
  const ids = ctx.habits.map((x) => x.id);
  const to = ids.indexOf(targetId);
  ids.splice(to, 0, ...ids.splice(ids.indexOf(id), 1));
  if (await attempt(() => reorderHabits(ids))) await ctx.refresh();
}

function manageRow(ctx, habit, list) {
  const s = latestSchedule(habit);
  const i = list.indexOf(habit);
  const sortable = editing && group === "none" && list.length > 1;
  const arrow = (label, dir, to) => iconButton("left", `Move ${habit.name} ${label}`,
    { class: `icon-btn move-${dir}`, "data-key": `${dir}-${habit.id}`, disabled: !to, onclick: () => move(ctx, habit.id, to.id) });
  const row = h("li", { class: "manage-row", "data-name": habit.name.toLowerCase(), "data-category": habit.category, "data-state": todayState(ctx, habit) },
    h("a", { class: "habit-main", href: `#/habits/${habit.id}`, draggable: "false" },
      h("span", { class: "habit-icon" }, icon(habit.icon)),
      h("span", { class: "habit-text" },
        h("span", { class: "habit-name" }, habit.name),
        h("span", { class: "habit-meta" }, [habit.category, frequencyText(s), s.type === "measurable" && `${s.target} ${s.unit}`].filter(Boolean).join(" · ")))),
    sortable && h("span", { class: "order" }, arrow("up", "up", list[i - 1]), arrow("down", "down", list[i + 1])),
    !sortable && h("span", { class: "chevron", "aria-hidden": "true" }, icon("right", 18)));
  if (sortable) {
    row.draggable = true;
    row.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", habit.id));
    row.addEventListener("dragover", (e) => e.preventDefault());
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      const from = e.dataTransfer.getData("text/plain");
      if (list.some((x) => x.id === from) && from !== habit.id) move(ctx, from, habit.id);
    });
  }
  return row;
}

function groupedLists(ctx, list) {
  const key = group === "category" ? (x) => x.category || "No category" : slotOf;
  const names = group === "none" ? [""] : group === "time" ? ["Morning", "Afternoon", "Evening", "Anytime"] : [...new Set(list.map(key))].sort();
  return names.map((name) => [name, group === "none" ? list : list.filter((x) => key(x) === name)])
    .filter(([, rows]) => rows.length)
    .map(([name, rows]) => h("section", { class: "habit-group" }, name && h("h2", { class: "section-title" }, name),
      h("ul", { class: "habit-list" }, rows.map((habit) => manageRow(ctx, habit, rows)))));
}

export const templates = (ctx) => ideaPicker("Ideas to start from", (idea, category) => habitForm(ctx, undefined, { ...idea, category }));

// Hides rows in place, so typing never loses focus.
function filterRows() {
  const rows = document.querySelectorAll(".manage-row");
  let shown = 0;
  for (const row of rows) {
    row.hidden = !(row.dataset.name.includes(query.toLowerCase()) && (!category || row.dataset.category === category) && (!state || row.dataset.state === state));
    if (!row.hidden) shown++;
  }
  for (const section of document.querySelectorAll(".habit-group")) section.hidden = !section.querySelector(".manage-row:not([hidden])");
  const none = document.querySelector("[data-no-match]");
  if (none) none.hidden = shown > 0 || rows.length === 0;
}

async function act(ctx, action, message) {
  if (await attempt(action)) { await ctx.refresh(); toast(message); }
}

function actions(ctx, habit) {
  const key = (k) => `${k}-${habit.id}`;
  const button = textButton;
  return h("div", { class: "actions" },
    button("Edit", { icon: "edit", "data-key": key("edit"), onclick: () => habitForm(ctx, habit) }),
    habit.status === "active" && button("Pause", { icon: "pause", "data-key": key("pause"), onclick: () => act(ctx, () => pauseHabit(habit.id), "Habit paused") }),
    habit.status === "paused" && button("Resume", { icon: "play", "data-key": key("resume"), onclick: () => act(ctx, () => resumeHabit(habit.id), "Habit resumed") }),
    habit.status !== "archived" && button("Archive", { icon: "archive", "data-key": key("archive"), onclick: () => act(ctx, () => archiveHabit(habit.id), "Habit archived") }),
    habit.status === "archived" && button("Restore", { icon: "restore", "data-key": key("restore"), onclick: () => act(ctx, () => resumeHabit(habit.id), "Habit restored") }),
    button("Delete", { kind: "danger-quiet", icon: "trash", "data-key": key("delete"), onclick: () => {
      const count = ctx.records.filter((r) => r.habitId === habit.id).length;
      confirmDialog({
        title: `Delete ${habit.name}?`,
        message: `This permanently deletes the habit and its ${count} daily record${count === 1 ? "" : "s"}. To keep the history, archive it instead.`,
        confirmLabel: "Delete habit and history",
        onConfirm: async () => {
          await deleteHabit(habit.id);
          if (location.hash.includes(habit.id)) location.hash = "#/habits";
          await ctx.refresh();
          toast("Habit deleted");
        },
      });
    } }));
}

export function habitsView(ctx) {
  const add = textButton("New habit", { kind: "primary", icon: "plus", "data-key": "add-habit", onclick: () => habitForm(ctx) });
  const header = pageHeader("Habits", null, add);
  if (ctx.habits.length === 0) return [header, emptyState("No habits yet", "Use “New habit” to create your first one. You can change it at any time."), templates(ctx)];

  const count = (status) => ctx.habits.filter((x) => x.status === status).length;
  const list = ctx.habits.filter((x) => x.status === tab);
  const categories = [...new Set(ctx.habits.map((x) => x.category).filter(Boolean))].sort();
  if (!categories.includes(category)) category = "";
  const search = h("input", { type: "search", value: query, placeholder: "Search habits", "aria-label": "Search habits", oninput: (e) => { query = e.target.value; filterRows(); } });
  const picker = h("select", { "aria-label": "Filter by category", onchange: (e) => { category = e.target.value; filterRows(); } },
    h("option", { value: "" }, "All categories"), categories.map((c) => h("option", { value: c }, c)));
  const select = (label, options, value, onchange) => {
    const el = h("select", { "aria-label": label, "data-key": label, onchange: (e) => onchange(e.target.value) }, options.map(([v, text]) => h("option", { value: v }, text)));
    el.value = value;
    return el;
  };
  const statePicker = select("Filter by status today", STATES, state, (v) => { state = v; filterRows(); });
  const grouper = select("Group habits", [["none", "No grouping"], ["category", "Group by category"], ["time", "Group by time of day"]], group, (v) => { group = v; ctx.render(); });
  queueMicrotask(() => { picker.value = category; filterRows(); });
  const reorder = list.length > 1 && group === "none" && h("button", { type: "button", class: "text-link", "data-key": "reorder", "aria-pressed": String(editing), onclick: () => { editing = !editing; ctx.render(); } }, editing ? "Done" : "Reorder");
  return [
    header,
    segmented("Habit status", [["active", `Active (${count("active")})`], ["paused", `Paused (${count("paused")})`], ["archived", `Archived (${count("archived")})`]], tab, (v) => { tab = v; ctx.render(); }),
    h("div", { class: "tools" }, search, reorder),
    h("details", { class: "filters", open: Boolean(category || state || group !== "none"), }, h("summary", null, "Filter and group"),
      h("div", { class: "tools" }, picker, statePicker, grouper)),
    h("p", { class: "muted pad", "data-no-match": "", hidden: true }, "No habits match your search."),
    list.length === 0
      ? h("p", { class: "muted pad" }, `No ${tab} habits.`)
      : h("div", null, groupedLists(ctx, list)),
    templates(ctx),
  ];
}

export function detailView(ctx, id) {
  const habit = ctx.habits.find((x) => x.id === id);
  const back = h("a", { class: "back", href: "#/habits" }, icon("back", 18), "My Habits");
  if (!habit) return [back, emptyState("Habit not found", "It may have been deleted.")];

  const { index, today, settings } = ctx;
  const s = latestSchedule(habit);
  const opp = (from, to) => habitOpportunities(habit, index, from, to, today, settings.weekStart);
  const pct = (o) => (rate(o) === null ? "–" : `${rate(o)}%`);
  const all = opp(habit.startDate, today);
  const thisWeek = startOfWeek(today, settings.weekStart);
  const week = opp(thisWeek, addDays(thisWeek, 6));
  const month = opp(startOfMonth(today), endOfMonth(today));
  const streak = habitStreaks(habit, index, today, settings.weekStart);
  const records = ctx.records.filter((r) => r.habitId === habit.id).sort((a, b) => b.date.localeCompare(a.date));
  const unit = (n) => `${n} ${n === 1 ? streak.unit.slice(0, -1) : streak.unit}`;

  const weeks = Array.from({ length: 12 }, (_, i) => {
    const from = addDays(thisWeek, -7 * (11 - i));
    return { label: formatDate(from, { day: "numeric", month: "short" }), ...opp(from, addDays(from, 6)) };
  });
  const months = Array.from({ length: 6 }, (_, i) => {
    const from = addMonths(today, i - 5);
    return { label: formatDate(from, { month: "short", year: "2-digit" }), ...opp(from, endOfMonth(from)) };
  });
  const statusText = (r) => ({ completed: "Completed", partial: "Partly done", skipped: "Skipped", none: "Note" })[r.status];

  return [
    back,
    pageHeader(habit.name, [habit.category, frequencyText(s), s.type === "measurable" && `${s.target} ${s.unit}`, formatTime(habit.time, settings.timeFormat), habit.status !== "active" && habit.status].filter(Boolean).join(" · ")),
    habit.description && h("p", null, habit.description),
    actions(ctx, habit),
    habit.reminder.enabled && h("p", { class: "muted small" }, `Reminder at ${formatTime(habit.reminder.time, settings.timeFormat)}, while the app is open.`),
    h("dl", { class: "stats" },
      stat("Total completions", records.filter((r) => r.status === "completed").length),
      stat("Completion rate", pct(all), `${all.done} of ${all.total} since ${formatDate(habit.startDate, { day: "numeric", month: "short", year: "numeric" })}`),
      stat("Current streak", unit(streak.current)),
      stat("Best streak", unit(streak.best)),
      stat("This week", pct(week), `${week.done} of ${week.total}`),
      stat("This month", pct(month), `${month.done} of ${month.total}`)),
    barChart("Weekly performance", "Completion rate for each of the last 12 weeks.", weeks),
    barChart("Monthly performance", "Completion rate for each of the last 6 months.", months),
    heatmap(ctx, [habit], "Consistency"),
    h("section", { class: "panel" }, h("h2", null, "History"),
      records.length === 0
        ? h("p", { class: "muted" }, "Nothing recorded yet. You can fill in past days from the Calendar.")
        : h("ul", { class: "history" }, records.slice(0, 60).map((r) => {
            const rules = scheduleOn(habit, r.date);
            return h("li", null,
              h("a", { href: `#/calendar/${r.date}` }, formatDate(r.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })),
              h("span", null, [statusText(index.get(recordKey(habit.id, r.date))), r.value !== null && rules.type === "measurable" && `${r.value} ${rules.unit}`].filter(Boolean).join(" · ")),
              r.note && h("span", { class: "habit-note" }, r.note));
          })),
      records.length > 60 && h("p", { class: "muted small" }, "Showing the latest 60. Export CSV in Settings for the full history.")),
  ];
}
