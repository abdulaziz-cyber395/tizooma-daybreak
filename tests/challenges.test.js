import test from "node:test";
import assert from "node:assert/strict";
import { challengeResult, endDateOf } from "../js/challenges.js";

test("duration is inclusive across month, year and leap day", () => {
  assert.equal(endDateOf("2026-06-01", 30), "2026-06-30");
  assert.equal(endDateOf("2026-12-31", 2), "2027-01-01");
  assert.equal(endDateOf("2028-02-28", 2), "2028-02-29");
});

test("today and future days are not failures; totals come from records", () => {
  const habit = { id: "h", status: "active", startDate: "2026-06-01", inactive: [], schedules: [{ from: "2026-06-01", frequency: "daily", weekdays: [], type: "measurable", target: 20 }] };
  const index = new Map([["h|2026-06-01", { value: 20 }], ["h|2026-06-02", { value: 12 }]]);
  const c = { habitId: "h", startDate: "2026-06-01", durationDays: 30, goalType: "daily", target: 20 };
  const r = challengeResult(c, habit, index, "2026-06-03");
  assert.deepEqual([r.met, r.eligible, r.total, r.remaining, r.status], [1, 2, 32, 27, "Active"]);
  assert.equal(challengeResult(c, habit, index, "2026-05-01").status, "Upcoming");
  assert.equal(challengeResult(c, habit, index, "2026-07-05").status, "Ended");
});

test("a challenge habit stops after its last day", async () => {
  const { isActiveOn } = await import("../js/analytics.js");
  const habit = { startDate: "2026-12-01", endDate: "2026-12-07", inactive: [] };
  assert.equal(isActiveOn(habit, "2026-12-07"), true);
  assert.equal(isActiveOn(habit, "2026-12-08"), false);
});

test("ids do not depend on a secure page", async () => {
  const { newId } = await import("../js/utils.js");
  assert.match(newId(), /^[0-9a-f]{32}$/);
  assert.notEqual(newId(), newId());
});
