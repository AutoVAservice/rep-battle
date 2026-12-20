// sound.js
// ------------------------------------------------------------
// Short sounds made in code (no audio files):
// a high "ding" for a good rep, a low tone for a rep that didn't count.
// ------------------------------------------------------------

let audioCtx = null;

/** Browsers only allow sound after a user click, so we create this on "start". */
export function unlockAudio() {
  audioCtx ??= new AudioContext();
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function tone(freq, duration, type = "sine", volume = 0.25) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  const now = audioCtx.currentTime;
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export const sounds = {
  good: () => tone(880, 0.18, "triangle"),
  bad: () => tone(180, 0.25, "square", 0.12),
  tick: () => tone(520, 0.1, "sine", 0.2),
  go: () => tone(1040, 0.35, "triangle"),
};
