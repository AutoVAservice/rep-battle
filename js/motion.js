// motion.js
// ------------------------------------------------------------
// Small effects that make the app feel "alive":
//   - ripple: a circle that spreads from your finger when you press a button
//   - haptic: a short vibration (Android phones)
//   - countUp: a number that "runs" up to its value
//   - floatText: "+1" that floats up from the counter
//   - confetti: celebration on a new record
// Everything respects "reduce motion" in the phone's settings.
// ------------------------------------------------------------

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/** Short vibration. Does nothing on phones that don't support it (iPhone). */
export function haptic(ms = 10) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

/** Adds a ripple to every element with the .press class. */
export function enableRipples(root = document) {
  root.addEventListener("pointerdown", (event) => {
    const target = event.target.closest(".press");
    if (!target || target.disabled) return;
    haptic(8);
    if (reduceMotion.matches) return;

    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2;
    const ripple = document.createElement("span");
    ripple.className = "ripple";
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
    ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
    target.append(ripple);
    ripple.addEventListener("animationend", () => ripple.remove());
  });
}

/** Runs a number from 0 (or from its current value) up to "to". */
export function countUp(el, to, duration = 900) {
  const from = Number(el.dataset.value ?? 0);
  el.dataset.value = to;
  if (reduceMotion.matches || from === to) {
    el.textContent = to;
    return;
  }
  const start = performance.now();
  const ease = (t) => 1 - (1 - t) ** 3; // fast start, soft landing
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    el.textContent = Math.round(from + (to - from) * ease(t));
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/** Text that floats up and fades out (e.g. "+1"). */
export function floatText(container, text, className = "") {
  const span = document.createElement("span");
  span.className = `float-text ${className}`;
  span.textContent = text;
  container.append(span);
  span.addEventListener("animationend", () => span.remove());
}

/** Confetti from the top of the screen, for a new record. */
export function confetti(container, pieces = 60) {
  if (reduceMotion.matches) return;
  const colors = ["#ff5b3a", "#ffffff", "#4d6bff", "#ffc23a"];
  const layer = document.createElement("div");
  layer.className = "confetti";
  for (let i = 0; i < pieces; i++) {
    const p = document.createElement("i");
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${Math.random() * 0.6}s`;
    p.style.animationDuration = `${1.8 + Math.random() * 1.4}s`;
    p.style.setProperty("--drift", `${(Math.random() - 0.5) * 160}px`);
    p.style.setProperty("--spin", `${(Math.random() - 0.5) * 1440}deg`);
    layer.append(p);
  }
  container.append(layer);
  setTimeout(() => layer.remove(), 4000);
}
