// main.js
// ------------------------------------------------------------
// The app's "conductor": connects the screens, the camera, the counter and the sound.
// The flow:
//   Home -> setup screen (how to place the phone) -> load model + camera
//   -> 3-2-1 countdown -> count push-ups -> "End" -> summary -> home
// Home and History are tabs in the bottom bar.
// ------------------------------------------------------------

import { PushupCounter, FEEDBACK, PHASE } from "./pushup-counter.js";
import { loadPoseModel, startCamera, stopCamera, runPoseLoop } from "./pose.js";
import { drawSkeleton } from "./skeleton.js";
import { unlockAudio, sounds } from "./sound.js";
import * as storage from "./storage.js";
import { enablePressHaptics, haptic, countUp, floatText, confetti } from "./motion.js";

// ---------- Element shortcuts ----------
const $ = (id) => document.getElementById(id);
const el = {
  video: $("video"),
  overlay: $("overlay"),
  repCount: $("rep-count"),
  rejected: $("rejected-count"),
  timer: $("timer"),
  depthFill: $("depth-fill"),
  feedback: $("feedback"),
  loader: $("loader"),
  loaderText: $("loader-text"),
  countdown: $("countdown"),
  soundBtn: $("btn-sound"),
  error: $("error"),
  errorText: $("error-text"),
};

/** Hebrew feedback text and its style (good = white, warn = coral). */
const FEEDBACK_TEXT = {
  [FEEDBACK.NOT_IN_FRAME]: { text: "התרחק קצת: צריך לראות את כל הגוף", tone: "warn" },
  [FEEDBACK.GET_READY]: { text: "ידיים ישרות. אפשר לרדת", tone: "" },
  [FEEDBACK.GOING]: { text: "יורד…", tone: "" },
  [FEEDBACK.GOOD_REP]: { text: "חזרה מלאה!", tone: "good" },
  [FEEDBACK.GO_LOWER]: { text: "לא נספרה: רד עמוק יותר", tone: "warn" },
  [FEEDBACK.KEEP_STRAIGHT]: { text: "לא נספרה: שמור על גוף ישר", tone: "warn" },
};

// ---------- Current workout state ----------
const counter = new PushupCounter();
let stream = null;
let stopLoop = null;
let startTime = 0;
let timerId = null;
let counting = false; // false during the countdown
let soundOn = storage.getSoundOn();
let session = 0; // grows on every start/end, so an old async step knows it's stale

// ---------- Screen switching ----------
const DAILY_GOAL = 50;

// Screen "depth": a higher number = deeper into the app. Used for the slide direction.
const DEPTH = { home: 0, history: 0, setup: 1, workout: 2, summary: 3 };
let currentScreen = "home";

function showScreen(name) {
  const from = DEPTH[currentScreen];
  const to = DEPTH[name];
  $("app").dataset.dir = to > from ? "forward" : to < from ? "back" : "";
  currentScreen = name;
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  $(`screen-${name}`).classList.add("active");
  $("app").dataset.screen = name; // the CSS shows the tab bar only on home/history
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  if (name === "home") renderHome();
  if (name === "history") renderHistory();
}

// ---------- Home and history screens ----------
const longDate = new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long" });

function renderHome() {
  const history = storage.getHistory();
  const stats = storage.getStats(history);
  const progress = Math.min(1, stats.today / DAILY_GOAL);

  $("today-date").textContent = longDate.format(new Date());
  $("goal-value").textContent = DAILY_GOAL;
  countUp($("today-reps"), stats.today, 700);
  $("streak").textContent = stats.streak;
  $("best-value").textContent = stats.best;
  $("total").textContent = stats.total;

  // Progress bar to the daily goal (CSS animates the width)
  const bar = $("today-bar");
  bar.style.width = "0%";
  bar.classList.toggle("done", progress >= 1);
  requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = `${progress * 100}%`)));

  const left = DAILY_GOAL - stats.today;
  $("today-hint").textContent =
    stats.today === 0 ? "עוד לא התחלת היום." : left > 0 ? `עוד ${left} ליעד.` : "עברת את היעד היומי.";

  renderWeek(storage.getWeek(history));
}

/** Seven bars, one per day. Today is red. */
function renderWeek(days) {
  const max = Math.max(...days.map((d) => d.reps), 1);
  $("week-bars").replaceChildren(
    ...days.map((d, i) => {
      const day = document.createElement("div");
      day.className = `day${d.isToday ? " is-today" : ""}`;
      const col = document.createElement("div");
      col.className = "day-col";
      const bar = document.createElement("div");
      bar.className = `day-bar${d.reps ? "" : " zero"}`;
      bar.style.height = `${d.reps ? Math.max(6, (d.reps / max) * 100) : 4}%`;
      bar.style.animationDelay = `${i * 40}ms`;
      col.append(bar);
      const num = document.createElement("span");
      num.className = "day-num";
      num.textContent = d.reps || "";
      const name = document.createElement("span");
      name.className = "day-name";
      name.textContent = d.name;
      day.append(col, num, name);
      return day;
    })
  );
}

const dateFormat = new Intl.DateTimeFormat("he-IL", {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const timeFormat = new Intl.DateTimeFormat("he-IL", { hour: "2-digit", minute: "2-digit" });

function renderHistory() {
  const history = storage.getHistory(); // newest first
  const stats = storage.getStats(history);
  $("h-summary").textContent = history.length
    ? `${stats.workouts} אימונים · ${stats.total} שכיבות`
    : "";
  $("history-empty").hidden = history.length > 0;

  // A workout is a "record" if it beat every workout before it.
  const records = new Set();
  let best = 0;
  [...history].reverse().forEach((w) => {
    if (w.reps > best) records.add(w);
    best = Math.max(best, w.reps);
  });

  $("history-list").replaceChildren(
    ...history.map((w) => {
      const li = document.createElement("li");
      const text = document.createElement("span");
      text.className = "h-text";
      const title = document.createElement("b");
      const when = new Date(w.date);
      title.textContent = `${dateFormat.format(when)}, ${timeFormat.format(when)}`;
      const details = document.createElement("small");
      details.textContent = `${formatTime(w.seconds)} דקות · ${w.rejected} לא נספרו`;
      if (records.has(w)) {
        const tag = document.createElement("span");
        tag.className = "h-record";
        tag.textContent = " · שיא";
        details.append(tag);
      }
      text.append(title, details);
      const reps = document.createElement("span");
      reps.className = "h-reps";
      reps.textContent = w.reps;
      li.append(text, reps);
      return li;
    })
  );
}

function showError(message) {
  el.errorText.textContent = message;
  el.error.hidden = false;
}

function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function elapsedSeconds() {
  return startTime ? (performance.now() - startTime) / 1000 : 0;
}

// ---------- Drawing the HUD (on-screen overlay) ----------
let lastReps = 0;
let lastRejected = 0;

function render(state, landmarks) {
  // Make the canvas the same size as the video (so the skeleton sits on the body)
  const { videoWidth: w, videoHeight: h } = el.video;
  if (w && (el.overlay.width !== w || el.overlay.height !== h)) {
    el.overlay.width = w;
    el.overlay.height = h;
  }
  const formOk = state.feedback !== FEEDBACK.KEEP_STRAIGHT && state.phase !== PHASE.NOT_READY;
  drawSkeleton(el.overlay, landmarks, formOk);

  if (!counting) return;

  el.repCount.textContent = state.reps;
  el.rejected.textContent = state.rejected;
  el.depthFill.style.height = `${Math.round(state.depth * 100)}%`;
  el.depthFill.classList.toggle("full", state.depth >= 1);

  const fb = FEEDBACK_TEXT[state.feedback];
  el.feedback.textContent = fb.text;
  el.feedback.className = `feedback ${fb.tone}`;

  // A new rep: animation + sound
  if (state.reps > lastReps) {
    el.repCount.classList.remove("bump");
    void el.repCount.offsetWidth; // restart the animation
    el.repCount.classList.add("bump");
    floatText($("counter"), "+1");
    haptic(30);
    if (soundOn) sounds.good();
  }
  if (state.rejected > lastRejected) {
    floatText($("counter"), "לא נספרה", "bad");
    haptic([20, 60, 20]);
    if (soundOn) sounds.bad();
  }
  lastReps = state.reps;
  lastRejected = state.rejected;
}

// ---------- Starting and ending a workout ----------
async function startWorkout() {
  const mySession = ++session;
  unlockAudio();
  counter.reset();
  lastReps = 0;
  lastRejected = 0;
  counting = false;
  startTime = 0;
  el.repCount.textContent = "0";
  el.rejected.textContent = "0";
  el.timer.textContent = "0:00";
  el.depthFill.style.height = "0%";
  el.feedback.textContent = "טוען…";
  el.feedback.className = "feedback";
  el.loader.hidden = false;
  showScreen("workout");

  try {
    el.loaderText.textContent = "טוען את מודל זיהוי התנוחה…";
    await loadPoseModel();
    el.loaderText.textContent = "פותח מצלמה…";
    stream = await startCamera(el.video);
  } catch (err) {
    console.error(err);
    if (mySession !== session) return; // the user already left
    endSession();
    showScreen("home");
    showError(
      err?.name === "NotAllowedError"
        ? "אין גישה למצלמה. אשר גישה למצלמה בדפדפן ונסה שוב."
        : err?.name === "NotFoundError"
          ? "לא נמצאה מצלמה במכשיר."
          : "משהו השתבש בטעינה. בדוק חיבור לאינטרנט ונסה שוב."
    );
    return;
  }

  if (mySession !== session) {
    stopCamera(stream); // the user pressed "End" while we were loading
    return;
  }
  el.loader.hidden = true;
  el.feedback.textContent = "תיכנס לתנוחת שכיבה";
  stopLoop = runPoseLoop(el.video, (landmarks) => {
    const state = counting ? counter.update(landmarks) : counter.snapshot();
    render(state, landmarks);
  });
  await runCountdown(mySession);
  if (mySession === session) startCounting();
}

/** 3-2-1 countdown before counting starts. */
async function runCountdown(mySession) {
  el.countdown.hidden = false;
  for (const n of [3, 2, 1]) {
    if (mySession !== session) return;
    el.countdown.textContent = n;
    el.countdown.classList.remove("tick");
    void el.countdown.offsetWidth; // restart the animation
    el.countdown.classList.add("tick");
    haptic(15);
    if (soundOn) sounds.tick();
    await new Promise((r) => setTimeout(r, 1000));
  }
  el.countdown.hidden = true;
  if (soundOn && mySession === session) sounds.go();
}

function startCounting() {
  counting = true;
  startTime = performance.now();
  timerId = setInterval(() => {
    el.timer.textContent = formatTime(elapsedSeconds());
  }, 250);
}

/** Closes the camera and stops the loops. */
function endSession() {
  session++;
  stopLoop?.();
  stopLoop = null;
  stopCamera(stream);
  stream = null;
  clearInterval(timerId);
  counting = false;
  el.countdown.hidden = true;
}

function finishWorkout() {
  const seconds = elapsedSeconds();
  const { reps, rejected } = counter.snapshot();
  endSession();

  const isRecord = reps > 0 && storage.saveWorkout({ reps, rejected, seconds: Math.round(seconds) });
  $("sum-reps").dataset.value = 0;
  countUp($("sum-reps"), reps, 1000);
  $("sum-time").textContent = formatTime(seconds);
  $("sum-rejected").textContent = rejected;
  $("sum-pace").textContent = seconds > 5 ? Math.round((reps / seconds) * 60) : 0;
  $("record-badge").hidden = !isRecord;
  showScreen("summary");
  if (isRecord) {
    confetti($("app"));
    haptic([30, 50, 30, 50, 60]);
  }
}

// ---------- Sound button ----------
function updateSoundButton() {
  el.soundBtn.setAttribute("aria-pressed", String(soundOn));
}

// ---------- Wiring the buttons ----------
const openSetup = () => showScreen("setup");
$("btn-exercise").addEventListener("click", openSetup);
$("btn-setup-back").addEventListener("click", () => showScreen("home"));
$("btn-start").addEventListener("click", startWorkout);
$("btn-again").addEventListener("click", startWorkout);
$("btn-stop").addEventListener("click", finishWorkout);
$("btn-home").addEventListener("click", () => showScreen("home"));
document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => showScreen(tab.dataset.tab))
);
$("btn-error-close").addEventListener("click", () => (el.error.hidden = true));
el.soundBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  storage.setSoundOn(soundOn);
  updateSoundButton();
});

// Close the camera if the user leaves the page
window.addEventListener("pagehide", endSession);

// ---------- "Install app" button ----------
// On Android (Chrome), the browser tells us when the app can be installed.
// We keep that event and show our own button. On iPhone: Share -> "Add to Home Screen".
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  $("btn-install").hidden = false;
});
$("btn-install").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $("btn-install").hidden = true;
});
window.addEventListener("appinstalled", () => ($("btn-install").hidden = true));

// ---------- Starting state ----------
enablePressHaptics();
showScreen("home");
updateSoundButton();
