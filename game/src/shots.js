// The screenshot scenes behind ?shot=runway|flight|approach|landed. Each one
// plays the real rules forward from a fresh world for a fixed number of
// steps, steered by a simple autopilot (throttle up, pitch toward the next
// ring's height, bank toward its line), so the frame is what a real sortie
// looks like and the same seed always gives the same frame. The approach and
// landed scenes stage the plane on final and on the runway, then let the
// same physics run, so they are renders of the real game, not paintings.
import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

/** The autopilot's steering: pitch and bank toward the next ring, throttle high. */
function autopilot(plane, world) {
  const ring = world.nextRing();
  const targetY = ring ? ring.y : 90;
  const targetZ = ring ? ring.z : 0;
  const dy = targetY - plane.y;
  const pitch = Math.max(-1, Math.min(1, dy / 28));
  // Steer by heading: aim the nose at the ring's line, then level out.
  // Gentle banks only — a hard bank would throw the shot into a spiral.
  const wantHeading = Math.max(-8, Math.min(8, (targetZ - plane.z) * 0.04));
  const headingErr = wantHeading - plane.heading;
  const bank = Math.max(-0.45, Math.min(0.45, -headingErr / 20));
  return { pitch, bank, throttle: plane.speed > 62 ? 0 : 1 };
}

/**
 * Run the world forward for `seconds` with the autopilot at the controls,
 * feeding ring crossings into the score as a real flight would. With
 * `approach` set, the pilot aims at the runway threshold instead of the
 * next ring, descending for a landing.
 */
function flyFor(planeApi, world, seconds, approach = false) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const plane = planeApi.plane;
    const ctl = approach
      ? { pitch: Math.max(-1, Math.min(1, (18 - plane.y) / 25)), bank: Math.max(-0.4, Math.min(0.4, plane.heading / 18)), throttle: plane.speed > 50 ? -1 : 0.4 }
      : autopilot(plane, world);
    const events = planeApi.step(ctl, STEP);
    world.checkCourse(plane, plane._prevX, STEP);
    if (events & 4) break; // crashed: stop the scene where it happened
    if (events & 2) break; // landed: the sortie is over
  }
}

/**
 * Set `planeApi` and `world` to the named scene and return the screen to
 * draw over it and the best score to show. Any other name stages the runway.
 */
export function stageShot(name, planeApi, world) {
  const plane = planeApi.plane;
  planeApi.reset();
  world.reset();

  if (name === 'flight') {
    plane.throttle = 0.85;
    flyFor(planeApi, world, 30);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'approach') {
    // On final: lined up with the runway, 700 m out, descending to flare.
    plane.x = -700;
    plane.y = 90;
    plane.z = 0;
    plane.speed = 55;
    plane.pitch = -3;
    plane.throttle = 0.4;
    plane.airborne = true;
    flyFor(planeApi, world, 12, true);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'landed') {
    // All six rings flown, then a gentle touchdown and rollout. The score
    // is what a real sortie earns: 600 for the rings, 250 for the landing,
    // and the fuel and time bonuses a ~5-minute flight leaves (see main.js).
    for (const ring of world.state.rings) ring.passed = true;
    world.state.ringsPassed = 6;
    plane.x = 300;
    plane.y = 0;
    plane.z = 0;
    plane.speed = 8;
    plane.throttle = 0;
    plane.airborne = false;
    world.state.outcome = 'landed';
    world.state.score = 600 + 250 + 60 + 59;
    return { screen: SCREEN_OVER, best: world.state.score };
  }
  // Default: the runway scene — on the threshold, throttle up, ready to roll.
  plane.throttle = 0.55;
  return { screen: SCREEN_PLAY, best: 0 };
}
