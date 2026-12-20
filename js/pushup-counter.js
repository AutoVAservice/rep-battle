// pushup-counter.js
// ------------------------------------------------------------
// The "brain" of the app: turns body points (landmarks) into push-up reps.
// This file does no drawing and doesn't touch the camera, so it is easy
// to test on its own (see tests/pushup-counter.test.js).
//
// How it works, in short:
// 1. In each frame we pick the side of the body the camera sees best (left or right).
// 2. We calculate two angles:
//    - Elbow angle (shoulder-elbow-wrist): about 180° = arms straight, under 90° = down.
//    - Body-line angle (shoulder-hip-ankle): close to 180° = straight body.
// 3. A simple "state machine" follows the movement: up -> down -> up = one rep.
// 4. A rep counts only if we went deep enough AND the body stayed straight the whole time.
// ------------------------------------------------------------

/** Landmark indices in the MediaPipe Pose model (33 points). */
export const LM = {
  NOSE: 0,
  LEFT: { SHOULDER: 11, ELBOW: 13, WRIST: 15, HIP: 23, KNEE: 25, ANKLE: 27 },
  RIGHT: { SHOULDER: 12, ELBOW: 14, WRIST: 16, HIP: 24, KNEE: 26, ANKLE: 28 },
};

/** Default thresholds. Easy to tweak in one place. */
export const DEFAULTS = {
  upAngle: 155, // elbow above this = arms straight ("up")
  downAngle: 90, // elbow below this = deep enough ("down")
  straightBody: 150, // body-line angle below this = sagging or piking hips
  minVisibility: 0.5, // how sure the model must be that it sees the point
  smoothing: 0.4, // 0..1, how much weight a new frame gets (lower = smoother)
};

/**
 * Angle at point b (in degrees) formed by points a-b-c.
 * Returns a number between 0 and 180.
 */
export function angleAt(a, b, c) {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const dot = v1x * v2x + v1y * v2y;
  const len = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (len === 0) return 0;
  const cos = Math.min(1, Math.max(-1, dot / len));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Average visibility of a list of landmarks (0..1). */
function visibilityOf(points) {
  const sum = points.reduce((total, p) => total + (p?.visibility ?? 0), 0);
  return sum / points.length;
}

/**
 * Picks the side of the body the camera sees best and returns its points.
 * Returns null if neither side is clear enough.
 */
export function pickSide(landmarks, minVisibility = DEFAULTS.minVisibility) {
  const sides = ["LEFT", "RIGHT"].map((name) => {
    const idx = LM[name];
    const points = {
      shoulder: landmarks[idx.SHOULDER],
      elbow: landmarks[idx.ELBOW],
      wrist: landmarks[idx.WRIST],
      hip: landmarks[idx.HIP],
      ankle: landmarks[idx.ANKLE],
    };
    return { name, points, visibility: visibilityOf(Object.values(points)) };
  });
  const best = sides[0].visibility >= sides[1].visibility ? sides[0] : sides[1];
  return best.visibility >= minVisibility ? best : null;
}

/** Possible states of the counter. */
export const PHASE = {
  NOT_READY: "not-ready", // body not fully in frame
  UP: "up", // arms straight, ready
  GOING_DOWN: "going-down",
  DOWN: "down", // reached full depth
};

/** Feedback codes. The UI turns them into Hebrew text. */
export const FEEDBACK = {
  NOT_IN_FRAME: "not-in-frame",
  GET_READY: "get-ready",
  GOOD_REP: "good-rep",
  GO_LOWER: "go-lower",
  KEEP_STRAIGHT: "keep-straight",
  GOING: "going",
};

/**
 * Counts push-ups frame by frame.
 *
 * Usage:
 *   const counter = new PushupCounter();
 *   const state = counter.update(landmarks); // every frame
 *   state.reps, state.feedback, state.elbowAngle ...
 */
export class PushupCounter {
  constructor(options = {}) {
    this.opts = { ...DEFAULTS, ...options };
    this.reset();
  }

  reset() {
    this.reps = 0; // good reps
    this.rejected = 0; // reps that didn't count
    this.phase = PHASE.NOT_READY;
    this.elbowAngle = null; // smoothed elbow angle
    this.bodyAngle = null; // smoothed body-line angle
    this.repReachedDepth = false; // did this rep reach full depth?
    this.repBodyOk = true; // did the body stay straight throughout?
    this.feedback = FEEDBACK.NOT_IN_FRAME;
    this.side = null;
  }

  /** Mixes the new value with the previous one so the number doesn't jump around. */
  smooth(previous, next) {
    if (previous === null) return next;
    const k = this.opts.smoothing;
    return previous * (1 - k) + next * k;
  }

  /**
   * Gets the frame's landmarks (array of 33 points, or null)
   * and returns the counter's current state.
   */
  update(landmarks) {
    const side = landmarks ? pickSide(landmarks, this.opts.minVisibility) : null;

    if (!side) {
      // Body not in frame: don't count, and cancel a half-finished rep.
      this.phase = PHASE.NOT_READY;
      this.feedback = FEEDBACK.NOT_IN_FRAME;
      this.side = null;
      return this.snapshot();
    }

    const { shoulder, elbow, wrist, hip, ankle } = side.points;
    this.side = side.name;
    this.elbowAngle = this.smooth(this.elbowAngle, angleAt(shoulder, elbow, wrist));
    this.bodyAngle = this.smooth(this.bodyAngle, angleAt(shoulder, hip, ankle));

    this.step();
    return this.snapshot();
  }

  /** The state machine: decides when a rep starts, when it ends and whether it counts. */
  step() {
    const { upAngle, downAngle, straightBody } = this.opts;
    const elbow = this.elbowAngle;
    const bodyStraight = this.bodyAngle >= straightBody;

    switch (this.phase) {
      case PHASE.NOT_READY:
        // Start only once arms are straight: the push-up starting position.
        if (elbow >= upAngle) {
          this.phase = PHASE.UP;
          this.feedback = FEEDBACK.GET_READY;
        }
        break;

      case PHASE.UP:
        if (elbow < upAngle) {
          // Started going down: a new rep begins.
          this.phase = PHASE.GOING_DOWN;
          this.repReachedDepth = false;
          this.repBodyOk = bodyStraight;
          this.feedback = FEEDBACK.GOING;
        }
        break;

      case PHASE.GOING_DOWN:
      case PHASE.DOWN:
        if (!bodyStraight) {
          this.repBodyOk = false;
          this.feedback = FEEDBACK.KEEP_STRAIGHT;
        }
        if (elbow <= downAngle) {
          this.phase = PHASE.DOWN;
          this.repReachedDepth = true;
        }
        if (elbow >= upAngle) {
          this.finishRep();
        }
        break;
    }
  }

  /** Back up: decide whether the rep counts. */
  finishRep() {
    if (this.repReachedDepth && this.repBodyOk) {
      this.reps += 1;
      this.feedback = FEEDBACK.GOOD_REP;
    } else {
      this.rejected += 1;
      this.feedback = this.repBodyOk ? FEEDBACK.GO_LOWER : FEEDBACK.KEEP_STRAIGHT;
    }
    this.phase = PHASE.UP;
  }

  /**
   * How deep you are right now, 0 (arms straight) to 1 (full depth).
   * Used for the depth bar on screen.
   */
  depth() {
    if (this.elbowAngle === null) return 0;
    const { upAngle, downAngle } = this.opts;
    const d = (upAngle - this.elbowAngle) / (upAngle - downAngle);
    return Math.min(1, Math.max(0, d));
  }

  /** A plain copy of the state, for the UI. */
  snapshot() {
    return {
      reps: this.reps,
      rejected: this.rejected,
      phase: this.phase,
      feedback: this.feedback,
      elbowAngle: this.elbowAngle,
      bodyAngle: this.bodyAngle,
      depth: this.depth(),
      side: this.side,
    };
  }
}
