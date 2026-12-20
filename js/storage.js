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

export function getSoundOn() {
  return load().sound ?? true;
}

export function setSoundOn(on) {
  save({ ...load(), sound: on });
}
