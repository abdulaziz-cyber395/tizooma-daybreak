import "fake-indexeddb/auto";
import { beforeEach, describe, it, mock } from "node:test";
import { expect } from "./expect.mjs";
import { isFixedDue } from "../js/analytics.js";
import { weeklyReview } from "../js/analytics.js";
import { dayEntries, habitOpportunities, habitStreaks, indexRecords, overallStreaks, summarise, } from "../js/analytics.js";
import { historyCsv } from "../js/backup.js";
import { createBackup, parseBackup, restoreBackup } from "../js/backup.js";
import { addDays, eachDay, fromKey, isDateKey, startOfWeek, toKey } from "../js/utils.js";
import { clearProgress, completeHabit, listRecords, recordValue, saveNote, skipHabit } from "../js/completions.js";
import { archiveHabit, createHabit, deleteHabit, getHabit, listHabits, pauseHabit, resumeHabit, updateHabit } from "../js/habits.js";
import { clearAllData } from "../js/settings.js";
// 2026-12-16 is a Wednesday. Weeks start on Monday in these tests.
const TODAY = "2026-12-16";
const input = (patch = {}) => ({
    name: "Read", description: "", icon: "book", category: "", time: "", startDate: "2026-12-01",
    type: "simple", frequency: "daily", weekdays: [], weeklyTarget: 3, target: null, unit: "",
    reminder: { enabled: false, time: "08:00", days: [1] }, ...patch,
});
const make = async (patch = {}) => (await getHabit(await createHabit(input(patch))));
const reload = async (id) => (await getHabit(id));
const index = async () => indexRecords(await listRecords());
const opps = async (id, from = "2026-12-01", to = TODAY) => habitOpportunities(await reload(id), await index(), from, to, TODAY, 1);
beforeEach(async () => {
    mock.timers.reset();
    mock.timers.enable({ apis: ["Date"], now: fromKey(TODAY).getTime() });
    await clearAllData();
});
describe("dates", () => {
    it("handles month, year and leap boundaries", () => {
        expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
        expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
        expect(eachDay("2026-03-28", "2026-03-30")).toHaveLength(3);
        expect(startOfWeek(TODAY, 1)).toBe("2026-12-14");
        expect(startOfWeek(TODAY, 0)).toBe("2026-12-13");
        expect(isDateKey("2026-02-30")).toBe(false);
    });
    it("uses the local day, late at night", () => {
        expect(toKey(new Date(2026, 11, 16, 23, 59))).toBe(TODAY);
    });
});
describe("scheduling", () => {
    it("only schedules chosen weekdays, after the start date", async () => {
        const h = await make({ frequency: "weekdays", weekdays: [1, 3] });
        expect(isFixedDue(h, "2026-12-14")).toBe(true);
        expect(isFixedDue(h, "2026-12-15")).toBe(false);
        expect(isFixedDue(h, "2026-11-30")).toBe(false);
    });
    it("keeps history when the schedule changes", async () => {
        const h = await make();
        await updateHabit(h.id, input({ frequency: "weekdays", weekdays: [5] }), TODAY);
        const next = await reload(h.id);
        expect(isFixedDue(next, "2026-12-15")).toBe(true);
        expect(isFixedDue(next, TODAY)).toBe(false);
        expect(isFixedDue(next, "2026-12-18")).toBe(true);
    });
    it("creates no misses while paused", async () => {
        const h = await make();
        await pauseHabit(h.id, "2026-12-05");
        await resumeHabit(h.id, "2026-12-10");
        // 1–4 and 10–15 are due; today is still open.
        expect((await opps(h.id)).total).toBe(10);
    });
    it("stops counting after archiving but keeps records", async () => {
        const h = await make();
        await completeHabit(h, "2026-12-02");
        await archiveHabit(h.id, "2026-12-04");
        expect(await opps(h.id)).toEqual({ done: 1, total: 3 });
        expect(await listRecords()).toHaveLength(1);
    });
});
describe("completion", () => {
    it("completes, undoes and keeps one record per day", async () => {
        const h = await make();
        await completeHabit(h, TODAY);
        await completeHabit(h, TODAY);
        expect(await listRecords()).toHaveLength(1);
        await clearProgress(h, TODAY);
        expect(await listRecords()).toHaveLength(0);
    });
    it("keeps a note through undo", async () => {
        const h = await make();
        await saveNote(h, TODAY, "chapter 2");
        await completeHabit(h, TODAY);
        await clearProgress(h, TODAY);
        expect(await listRecords()).toMatchObject([{ status: "none", note: "chapter 2" }]);
    });
    it("derives partial and complete from the target", async () => {
        const h = await make({ type: "measurable", target: 20, unit: "pages" });
        await recordValue(h, TODAY, 5);
        expect((await listRecords())[0].status).toBe("partial");
        await recordValue(h, TODAY, 20);
        expect((await listRecords())[0].status).toBe("completed");
        await recordValue(h, TODAY, 0);
        expect(await listRecords()).toHaveLength(0);
    });
    it("refuses future dates", async () => {
        const h = await make();
        await expect(completeHabit(h, "2026-12-17")).rejects.toThrow("future");
    });
    it("counts daily progress without skipped as done", async () => {
        const a = await make();
        const b = await make({ name: "Walk" });
        const c = await make({ name: "Gym", frequency: "weekly" });
        await completeHabit(a, TODAY);
        await skipHabit(b, TODAY);
        const entries = async () => summarise(dayEntries(await listHabits(), await index(), TODAY, TODAY));
        expect(await entries()).toMatchObject({ total: 2, completed: 1, skipped: 1, percent: 50 });
        await completeHabit(c, TODAY);
        expect(await entries()).toMatchObject({ total: 3, completed: 2, percent: 67 });
    });
});
describe("rates and streaks", () => {
    it("uses scheduled occurrences as the denominator", async () => {
        const h = await make({ frequency: "weekdays", weekdays: [1, 3, 5], startDate: "2026-12-07" });
        await completeHabit(h, "2026-12-07");
        await completeHabit(h, "2026-12-09");
        // due: 7, 9, 11, 14 (16 is today and still open)
        expect(await opps(h.id)).toEqual({ done: 2, total: 4 });
    });
    it("measures weekly targets per week, without penalising the running week", async () => {
        const h = await make({ frequency: "weekly", weeklyTarget: 3, startDate: "2026-12-07" });
        await completeHabit(h, "2026-12-07");
        await completeHabit(h, "2026-12-08");
        await completeHabit(h, "2026-12-14");
        // last week 2/3; this week 1 done and the other 2 still possible
        expect(await opps(h.id)).toEqual({ done: 3, total: 4 });
    });
    it("counts streaks over scheduled days only, ignoring today until it ends", async () => {
        const h = await make({ frequency: "weekdays", weekdays: [1, 3, 5], startDate: "2026-12-07" });
        for (const d of ["2026-12-09", "2026-12-11", "2026-12-14"])
            await completeHabit(h, d);
        expect(habitStreaks(h, await index(), TODAY, 1)).toEqual({ current: 3, best: 3, unit: "days" });
        expect(overallStreaks([h], await index(), TODAY)).toEqual({ current: 3, best: 3 });
    });
    it("breaks on a miss but not on a skip", async () => {
        const h = await make({ startDate: "2026-12-11" });
        await completeHabit(h, "2026-12-11");
        await completeHabit(h, "2026-12-13");
        await skipHabit(h, "2026-12-14");
        await completeHabit(h, "2026-12-15");
        expect(habitStreaks(h, await index(), TODAY, 1)).toMatchObject({ current: 2, best: 2 });
    });
    it("counts weekly streaks in weeks", async () => {
        const h = await make({ frequency: "weekly", weeklyTarget: 1, startDate: "2026-11-30" });
        await completeHabit(h, "2026-12-01");
        await completeHabit(h, "2026-12-09");
        expect(habitStreaks(h, await index(), TODAY, 1)).toEqual({ current: 2, best: 2, unit: "weeks" });
    });
    it("compares a week with the one before", async () => {
        const h = await make({ startDate: "2026-12-07" });
        await completeHabit(h, "2026-12-14");
        await completeHabit(h, "2026-12-15");
        const review = weeklyReview([h], await index(), TODAY, TODAY, 1);
        expect(review).toMatchObject({ rate: 100, previousRate: 0 });
        expect(review.improved).toHaveLength(1);
    });
});
describe("delete and backup", () => {
    it("deletes a habit with its records only", async () => {
        const a = await make();
        const b = await make({ name: "Walk" });
        await completeHabit(a, TODAY);
        await completeHabit(b, TODAY);
        await deleteHabit(a.id);
        expect(await listHabits()).toHaveLength(1);
        expect(await listRecords()).toHaveLength(1);
    });
    it("round-trips, and merging twice creates no duplicates", async () => {
        const h = await make();
        await completeHabit(h, TODAY);
        const backup = parseBackup(JSON.stringify(await createBackup()));
        await clearAllData();
        await restoreBackup(backup, "replace");
        await restoreBackup(backup, "merge");
        await restoreBackup(backup, "merge");
        expect(await listHabits()).toHaveLength(1);
        expect(await listRecords()).toHaveLength(1);
    });
    it("rejects invalid files", async () => {
        expect(() => parseBackup("nope")).toThrow("JSON");
        expect(() => parseBackup('{"app":"other"}')).toThrow("not a TIZOOMA");
        await make();
        const b = await createBackup();
        expect(() => parseBackup(JSON.stringify({ ...b, habits: [{ ...b.habits[0], startDate: "x" }] }))).toThrow("damaged");
    });
    it("neutralises spreadsheet formulas in CSV", async () => {
        const h = await make({ name: "=HYPERLINK(1)" });
        await completeHabit(h, TODAY);
        expect(historyCsv(await listHabits(), await listRecords())).toContain("\"'=HYPERLINK(1)\"");
    });
});
