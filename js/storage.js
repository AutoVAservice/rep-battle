// storage.js
// ------------------------------------------------------------
// Saves data in the browser (localStorage), so it's still there tomorrow:
// personal best, workout history and the sound setting.
// The data stays only on this device.
// ------------------------------------------------------------

const KEY = "rep-battle:v1";

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}

function save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

/** Best result (most reps in one workout). */
export function getBest() {
  return load().best ?? 0;
}

/** Workout history, newest first. */
export function getHistory() {
  return load().history ?? [];
}

/**
 * Saves a workout that just ended. Returns true if it's a new record.
 * @param {{reps:number, rejected:number, seconds:number}} workout
 */
export function saveWorkout(workout) {
  const data = load();
  const isRecord = workout.reps > (data.best ?? 0);
  data.best = Math.max(data.best ?? 0, workout.reps);
  data.history = [{ ...workout, date: new Date().toISOString() }, ...(data.history ?? [])].slice(0, 50);
  save(data);
  return isRecord;
}

/** Local date as "YYYY-MM-DD" (by the phone's clock, not UTC). */
export function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Numbers for the home screen.
 * @returns {{today:number, streak:number, total:number, workouts:number, best:number}}
 */
export function getStats(history = getHistory(), now = new Date()) {
  const repsByDay = new Map();
  for (const w of history) {
    const key = dayKey(w.date);
    repsByDay.set(key, (repsByDay.get(key) ?? 0) + w.reps);
  }

  // Streak: days in a row with at least one push-up, ending today
  // (or yesterday, so the streak doesn't "break" before you trained today).
  let streak = 0;
  const day = new Date(now);
  if (!repsByDay.get(dayKey(day))) day.setDate(day.getDate() - 1);
  while (repsByDay.get(dayKey(day))) {
    streak += 1;
    day.setDate(day.getDate() - 1);
  }

  return {
    today: repsByDay.get(dayKey(now)) ?? 0,
    streak,
    total: history.reduce((sum, w) => sum + w.reps, 0),
    workouts: history.length,
    best: history.reduce((max, w) => Math.max(max, w.reps), 0),
  };
}

export function getSoundOn() {
  return load().sound ?? true;
}

export function setSoundOn(on) {
  save({ ...load(), sound: on });
}
