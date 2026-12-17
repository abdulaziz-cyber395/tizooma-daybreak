import { latestSchedule, recordKey } from "../analytics.js";
import { challengeResult, endDateOf, removeChallenge, saveChallenge } from "../challenges.js";
import { clearProgress, completeHabit, recordValue } from "../completions.js";
import { ideaPicker } from "../ideas.js";
import { archiveHabit, createHabit } from "../habits.js";
import { attempt, button, confirmDialog, h, openDialog, pageHeader, toast } from "../ui.js";
import { addDays, formatDate, isDateKey } from "../utils.js";

const nice = (key) => formatDate(key, { day: "numeric", month: "short" });

function challengeForm(ctx, preset = {}) {
  openDialog("New challenge", (close) => {
    let length = preset.days ?? 7;
    let counting = Boolean(preset.unit);
    const title = h("input", { type: "text", maxlength: 80, value: preset.title ?? "", placeholder: "e.g. Walk every day" });
    const custom = h("input", { type: "number", min: 1, max: 3650, inputmode: "numeric", "aria-label": "Number of days", placeholder: "Other", oninput: () => { length = Number(custom.value); sync(); } });
    const amount = h("input", { type: "number", min: 0, step: "any", inputmode: "decimal", value: preset.amount ?? "", placeholder: "20" });
    const unit = h("input", { type: "text", maxlength: 40, value: preset.unit ?? "", placeholder: "minutes, glasses, steps" });
    const start = h("input", { type: "date", value: ctx.today, oninput: () => sync() });
    const preview = h("p", { class: "muted", role: "status" });
    // Errors sit inside the form: a toast would be hidden behind this dialog.
    const error = h("p", { class: "form-error", role: "alert" });
    const choice = (text, pick) => h("button", { type: "button", class: "pick", onclick: () => { pick(); sync(); } }, text);
    const lengths = [7, 14, 21, 30].map((n) => [n, choice(`${n} days`, () => { length = n; custom.value = ""; })]);
    const tick = choice("Just tick it off", () => { counting = false; });
    const count = choice("Count something", () => { counting = true; });
    const counter = h("div", { class: "pair" }, h("label", { class: "field" }, "Each day", amount), h("label", { class: "field" }, "of what?", unit));
    function sync() {
      for (const [n, el] of lengths) el.setAttribute("aria-pressed", String(n === length));
      tick.setAttribute("aria-pressed", String(!counting));
      count.setAttribute("aria-pressed", String(counting));
      counter.hidden = !counting;
      preview.textContent = isDateKey(start.value) && Number.isInteger(length) && length >= 1 && length <= 3650
        ? `Runs ${nice(start.value)} to ${nice(endDateOf(start.value, length))} (${length} days).` : "Choose how many days.";
    }
    let saving = false;
    const save = async () => {
      if (saving) return;
      const name = title.value.trim();
      const target = counting ? Number(amount.value) : 1;
      error.textContent = !name ? "Give your challenge a name."
        : !(Number.isInteger(length) && length >= 1 && length <= 3650) ? "Choose a whole number of days, from 1 to 3650."
        : !isDateKey(start.value) ? "Choose a start date."
        : counting && !(target > 0 && unit.value.trim()) ? "Enter how much each day, and of what." : "";
      if (error.textContent) return;
      saving = true;
      try {
        const habitId = await createHabit({ name, description: "", icon: preset.icon ?? "target", category: "Challenge", time: "", startDate: start.value, endDate: endDateOf(start.value, length),
          reminder: { enabled: false, time: "", days: [] }, frequency: "daily", weekdays: [], weeklyTarget: 0,
          type: counting ? "measurable" : "simple", target: counting ? target : null, unit: counting ? unit.value.trim() : "" });
        await saveChallenge({ title: name, startDate: start.value, durationDays: length, goalType: "daily", target, habitId });
        close();
        await ctx.refresh();
        toast("Challenge started");
      } catch (e) {
        saving = false;
        error.textContent = `Could not save: ${e.message}`;
      }
    };
    queueMicrotask(sync);
    return [h("label", { class: "field" }, "What will you do?", title),
      h("p", { class: "ask" }, "For how long?"), h("div", { class: "picks" }, lengths.map(([, el]) => el), custom),
      h("p", { class: "ask" }, "How will you mark each day?"), h("div", { class: "picks" }, tick, count), counter,
      h("details", null, h("summary", null, "Start on another day"), h("label", { class: "field" }, "Start date", start)),
      preview, error,
      h("div", { class: "actions end" }, button("Cancel", { onclick: close }), button("Start challenge", { kind: "primary", onclick: save }))];
  });
}

function card(ctx, c) {
  const habit = ctx.habits.find((x) => x.id === c.habitId);
  const r = challengeResult(c, habit, ctx.index, ctx.today);
  const schedule = habit && latestSchedule(habit);
  const record = ctx.index.get(recordKey(c.habitId, ctx.today));
  const done = record?.status === "completed";
  const live = habit?.status === "active" && ctx.today >= c.startDate && ctx.today <= r.end;
  const measurable = schedule?.type === "measurable";
  const value = record?.value ?? 0;
  const step = measurable ? (schedule.target <= 10 ? 1 : Math.round(schedule.target / 4)) : 0;
  const act = async (action) => { if (await attempt(action)) await ctx.refresh(); };
  // Up to 60 day boxes; longer challenges show the most recent ones.
  const first = Math.max(0, Math.min(r.elapsed, c.durationDays) - 60);
  const boxes = Array.from({ length: Math.min(60, c.durationDays) }, (_, i) => {
    const date = addDays(c.startDate, first + i);
    const status = ctx.index.get(recordKey(c.habitId, date))?.status;
    const state = status === "completed" ? "done" : status === "partial" ? "part" : date < ctx.today ? "miss" : date === ctx.today ? "now" : "";
    const label = `${nice(date)}${state === "done" ? ", done" : state === "part" ? ", partly done" : ""}`;
    if (!habit || date > ctx.today) return h("i", { class: state, title: label });
    return h("button", { type: "button", class: state, "aria-label": label, "aria-pressed": String(state === "done"), "data-key": `box-${c.id}-${date}`,
      onclick: () => act(() => (state === "done" ? clearProgress(habit, date) : completeHabit(habit, date))) }, String(Number(date.slice(8))));
  });
  return h("li", { class: "challenge" },
    h("h2", null, c.title),
    h("p", { class: "muted" }, ctx.today < c.startDate ? `Starts ${nice(c.startDate)}` : ctx.today > r.end ? `Finished ${nice(r.end)}` : `Day ${r.elapsed} of ${c.durationDays}`,
      c.goalType === "overall" ? ` · ${r.total} of ${c.target} in total` : ` · ${r.met} ${r.met === 1 ? "day" : "days"} done`),
    h("div", { class: "boxes", role: "group", "aria-label": `${r.met} days done out of ${c.durationDays}. Tap a day to tick or untick it.` }, boxes),
    h("p", { class: "muted small" }, "Forgot a day? Tap it to tick it off."),
    !habit && h("p", null, "Its activity was deleted. Delete this challenge and start a new one."),
    live && measurable && h("p", null, `Today: ${value} of ${schedule.target} ${schedule.unit}`),
    live && (done
      ? h("div", { class: "done-today" }, h("b", null, "✓ Done for today"), button("Undo", { "data-key": `u-${c.id}`, onclick: () => act(() => clearProgress(habit, ctx.today)) }))
      : h("div", { class: "challenge-actions" },
        measurable && button(`+${step} ${schedule.unit}`, { "data-key": `s-${c.id}`, onclick: () => act(() => recordValue(habit, ctx.today, value + step)) }),
        button("Mark today done", { kind: "primary", "data-key": `d-${c.id}`, onclick: () => act(() => completeHabit(habit, ctx.today)) }))),
    h("button", { type: "button", class: "text-link", onclick: () => confirmDialog({ title: "Delete this challenge?", message: "It leaves your Today list. Your daily records are kept in My Habits under Archived.", confirmLabel: "Delete",
      onConfirm: async () => { if (habit) await archiveHabit(habit.id); await removeChallenge(c.id); await ctx.refresh(); } }) }, "Delete challenge"));
}

export function challengesView(ctx) {
  const create = () => button("New challenge", { kind: "primary", icon: "plus", onclick: () => challengeForm(ctx) });
  return [
    pageHeader("Challenges", "Pick something. Do it daily. Tick it off.", ctx.challenges.length > 0 && create()),
    ctx.challenges.length === 0
      ? h("section", { class: "challenge" }, h("h2", null, "Start your first challenge"), h("p", { class: "muted" }, "Choose an idea or make your own."),
        ideaPicker("Ideas for a 7-day challenge", (idea) => challengeForm(ctx, { title: idea.name, days: 7, amount: idea.target, unit: idea.unit, icon: idea.icon })), create())
      : h("ul", { class: "challenge-list" }, [...ctx.challenges].sort((a, b) => b.startDate.localeCompare(a.startDate)).map((c) => card(ctx, c))),
  ];
}
