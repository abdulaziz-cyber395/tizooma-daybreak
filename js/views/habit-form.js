// Create and edit form, shown in a dialog.
import { latestSchedule } from "../analytics.js";
import { createHabit, updateHabit, validateHabit } from "../habits.js";
import { HABIT_ICONS } from "../icon-data.js";
import { orderedWeekdays, WEEKDAY_NAMES } from "../utils.js";
import { attempt, button, h, icon, openDialog, toast } from "../ui.js";
import { askForNotifications } from "../reminders.js";

const ICON_NAMES = { book: "Book", dumbbell: "Exercise", droplet: "Water", steps: "Walking", study: "Study", moon: "Night", sun: "Morning", heart: "Health", pencil: "Writing", music: "Music", food: "Food", bed: "Sleep", brain: "Mind", code: "Code", chat: "Conversation", leaf: "Nature", target: "Goal", bike: "Cycling", home: "Home", wallet: "Money", work: "Work", people: "People", tidy: "Tidying" };

export function habitForm(ctx, habit, preset = {}) {
  const s = habit ? latestSchedule(habit) : preset;
  const v = {
    icon: habit?.icon ?? preset.icon ?? "target",
    type: s?.type ?? "simple",
    frequency: s?.frequency ?? "daily",
    weekdays: new Set(s?.weekdays?.length ? s.weekdays : [1, 2, 3, 4, 5]),
    remind: habit?.reminder.enabled ?? false,
    days: new Set(habit?.reminder.days ?? [0, 1, 2, 3, 4, 5, 6]),
  };
  const categories = [...new Set(ctx.habits.map((x) => x.category).filter(Boolean))];

  openDialog(habit ? "Edit habit" : "New habit", (close) => {
    const field = (label, control) => h("label", { class: "field" }, label, control);
    const input = (props) => h("input", { type: "text", ...props });
    const name = input({ maxlength: 80, value: habit?.name ?? preset.name ?? "", placeholder: "What do you want to do?", required: true, autofocus: true });
    const description = h("textarea", { rows: 2, maxlength: 500 });
    description.value = habit?.description ?? "";
    const category = input({ maxlength: 80, value: habit?.category ?? preset.category ?? "", list: "categories" });
    const target = input({ type: "number", min: 0, step: "any", inputmode: "decimal", value: s?.target ?? "" });
    const unit = input({ maxlength: 40, value: s?.unit ?? "", placeholder: "minutes, glasses, steps" });
    const times = input({ type: "number", min: 1, max: 7, step: 1, value: s?.weeklyTarget || 3 });
    const time = input({ type: "time", value: habit?.time ?? "" });
    const startDate = input({ type: "date", value: habit?.startDate ?? ctx.today, required: true });
    const reminderTime = input({ type: "time", value: habit?.reminder.time || "08:00" });
    const errors = h("div", { class: "errors", role: "alert" });

    const radios = (legend, key, options) =>
      h("fieldset", { class: "field" }, h("legend", null, legend),
        h("div", { class: "chips" }, options.map(([value, text]) =>
          h("label", { class: "chip" }, h("input", { type: "radio", name: key, value, checked: v[key] === value, onchange: () => { v[key] = value; sync(); } }), h("span", null, text)))));
    const dayPicker = (legend, set) =>
      h("fieldset", { class: "field" }, h("legend", null, legend),
        h("div", { class: "chips" }, orderedWeekdays(ctx.settings.weekStart).map((d) =>
          h("label", { class: "chip" }, h("input", { type: "checkbox", checked: set.has(d), onchange: (e) => (e.target.checked ? set.add(d) : set.delete(d)) }), h("span", null, WEEKDAY_NAMES[d])))));

    const measure = h("div", { class: "grid-2" }, field("Target", target), field("Unit", unit));
    const weekdays = dayPicker("Days", v.weekdays);
    const weekly = field("Times per week", times);
    const reminderFields = h("div", null, field("Reminder time", reminderTime), dayPicker("Reminder days", v.days),
      h("p", { class: "muted small" }, "Reminders appear only while TIZOOMA is open in a tab or installed window. A browser without a server cannot reliably notify you after it is closed."));
    function sync() {
      measure.hidden = v.type !== "measurable";
      weekdays.hidden = v.frequency !== "weekdays";
      weekly.hidden = v.frequency !== "weekly";
      reminderFields.hidden = !v.remind;
    }

    const form = h("form", { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const data = {
        name: name.value, description: description.value, category: category.value, icon: v.icon, time: time.value,
        startDate: startDate.value, type: v.type, frequency: v.frequency, weekdays: [...v.weekdays],
        weeklyTarget: Number(times.value), target: target.value === "" ? null : Number(target.value), unit: unit.value,
        reminder: { enabled: v.remind, time: reminderTime.value, days: [...v.days] },
      };
      const problems = validateHabit(data);
      errors.replaceChildren(...problems.map((p) => h("p", null, p)));
      if (problems.length) return errors.scrollIntoView({ block: "nearest" });
      const submit = form.querySelector("[type=submit]");
      submit.disabled = true;
      const ok = await attempt(() => (habit ? updateHabit(habit.id, data) : createHabit(data)));
      submit.disabled = false;
      if (!ok) return;
      close();
      await ctx.refresh();
      toast(habit ? "Changes saved" : "Habit created");
    } },
      field("Name", name),
      field("Description (optional)", description),
      h("fieldset", { class: "field" }, h("legend", null, "Icon"),
        h("div", { class: "icon-grid" }, HABIT_ICONS.map((key) =>
          h("label", { class: "chip icon-chip", title: ICON_NAMES[key] },
            h("input", { type: "radio", name: "icon", value: key, checked: v.icon === key, "aria-label": ICON_NAMES[key], onchange: () => { v.icon = key; } }),
            h("span", null, icon(key)))))),
      field("Category (optional)", category),
      h("datalist", { id: "categories" }, categories.map((c) => h("option", { value: c }))),
      radios("Type", "type", [["simple", "Yes or no"], ["measurable", "Measurable"]]),
      measure,
      radios("Repeat", "frequency", [["daily", "Every day"], ["weekdays", "Chosen days"], ["weekly", "Times a week"]]),
      weekdays,
      weekly,
      h("div", { class: "grid-2" }, field("Preferred time (optional)", time), field("Start date", startDate)),
      h("label", { class: "switch" }, h("input", { type: "checkbox", checked: v.remind, onchange: async (e) => {
        v.remind = e.target.checked;
        sync();
        if (v.remind) await askForNotifications();
      } }), h("span", null, "Remind me")),
      reminderFields,
      habit && h("p", { class: "muted small" }, "Schedule and target changes apply from today. Earlier days keep their original rules."),
      errors,
      h("div", { class: "actions end" }, button("Cancel", { onclick: close }), button(habit ? "Save changes" : "Create habit", { kind: "primary", type: "submit" })));
    sync();
    return form;
  });
}
