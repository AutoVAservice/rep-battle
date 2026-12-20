// pose.js
// ------------------------------------------------------------
// Everything that talks to the camera and the pose-detection model (MediaPipe).
// Two jobs:
//   1. Load the model (once).
//   2. Open the camera and send landmarks for each frame to whoever asks (callback).
// The model runs entirely inside the browser. No video is sent to any server.
// ------------------------------------------------------------

// Pinned version: if Google updates the library, our code won't break by surprise.
const MP_VERSION = "0.10.14";
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

let landmarker = null;

/** Loads the model. Called once; later calls return the loaded model. */
export async function loadPoseModel() {
  if (landmarker) return landmarker;

  // Load the library only when needed (dynamic import), so the page opens fast.
  const { FilesetResolver, PoseLandmarker } = await import(`${MP_URL}/vision_bundle.mjs`);
  const vision = await FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);

  const options = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
  });

  try {
    // Try the graphics card (GPU) first: faster.
    landmarker = await PoseLandmarker.createFromOptions(vision, options("GPU"));
  } catch {
    // If that fails (older computers), fall back to the processor (CPU).
    landmarker = await PoseLandmarker.createFromOptions(vision, options("CPU"));
  }
  return landmarker;
}

/** Opens the camera and connects it to the <video> element. */
export async function startCamera(video) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  return stream;
}

/** Closes the camera (turns off the camera light). */
export function stopCamera(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

/**
 * Runs a loop that detects the pose in each video frame.
 * onFrame(landmarks) gets an array of 33 points, or null if no one is visible.
 * Returns a function that stops the loop.
 */
export function runPoseLoop(video, onFrame) {
  let running = true;
  let lastTime = -1;

  function tick() {
    if (!running) return;
    // Process only new frames (otherwise we'd waste effort on the same frame).
    if (video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const result = landmarker.detectForVideo(video, performance.now());
      onFrame(result.landmarks?.[0] ?? null);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  return () => {
    running = false;
  };
}
