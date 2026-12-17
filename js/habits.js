// Habit operations.
import { getAll, transaction, wait } from "./database.js";
import { isDateKey, newId, toKey } from "./utils.js";

export const listHabits = async () => (await getAll("habits")).sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.createdAt.localeCompare(b.createdAt));

/** Saves a manual order. An extra field on each habit, so no schema change. */
export const reorderHabits = (ids) => transaction(["habits"], "readwrite", async (s) => {
  const now = new Date().toISOString();
  for (const [order, id] of ids.entries()) {
    const habit = await wait(s.habits.get(id));
    if (habit) s.habits.put({ ...habit, order, updatedAt: now });
  }
});
export const getHabit = (id) => transaction(["habits"], "readonly", (s) => wait(s.habits.get(id)));

export function validateHabit(input) {
  const errors = [];
  if (!input.name.trim()) errors.push("Give the habit a name.");
  if (input.name.trim().length > 80) errors.push("Keep the name under 80 characters.");
  if (!isDateKey(input.startDate)) errors.push("Choose a valid start date.");
  if (input.frequency === "weekdays" && input.weekdays.length === 0) errors.push("Choose at least one weekday.");
  if (input.frequency === "weekly" && !(Number.isInteger(input.weeklyTarget) && input.weeklyTarget >= 1 && input.weeklyTarget <= 7))
    errors.push("Times per week must be between 1 and 7.");
  if (input.type === "measurable") {
    if (!(Number.isFinite(input.target) && input.target > 0)) errors.push("Enter a target greater than zero.");
    if (!input.unit.trim()) errors.push("Enter a unit, such as minutes or glasses.");
  }
  if (input.reminder.enabled && !/^\d{2}:\d{2}$/.test(input.reminder.time)) errors.push("Choose a reminder time.");
  if (input.reminder.enabled && input.reminder.days.length === 0) errors.push("Choose at least one reminder day.");
  return errors;
}

function scheduleFrom(input, from) {
  const measurable = input.type === "measurable";
  return {
    from,
    frequency: input.frequency,
    weekdays: input.frequency === "weekdays" ? [...input.weekdays].sort() : [],
    weeklyTarget: input.frequency === "weekly" ? input.weeklyTarget : 0,
    type: input.type,
    target: measurable ? input.target : null,
    unit: measurable ? input.unit.trim() : "",
  };
}

const sameRules = (a, b) => JSON.stringify({ ...a, from: "" }) === JSON.stringify({ ...b, from: "" });

const details = (input) => ({
  name: input.name.trim(),
  description: input.description.trim(),
  icon: input.icon,
  category: input.category.trim(),
  time: input.time,
  startDate: input.startDate,
  reminder: input.reminder,
  ...(input.endDate && { endDate: input.endDate }),
});

function assertValid(input) {
  const errors = validateHabit(input);
  if (errors.length) throw new Error(errors.join(" "));
}

export async function createHabit(input) {
  assertValid(input);
  const now = new Date().toISOString();
  const habit = {
    id: newId(),
    ...details(input),
    status: "active",
    schedules: [scheduleFrom(input, input.startDate)],
    inactive: [],
    createdAt: now,
    updatedAt: now,
    archivedDate: null,
  };
  await transaction(["habits"], "readwrite", (s) => wait(s.habits.add(habit)));
  return habit.id;
}

async function change(id, mutate) {
  await transaction(["habits"], "readwrite", async (s) => {
    const habit = await wait(s.habits.get(id));
    if (!habit) throw new Error("That habit no longer exists.");
    await wait(s.habits.put({ ...mutate(habit), updatedAt: new Date().toISOString() }));
  });
}

/** Rule changes take effect from today; earlier days keep the rules they were tracked under. */
export async function updateHabit(id, input, today = toKey(new Date())) {
  assertValid(input);
  await change(id, (habit) => {
    const effective = input.startDate > today ? input.startDate : today;
    let schedules = habit.schedules.map((v, i) => (i === 0 ? { ...v, from: input.startDate } : v));
    const next = scheduleFrom(input, effective);
    const last = schedules[schedules.length - 1];
    if (!sameRules(last, next)) {
      if (input.startDate >= today) schedules = [scheduleFrom(input, input.startDate)];
      else if (last.from >= effective) schedules[schedules.length - 1] = { ...next, from: last.from };
      else schedules.push(next);
    }
    return { ...habit, ...details(input), schedules };
  });
}

// Ends the open pause/archive period, dropping it if it covered no days.
const closeOpen = (habit, today) =>
  habit.inactive.map((p) => (p.to === null ? { ...p, to: today } : p)).filter((p) => p.to === null || p.to > p.from);

export const pauseHabit = (id, today = toKey(new Date())) =>
  change(id, (h) =>
    h.status !== "active" ? h : { ...h, status: "paused", inactive: [...h.inactive, { from: today, to: null, reason: "paused" }] },
  );

/** Resumes a paused habit or restores an archived one. */
export const resumeHabit = (id, today = toKey(new Date())) =>
  change(id, (h) => ({ ...h, status: "active", archivedDate: null, inactive: closeOpen(h, today) }));

export const archiveHabit = (id, today = toKey(new Date())) =>
  change(id, (h) =>
    h.status === "archived"
      ? h
      : { ...h, status: "archived", archivedDate: today, inactive: [...closeOpen(h, today), { from: today, to: null, reason: "archived" }] },
  );

/** Permanently removes a habit and its history. The interface must confirm first. */
export async function deleteHabit(id) {
  await transaction(["habits", "records", "settings"], "readwrite", async (s) => {
    const stored = await wait(s.settings.get("challenges"));
    if (stored) s.settings.put({ id: "challenges", items: stored.items.filter((c) => c.habitId !== id) });
    for (const key of await wait(s.records.index("habitId").getAllKeys(id))) s.records.delete(key);
    await wait(s.habits.delete(id));
  });
}
