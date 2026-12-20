// skeleton.js
// ------------------------------------------------------------
// Draws the "skeleton" (points and lines) on top of the video,
// so the user can see the camera recognises their body.
// ------------------------------------------------------------

// Pairs of points to connect with a line (MediaPipe indices).
const BONES = [
  [11, 12], // shoulders
  [11, 13], [13, 15], // left arm
  [12, 14], [14, 16], // right arm
  [11, 23], [12, 24], [23, 24], // torso
  [23, 25], [25, 27], // left leg
  [24, 26], [26, 28], // right leg
];

const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/**
 * Draws the skeleton on the canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {Array|null} landmarks 33 points (x, y between 0 and 1)
 * @param {boolean} good true = green-white colour (good form), false = warning colour
 */
export function drawSkeleton(canvas, landmarks, good) {
  const ctx = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  if (!landmarks) return;

  const color = good ? "#ffffff" : "#ff3d2e";
  const visible = (p) => p && (p.visibility ?? 1) > 0.4;
  const lineWidth = Math.max(3, w / 200);

  ctx.lineCap = "round";
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.9;
  for (const [a, b] of BONES) {
    const p = landmarks[a];
    const q = landmarks[b];
    if (!visible(p) || !visible(q)) continue;
    ctx.beginPath();
    ctx.moveTo(p.x * w, p.y * h);
    ctx.lineTo(q.x * w, q.y * h);
    ctx.stroke();
  }

  ctx.fillStyle = good ? "#ff3d2e" : "#ffffff";
  for (const i of JOINTS) {
    const p = landmarks[i];
    if (!visible(p)) continue;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, lineWidth * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
