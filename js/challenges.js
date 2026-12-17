// Time-limited challenges. Stored under one key in the existing settings store (no schema change).
// Activity is read from the linked habit's records, so nothing is ever counted twice.
import { isActiveOn, recordKey, scheduleOn } from "./analytics.js";
import { getAll, transaction, wait } from "./database.js";
import { addDays, eachDay, isDateKey, minKey, newId, weekday } from "./utils.js";

export const endDateOf = (start, duration) => addDays(start, duration - 1);

export const validChallenge = (c) => Boolean(c) && typeof c.id === "string" && typeof c.title === "string" && !!c.title.trim() &&
  isDateKey(c.startDate) && Number.isInteger(c.durationDays) && c.durationDays >= 1 && c.durationDays <= 3650 &&
  ["daily", "overall"].includes(c.goalType) && Number.isFinite(c.target) && c.target > 0 &&
  typeof c.habitId === "string" && typeof c.updatedAt === "string";

export const listChallenges = async () => (await getAll("settings")).find((x) => x.id === "challenges")?.items ?? [];

const update = (mutate) => transaction(["settings"], "readwrite", async (s) => {
  const items = (await wait(s.settings.get("challenges")))?.items ?? [];
  await wait(s.settings.put({ id: "challenges", items: mutate(items) }));
});

export async function saveChallenge(input) {
  const challenge = { ...input, title: input.title.trim(), id: newId(), updatedAt: new Date().toISOString() };
  if (!validChallenge(challenge)) throw new Error("Enter a name, a start date, a whole number of days (1 to 3650) and a target above zero.");
  await update((items) => [...items, challenge]);
}

export const removeChallenge = (id) => update((items) => items.filter((c) => c.id !== id));

/** Challenges made before version 1.1 had no end on their habit, so they stayed on Today for ever. */
export const endOldChallengeHabits = () => transaction(["habits", "settings"], "readwrite", async (s) => {
  for (const c of (await wait(s.settings.get("challenges")))?.items ?? []) {
    const habit = await wait(s.habits.get(c.habitId));
    if (habit && habit.category === "Challenge" && !habit.endDate)
      s.habits.put({ ...habit, endDate: endDateOf(c.startDate, c.durationDays) });
  }
});

/** All figures come from records. An unfinished today and future days are never failures. */
export function challengeResult(c, habit, index, today) {
  const end = endDateOf(c.startDate, c.durationDays);
  const dates = today < c.startDate ? [] : eachDay(c.startDate, minKey(end, today));
  let total = 0, met = 0, eligible = 0;
  for (const date of dates) {
    const record = index.get(recordKey(c.habitId, date));
    const schedule = habit && scheduleOn(habit, date);
    const measurable = schedule?.type === "measurable";
    const amount = measurable ? record?.value ?? 0 : record?.status === "completed" ? 1 : 0;
    total += amount;
    const hit = measurable ? amount >= c.target : amount >= 1;
    const due = habit && isActiveOn(habit, date) && (schedule.frequency !== "weekdays" || schedule.weekdays.includes(weekday(date)));
    if (hit || (due && date < today)) eligible++;
    if (hit) met++;
  }
  const daily = c.goalType === "daily";
  const over = today > end;
  // A daily goal is achieved when every eligible day of the whole challenge was met.
  const achieved = daily ? over && eligible > 0 && met === eligible : total >= c.target;
  const status = today < c.startDate ? "Upcoming" : achieved ? "Completed" : over ? "Ended" : "Active";
  const percent = daily ? (eligible ? Math.round((met / eligible) * 100) : 0) : Math.min(100, Math.round((total / c.target) * 100));
  return { end, elapsed: dates.length, remaining: c.durationDays - dates.length, total, met, eligible, percent, achieved, status };
}
