// Pure calculations: scheduling, completion rates, streaks and the weekly review.
// Nothing here touches the database or the page.
import { addDays, eachDay, maxKey, startOfWeek, weekday } from "./utils.js";

export function scheduleOn(habit, date) {
    let current = habit.schedules[0];
    for (const version of habit.schedules)
        if (version.from <= date)
            current = version;
    return current;
}
export const latestSchedule = (habit) => habit.schedules[habit.schedules.length - 1];
/** Started, and not paused or archived on that day. */
export function isActiveOn(habit, date) {
    if (date < habit.startDate || (habit.endDate && date > habit.endDate))
        return false;
    return !habit.inactive.some((p) => date >= p.from && (p.to === null || date < p.to));
}
/** Due on this specific day (daily or chosen weekdays). Weekly-target habits are never "due" on one day. */
export function isFixedDue(habit, date) {
    if (!isActiveOn(habit, date))
        return false;
    const s = scheduleOn(habit, date);
    return s.frequency === "daily" || (s.frequency === "weekdays" && s.weekdays.includes(weekday(date)));
}
export function isFlexibleOn(habit, date) {
    return isActiveOn(habit, date) && scheduleOn(habit, date).frequency === "weekly";
}

export const recordKey = (habitId, date) => `${habitId}|${date}`;
export const indexRecords = (records) => new Map(records.map((r) => [recordKey(r.habitId, r.date), r]));
/**
 * The habits that count towards one day:
 * - daily / chosen-weekday habits that are due that day
 * - any habit actually completed or partly done that day (this covers "N times a week"
 *   habits, which count only on the days you do them)
 */
export function dayEntries(habits, index, date, today) {
    const entries = [];
    for (const habit of habits) {
        const record = index.get(recordKey(habit.id, date));
        const done = record?.status === "completed" || record?.status === "partial";
        const due = isFixedDue(habit, date);
        if (!due && !done)
            continue;
        let outcome;
        if (record && record.status !== "none")
            outcome = record.status;
        else if (date > today)
            outcome = "upcoming";
        else
            outcome = date === today ? "pending" : "missed";
        entries.push({ habit, record, outcome });
    }
    return entries;
}
export const percentOf = (done, total) => (total === 0 ? null : Math.round((done / total) * 100));
export function summarise(entries) {
    const count = (o) => entries.filter((e) => e.outcome === o).length;
    const completed = count("completed");
    return {
        total: entries.length,
        completed,
        partial: count("partial"),
        skipped: count("skipped"),
        missed: count("missed"),
        percent: percentOf(completed, entries.length),
    };
}
export const rate = (o) => percentOf(o.done, o.total);
const sum = (a, b) => ({ done: a.done + b.done, total: a.total + b.total });
const NONE = { done: 0, total: 0 };
/**
 * One week of a weekly-target habit, or null if it was never active as weekly that week.
 * The running week only counts against you once the target can no longer be reached.
 */
export function flexibleWeek(habit, index, weekStartKey, today) {
    const days = eachDay(weekStartKey, addDays(weekStartKey, 6));
    const eligible = days.filter((d) => isFlexibleOn(habit, d));
    if (eligible.length === 0 || eligible[0] > today)
        return null;
    const target = Math.min(scheduleOn(habit, eligible[eligible.length - 1]).weeklyTarget, eligible.length);
    const done = Math.min(target, eligible.filter((d) => d <= today && index.get(recordKey(habit.id, d))?.status === "completed").length);
    const stillPossible = eligible.filter((d) => d > today || (d === today && !index.has(recordKey(habit.id, d)))).length;
    const closed = days[6] < today;
    const total = closed ? target : Math.max(done, target - stillPossible);
    return { done, total, closed, met: done >= target, target };
}
/**
 * Opportunities for one habit between two days (inclusive).
 * A week of a weekly-target habit belongs to the period in which that week ends
 * (or to the current period while the week is running).
 */
export function habitOpportunities(habit, index, from, to, today, weekStart) {
    const end = to < today ? to : today;
    const start = maxKey(from, habit.startDate);
    let result = NONE;
    if (start > end)
        return result;
    for (const date of eachDay(start, end)) {
        if (!isFixedDue(habit, date))
            continue;
        const status = index.get(recordKey(habit.id, date))?.status;
        const done = status === "completed";
        // Today is not a failure until it is over, unless it was explicitly skipped.
        if (date === today && !done && status !== "skipped")
            continue;
        result = sum(result, { done: done ? 1 : 0, total: 1 });
    }
    for (let week = startOfWeek(start, weekStart); week <= end; week = addDays(week, 7)) {
        const weekEnd = addDays(week, 6);
        const anchor = weekEnd < today ? weekEnd : today;
        if (anchor < from || anchor > to)
            continue;
        const w = flexibleWeek(habit, index, week, today);
        if (w)
            result = sum(result, { done: w.done, total: w.total });
    }
    return result;
}
export function overallOpportunities(habits, index, from, to, today, weekStart) {
    return habits.reduce((acc, h) => sum(acc, habitOpportunities(h, index, from, to, today, weekStart)), NONE);
}
/** The earliest day anything could have been tracked. */
export function firstDate(habits, today) {
    return habits.reduce((min, h) => (h.startDate < min ? h.startDate : min), today);
}
/** true extends a streak, false breaks it, null is neutral (nothing due, skipped, or still open). */
function runs(results) {
    let run = 0;
    let best = 0;
    for (const r of results) {
        if (r === null)
            continue;
        run = r ? run + 1 : 0;
        best = Math.max(best, run);
    }
    return { current: run, best };
}
/** Fixed schedules count consecutive scheduled days; weekly targets count consecutive weeks met. */
export function habitStreaks(habit, index, today, weekStart) {
    const latest = habit.schedules[habit.schedules.length - 1];
    if (latest.frequency === "weekly") {
        const results = [];
        for (let week = startOfWeek(habit.startDate, weekStart); week <= today; week = addDays(week, 7)) {
            const w = flexibleWeek(habit, index, week, today);
            if (w)
                results.push(w.met ? true : w.closed ? false : null);
        }
        return { ...runs(results), unit: "weeks" };
    }
    const results = eachDay(habit.startDate, today).map((date) => {
        const status = index.get(recordKey(habit.id, date))?.status;
        if (status === "completed")
            return true;
        if (!isFixedDue(habit, date) || status === "skipped" || date === today)
            return null;
        return false;
    });
    return { ...runs(results), unit: "days" };
}
/**
 * Consecutive days on which every habit due that day was completed. Weekly-target
 * habits are not tied to a day, so they do not affect this streak.
 */
export function overallStreaks(habits, index, today) {
    const results = eachDay(firstDate(habits, today), today).map((date) => {
        const statuses = habits
            .filter((h) => isFixedDue(h, date))
            .map((h) => index.get(recordKey(h.id, date))?.status)
            .filter((s) => s !== "skipped");
        if (statuses.length === 0)
            return null;
        if (statuses.every((s) => s === "completed"))
            return true;
        return date === today ? null : false;
    });
    return runs(results);
}
export const activeToday = (habits, today) => habits.filter((h) => h.status === "active" && isActiveOn(h, today));

export function weeklyReview(habits, index, anyDayInWeek, today, weekStart) {
    const from = startOfWeek(anyDayInWeek, weekStart);
    const to = addDays(from, 6);
    const prevFrom = addDays(from, -7);
    const prevTo = addDays(from, -1);
    const overall = overallOpportunities(habits, index, from, to, today, weekStart);
    const previous = overallOpportunities(habits, index, prevFrom, prevTo, today, weekStart);
    const rows = [];
    for (const habit of habits) {
        const now = habitOpportunities(habit, index, from, to, today, weekStart);
        const value = rate(now);
        if (value === null)
            continue;
        rows.push({
            habit,
            ...now,
            rate: value,
            previousRate: rate(habitOpportunities(habit, index, prevFrom, prevTo, today, weekStart)),
        });
    }
    const change = (r) => r.rate - (r.previousRate ?? r.rate);
    const consistent = rows.filter((r) => r.rate >= 80).sort((a, b) => b.rate - a.rate || b.done - a.done);
    const needsAttention = rows.filter((r) => r.rate < 50).sort((a, b) => a.rate - b.rate);
    const improved = rows.filter((r) => change(r) > 0).sort((a, b) => change(b) - change(a));
    const declined = rows.filter((r) => change(r) < 0).sort((a, b) => change(a) - change(b));
    const current = rate(overall);
    const before = rate(previous);
    const summary = [];
    if (current === null) {
        summary.push("Nothing has been due yet in this week, so there is no completion rate to report.");
    }
    else {
        summary.push(`You completed ${overall.done} of ${overall.total} scheduled occurrences (${current}%).`);
        if (before === null)
            summary.push("There is no earlier week to compare with.");
        else if (current === before)
            summary.push(`That is the same rate as the week before (${before}%).`);
        else
            summary.push(`That is ${Math.abs(current - before)} points ${current > before ? "higher" : "lower"} than the week before (${before}%).`);
    }
    return {
        from,
        to,
        ...overall,
        rate: current,
        previousRate: before,
        consistent,
        needsAttention,
        improved,
        declined,
        summary,
    };
}
