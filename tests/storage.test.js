// Tests for the home-screen stats (today, streak, total).
// Run with:  node --test

import { test } from "node:test";
import assert from "node:assert/strict";
import { getStats } from "../js/storage.js";

const now = new Date(2026, 11, 20, 18, 0); // 20 Dec 2026, 18:00 local time
const daysAgo = (n, hour = 10) => new Date(2026, 11, 20 - n, hour, 0).toISOString();

test("empty history: everything is zero", () => {
  assert.deepEqual(getStats([], now), { today: 0, streak: 0, total: 0, workouts: 0, best: 0 });
});

test("today's reps add up across workouts", () => {
  const s = getStats([{ reps: 10, date: daysAgo(0) }, { reps: 15, date: daysAgo(0, 8) }], now);
  assert.equal(s.today, 25);
  assert.equal(s.best, 15);
  assert.equal(s.workouts, 2);
});

test("streak counts consecutive days ending today", () => {
  const s = getStats([0, 1, 2, 4].map((n) => ({ reps: 5, date: daysAgo(n) })), now);
  assert.equal(s.streak, 3); // today, yesterday, 2 days ago (3 days ago is missing)
});

test("streak isn't broken yet if you trained yesterday but not today", () => {
  const s = getStats([1, 2].map((n) => ({ reps: 5, date: daysAgo(n) })), now);
  assert.equal(s.streak, 2);
  assert.equal(s.today, 0);
});
