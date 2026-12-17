// One habit on one day: the row used by Today and the Calendar, and its "log" dialog.
import { scheduleOn } from "../analytics.js";
import { clearProgress, completeHabit, recordValue, saveNote, skipHabit } from "../completions.js";
import { formatDate, formatTime } from "../utils.js";
import { attempt, button, h, icon, iconButton, openDialog, toast } from "../ui.js";

const STATUS_TEXT = { completed: "Completed", partial: "Partly done", skipped: "Skipped", missed: "Missed", upcoming: "Upcoming" };

export function habitRow(ctx, { habit, record, outcome }, date, extra) {
  const schedule = scheduleOn(habit, date);
  const measurable = schedule.type === "measurable";
  const done = outcome === "completed";
  const locked = date > ctx.today || date < habit.startDate;
  const value = record?.value ?? 0;
  const meta = [
    habit.category,
    formatTime(habit.time, ctx.settings.timeFormat),
    measurable ? `${value} of ${schedule.target} ${schedule.unit}` : null,
    extra,
    STATUS_TEXT[outcome],
  ].filter(Boolean).join(" · ");

  const toggle = async () => {
    const ok = await attempt(() => (done ? clearProgress(habit, date) : completeHabit(habit, date)));
    if (!ok) return;
    await ctx.refresh();
    toast(done ? `${habit.name}: completion undone` : `${habit.name} completed`);
  };

  return h("li", { class: `habit-row is-${outcome}` },
    h("a", { class: "habit-main", href: `#/habits/${habit.id}` },
      h("span", { class: "habit-icon" }, icon(habit.icon, 20)),
      h("span", { class: "habit-text" },
        h("span", { class: "habit-name" }, habit.name),
        meta && h("span", { class: "habit-meta" }, meta),
        record?.note && h("span", { class: "habit-note" }, record.note),
        measurable && h("span", { class: "meter", "aria-hidden": "true" }, h("span", { style: `width:${Math.min(100, (value / schedule.target) * 100)}%` })))),
    !locked && iconButton(measurable ? "plus" : "more", measurable ? `Log progress for ${habit.name}` : `Options for ${habit.name}`, {
      "data-key": `log-${habit.id}`, onclick: () => logDialog(ctx, habit, record, date),
    }),
    h("button", {
      type: "button", class: "check", disabled: locked, "data-key": `check-${habit.id}`,
      "aria-pressed": String(done), "aria-label": done ? `Undo completion of ${habit.name}` : `Mark ${habit.name} complete`, onclick: toggle,
    }, icon(outcome === "skipped" ? "skip" : "check", 22)));
}

function logDialog(ctx, habit, record, date) {
  const schedule = scheduleOn(habit, date);
  const measurable = schedule.type === "measurable";
  openDialog(habit.name, (close) => {
    const note = h("textarea", { rows: 3, maxlength: 500, placeholder: "Optional note" });
    note.value = record?.note ?? "";
    const amount = measurable && h("input", { type: "number", min: 0, step: "any", inputmode: "decimal", value: record?.value ?? "" });
    const noteChanged = () => note.value.trim() !== (record?.note ?? "");
    const run = async (action, message) => {
      const ok = await attempt(async () => {
        if (noteChanged()) await saveNote(habit, date, note.value);
        await action?.();
      });
      await ctx.refresh();
      if (ok) { close(); toast(message); }
    };
    const step = (delta) => { amount.value = String(Math.max(0, Math.round(((Number(amount.value) || 0) + delta) * 100) / 100)); };
    const stepSize = measurable ? (schedule.target >= 1000 ? 500 : schedule.target >= 60 ? 10 : schedule.target <= 5 ? 0.5 : 1) : 0;

    return h("form", { novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      const typed = measurable && amount.value !== "" ? Number(amount.value) : null;
      const changed = measurable && (typed ?? 0) !== (record?.value ?? 0);
      run(changed ? () => recordValue(habit, date, typed ?? 0) : null, "Saved");
    } },
      h("p", { class: "muted" }, formatDate(date, { weekday: "long", day: "numeric", month: "long" })),
      measurable && h("div", { class: "field" },
        h("label", { for: "amount" }, `Amount (target ${schedule.target} ${schedule.unit})`),
        h("div", { class: "stepper" },
          iconButton("minus", `Subtract ${stepSize}`, { onclick: () => step(-stepSize) }),
          Object.assign(amount, { id: "amount" }),
          iconButton("plus", `Add ${stepSize}`, { onclick: () => step(stepSize) }))),
      h("label", { class: "field" }, "Note", note),
      h("div", { class: "actions" },
        button("Skip this day", { icon: "skip", onclick: () => run(() => skipHabit(habit, date), "Marked as skipped") }),
        record && record.status !== "none" && button("Clear progress", { icon: "undo", onclick: () => run(() => clearProgress(habit, date), "Progress cleared") }),
        h("a", { class: "btn btn-secondary", href: `#/habits/${habit.id}`, onclick: close }, "Details")),
      h("div", { class: "actions end" }, button("Save", { kind: "primary", type: "submit" })));
  });
}
