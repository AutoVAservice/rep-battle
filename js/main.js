// main.js
// ------------------------------------------------------------
// The app's "conductor": connects the screens, the camera, the counter and the sound.
// The flow:
//   Home screen -> "Start workout" -> load model + camera -> 3-2-1 countdown
//   -> count push-ups -> "End workout" -> summary screen
// ------------------------------------------------------------

import { PushupCounter, FEEDBACK, PHASE } from "./pushup-counter.js";
import { loadPoseModel, startCamera, stopCamera, runPoseLoop } from "./pose.js";
import { drawSkeleton } from "./skeleton.js";
import { unlockAudio, sounds } from "./sound.js";
import * as storage from "./storage.js";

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
  best: $("best-value"),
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
function showScreen(name) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  $(`screen-${name}`).classList.add("active");
  window.scrollTo(0, 0);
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
    if (soundOn) sounds.good();
  }
  if (state.rejected > lastRejected && soundOn) sounds.bad();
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
  $("sum-reps").textContent = reps;
  $("sum-time").textContent = formatTime(seconds);
  $("sum-rejected").textContent = rejected;
  $("sum-pace").textContent = seconds > 5 ? Math.round((reps / seconds) * 60) : 0;
  $("sum-best").textContent = storage.getBest();
  $("record-badge").hidden = !isRecord;
  showScreen("summary");
}

// ---------- Sound button ----------
function updateSoundButton() {
  el.soundBtn.textContent = soundOn ? "צליל פועל" : "צליל כבוי";
  el.soundBtn.setAttribute("aria-pressed", String(soundOn));
}

// ---------- Wiring the buttons ----------
$("btn-start").addEventListener("click", startWorkout);
$("btn-again").addEventListener("click", startWorkout);
$("btn-stop").addEventListener("click", finishWorkout);
$("btn-home").addEventListener("click", () => {
  el.best.textContent = storage.getBest();
  showScreen("home");
});
$("btn-error-close").addEventListener("click", () => (el.error.hidden = true));
el.soundBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  storage.setSoundOn(soundOn);
  updateSoundButton();
});

// Close the camera if the user leaves the page
window.addEventListener("pagehide", endSession);

// ---------- Starting state ----------
el.best.textContent = storage.getBest();
updateSoundButton();
