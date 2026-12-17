// JSON backup and restore, and CSV export.
import { habitOpportunities, habitStreaks, indexRecords, rate } from "./analytics.js";
import { validChallenge } from "./challenges.js";
import { DEFAULT_SETTINGS, transaction, wait } from "./database.js";
import { APP_VERSION, isDateKey } from "./utils.js";

export async function createBackup() {
  return transaction(["habits", "records", "settings"], "readonly", async (s) => {
    const [habits, records, stored] = await Promise.all([wait(s.habits.getAll()), wait(s.records.getAll()), wait(s.settings.get("app"))]);
    const challenges = (await wait(s.settings.get("challenges")))?.items ?? [];
    const { theme, weekStart, timeFormat, remindersEnabled } = { ...DEFAULT_SETTINGS, ...stored };
    return {
      app: "tizooma", formatVersion: 1, appVersion: APP_VERSION, exportedAt: new Date().toISOString(),
      habits, records, challenges, settings: { theme, weekStart, timeFormat, remindersEnabled },
    };
  });
}

const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v, max = 2000) => typeof v === "string" && v.length <= max;
const num = (v) => v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0);
const oneOf = (v, list) => list.includes(v);
const days = (v) => Array.isArray(v) && v.every((d) => Number.isInteger(d) && d >= 0 && d <= 6);
const time = (v) => v === "" || (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
function validHabit(h) {
    return (isObj(h) &&
        str(h.id, 100) && !!h.id && !String(h.id).includes("|") &&
        str(h.name, 80) && !!h.name.trim() &&
        str(h.description) && str(h.icon, 40) && str(h.category, 80) && time(h.time) &&
        isDateKey(h.startDate) &&
        (h.endDate === undefined || isDateKey(h.endDate)) &&
        oneOf(h.status, ["active", "paused", "archived"]) &&
        str(h.createdAt, 40) && str(h.updatedAt, 40) &&
        (h.archivedDate === null || isDateKey(h.archivedDate)) &&
        Array.isArray(h.schedules) && h.schedules.length > 0 &&
        h.schedules.every((s) => isObj(s) && isDateKey(s.from) && oneOf(s.frequency, ["daily", "weekdays", "weekly"]) &&
            days(s.weekdays) && oneOf(s.weeklyTarget, [0, 1, 2, 3, 4, 5, 6, 7]) &&
            oneOf(s.type, ["simple", "measurable"]) && num(s.target) && str(s.unit, 40)) &&
        Array.isArray(h.inactive) &&
        h.inactive.every((p) => isObj(p) && isDateKey(p.from) && (p.to === null || isDateKey(p.to)) && oneOf(p.reason, ["paused", "archived"])) &&
        isObj(h.reminder) && typeof h.reminder.enabled === "boolean" && time(h.reminder.time) && days(h.reminder.days));
}
function validRecord(r) {
    return (isObj(r) && str(r.habitId, 100) && isDateKey(r.date) && r.id === `${r.habitId}|${r.date}` &&
        oneOf(r.status, ["completed", "partial", "skipped", "none"]) && num(r.value) && str(r.note, 500) &&
        str(r.createdAt, 40) && str(r.updatedAt, 40));
}
/** Checks every field before anything touches the database. Throws a readable message. */
export function parseBackup(text) {
    let data;
    try {
        data = JSON.parse(text);
    }
    catch {
        throw new Error("This file is not valid JSON.");
    }
    if (!isObj(data) || data.app !== "tizooma")
        throw new Error("This is not a TIZOOMA backup file.");
    if (data.formatVersion !== 1)
        throw new Error("This backup was made by a different version of TIZOOMA.");
    if (!Array.isArray(data.habits) || !Array.isArray(data.records))
        throw new Error("The backup is missing data.");
    const badHabit = data.habits.findIndex((h) => !validHabit(h));
    if (badHabit >= 0)
        throw new Error(`Habit ${badHabit + 1} in the backup is damaged.`);
    const badRecord = data.records.findIndex((r) => !validRecord(r));
    if (badRecord >= 0)
        throw new Error(`Record ${badRecord + 1} in the backup is damaged.`);
    const habits = data.habits;
    const records = data.records;
    const ids = new Set(habits.map((h) => h.id));
    if (ids.size !== habits.length)
        throw new Error("The backup contains the same habit twice.");
    if (new Set(records.map((r) => r.id)).size !== records.length)
        throw new Error("The backup contains two records for one habit on the same day.");
    if (records.some((r) => !ids.has(r.habitId)))
        throw new Error("The backup has records for a habit it does not include.");
    const challenges = data.challenges ?? [];
    if (!Array.isArray(challenges) || !challenges.every(validChallenge))
        throw new Error("A challenge in the backup is damaged.");
    const s = isObj(data.settings) ? data.settings : {};
    const settings = {
        theme: oneOf(s.theme, ["light", "dark", "system"]) ? s.theme : DEFAULT_SETTINGS.theme,
        weekStart: oneOf(s.weekStart, [0, 1, 6]) ? s.weekStart : DEFAULT_SETTINGS.weekStart,
        timeFormat: oneOf(s.timeFormat, ["12", "24"]) ? s.timeFormat : DEFAULT_SETTINGS.timeFormat,
        remindersEnabled: typeof s.remindersEnabled === "boolean" ? s.remindersEnabled : DEFAULT_SETTINGS.remindersEnabled,
    };
    return {
        app: "tizooma",
        formatVersion: 1,
        appVersion: String(data.appVersion ?? ""),
        exportedAt: String(data.exportedAt ?? ""),
        habits,
        records,
        challenges,
        settings,
    };
}
/**
 * "replace" swaps all data for the backup. "merge" keeps everything here, adds what is
 * missing and, where both have the same item, keeps whichever was updated last.
 * Both run in one transaction, so a failure changes nothing.
 */
export async function restoreBackup(backup, mode) {
  await transaction(["habits", "records", "settings"], "readwrite", async (s) => {
    if (mode === "replace") {
      s.habits.clear();
      s.records.clear();
      for (const h of backup.habits) s.habits.add(h);
      for (const r of backup.records) s.records.add(r);
      s.settings.put({ ...backup.settings, id: "app" });
      s.settings.put({ id: "challenges", items: backup.challenges });
      return;
    }
    const items = new Map(((await wait(s.settings.get("challenges")))?.items ?? []).map((c) => [c.id, c]));
    for (const c of backup.challenges) if (!items.has(c.id) || c.updatedAt > items.get(c.id).updatedAt) items.set(c.id, c);
    s.settings.put({ id: "challenges", items: [...items.values()] });
    for (const [store, items] of [[s.habits, backup.habits], [s.records, backup.records]]) {
      const mine = new Map((await wait(store.getAll())).map((x) => [x.id, x]));
      for (const item of items) {
        const current = mine.get(item.id);
        if (!current || item.updatedAt > current.updatedAt) store.put(item);
      }
    }
  });
}

/** Quotes every cell and neutralises text a spreadsheet would run as a formula. */
function cell(value) {
    let text = value === null ? "" : String(value);
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text))
        text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
}
const toCsv = (rows) => rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
export function historyCsv(habits, records) {
    const byId = new Map(habits.map((h) => [h.id, h]));
    const rows = [...records]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((r) => {
        const h = byId.get(r.habitId);
        return [r.date, h?.name ?? "", h?.category ?? "", r.status === "none" ? "note only" : r.status, r.value, r.note];
    });
    return toCsv([["Date", "Habit", "Category", "Status", "Value", "Note"], ...rows]);
}
export function statisticsCsv(habits, records, today, weekStart) {
    const index = indexRecords(records);
    const rows = habits.map((h) => {
        const all = habitOpportunities(h, index, h.startDate, today, today, weekStart);
        const streak = habitStreaks(h, index, today, weekStart);
        return [h.name, h.status, h.startDate, all.done, all.total, rate(all), streak.current, streak.best, streak.unit];
    });
    return toCsv([
        ["Habit", "State", "Start date", "Completed", "Scheduled", "Rate %", "Current streak", "Best streak", "Streak unit"],
        ...rows,
    ]);
}
