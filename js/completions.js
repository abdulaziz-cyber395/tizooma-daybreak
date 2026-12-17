// Daily progress records.
import { scheduleOn } from "./analytics.js";
import { getAll, transaction, wait } from "./database.js";
import { toKey } from "./utils.js";

export const listRecords = () => getAll("records");

/**
 * The single write path for daily progress. The id is built from habit and date,
 * so a day can never have two records. A record with nothing in it is removed.
 */
async function write(habit, date, mutate) {
  if (date > toKey(new Date())) throw new Error("Progress cannot be recorded for a future date.");
  if (date < habit.startDate) throw new Error("That date is before this habit started.");
  const id = `${habit.id}|${date}`;
  await transaction(["records"], "readwrite", async (s) => {
    const existing = await wait(s.records.get(id));
    const next = { status: existing?.status ?? "none", value: existing?.value ?? null, note: existing?.note ?? "" };
    mutate(next);
    if (next.status === "none" && !next.note) return wait(s.records.delete(id));
    const now = new Date().toISOString();
    return wait(s.records.put({ id, habitId: habit.id, date, ...next, createdAt: existing?.createdAt ?? now, updatedAt: now }));
  });
}

export const completeHabit = async (habit, date) =>
  write(habit, date, (r) => {
    r.status = "completed";
    r.value = scheduleOn(habit, date).target;
  });

/** Records an amount for a measurable habit; reaching the target completes it. */
export async function recordValue(habit, date, value) {
  const { target } = scheduleOn(habit, date);
  if (!Number.isFinite(value) || value < 0 || value > 1e9) throw new Error("Enter a number of zero or more.");
  return write(habit, date, (r) => {
    r.value = value === 0 ? null : value;
    r.status = value === 0 ? "none" : target !== null && value >= target ? "completed" : "partial";
  });
}

export const skipHabit = async (habit, date) =>
  write(habit, date, (r) => {
    r.status = "skipped";
    r.value = null;
  });

/** Undo completion, partial progress or a skip. Any note is kept. */
export const clearProgress = async (habit, date) =>
  write(habit, date, (r) => {
    r.status = "none";
    r.value = null;
  });

export const saveNote = async (habit, date, note) =>
  write(habit, date, (r) => {
    r.note = note.trim().slice(0, 500);
  });
