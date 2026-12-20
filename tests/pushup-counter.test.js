// Tests for the push-up counter.
// Run with:  node --test
// They create "fake" body points (no camera) and check the counter counts correctly.

import { test } from "node:test";
import assert from "node:assert/strict";
import { angleAt, PushupCounter, FEEDBACK } from "../js/pushup-counter.js";

/**
 * Builds 33 fake landmarks for a person in a push-up, seen from the left side.
 * @param {number} elbowDeg elbow angle (180 = arms straight)
 * @param {number} sag how much the hips drop (0 = straight body)
 */
function fakePose(elbowDeg, sag = 0) {
  const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const shoulder = { x: 0.3, y: 0.5 };
  const wrist = { x: 0.3, y: 0.8 };
  // Put the elbow where it makes the requested angle between shoulder and wrist.
  const half = Math.hypot(wrist.x - shoulder.x, wrist.y - shoulder.y) / 2;
  const t = (elbowDeg * Math.PI) / 360; // half the angle, in radians
  const offset = half / Math.tan(t);
  const elbow = { x: shoulder.x - offset, y: (shoulder.y + wrist.y) / 2 };
  const ankle = { x: 0.9, y: 0.8 };
  const hip = { x: 0.6, y: (shoulder.y + ankle.y) / 2 + sag };

  const set = (i, p) => (points[i] = { ...p, visibility: 0.99 });
  set(11, shoulder);
  set(13, elbow);
  set(15, wrist);
  set(23, hip);
  set(27, ankle);
  return points;
}

/** Feeds the counter several frames of each angle (simulates a video). */
function play(counter, angles, sag = 0) {
  let state;
  for (const a of angles) for (let i = 0; i < 8; i++) state = counter.update(fakePose(a, sag));
  return state;
}

test("angleAt: straight line = 180, right angle = 90", () => {
  assert.equal(Math.round(angleAt({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })), 180);
  assert.equal(Math.round(angleAt({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })), 90);
});

test("fake pose has the requested elbow angle", () => {
  const p = fakePose(80);
  assert.equal(Math.round(angleAt(p[11], p[13], p[15])), 80);
});

test("one full push-up counts as one rep", () => {
  const c = new PushupCounter();
  const s = play(c, [175, 130, 80, 130, 175]);
  assert.equal(s.reps, 1);
  assert.equal(s.rejected, 0);
  assert.equal(s.feedback, FEEDBACK.GOOD_REP);
});

test("three push-ups count as three", () => {
  const c = new PushupCounter();
  const s = play(c, [175, 80, 175, 80, 175, 80, 175]);
  assert.equal(s.reps, 3);
});

test("half rep (not deep enough) is not counted", () => {
  const c = new PushupCounter();
  const s = play(c, [175, 120, 175]);
  assert.equal(s.reps, 0);
  assert.equal(s.rejected, 1);
  assert.equal(s.feedback, FEEDBACK.GO_LOWER);
});

test("sagging hips: rep is not counted", () => {
  const c = new PushupCounter();
  play(c, [175]);
  const s = play(c, [120, 80, 120, 175], 0.15);
  assert.equal(s.reps, 0);
  assert.equal(s.rejected, 1);
  assert.equal(s.feedback, FEEDBACK.KEEP_STRAIGHT);
});

test("no body in frame: nothing is counted", () => {
  const c = new PushupCounter();
  const s = c.update(null);
  assert.equal(s.reps, 0);
  assert.equal(s.feedback, FEEDBACK.NOT_IN_FRAME);
});

test("counting starts only from arms straight", () => {
  const c = new PushupCounter();
  // Starts down (e.g. lying on the floor) - the first "up" only arms it
  const s = play(c, [80, 175]);
  assert.equal(s.reps, 0);
  assert.equal(play(c, [80, 175]).reps, 1);
});
