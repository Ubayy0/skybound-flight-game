// The world Skybound flies over: a seeded procedural valley — rolling
// fields, a river, a road, a mountain wall at the far end — plus the runway
// and the ring course. No drawing and no browser in here, only numbers:
// terrain height, what the ground is at a point, and the course state
// (which rings are flown, the score, the sortie clock).
import { COURSE } from './config.js';
import { createRandom, hash2 } from './random.js';

export const EVENT_RING = 1;
export const EVENT_LANDED = 2;
export const EVENT_CRASH = 4;
export const EVENT_HARD = 8;
export const EVENT_FUEL_EMPTY = 16;
export const EVENT_OVER = EVENT_LANDED | EVENT_CRASH;

const RIVER_X = 4500;
const ROAD_SLOPE = 0.12;
const ROAD_INTERCEPT = -200;
const MOUNTAIN_START = 9200;

/** Smooth 0..1 ramp between two values. */
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Height of the ground, in metres, at (x, z). Rolling sines for the hills,
 * a dip and flat bed for the river, and a rising wall of mountains past the
 * end of the course. The runway strip itself is always flat.
 */
export function terrainHeight(x, z) {
  if (x >= -60 && x <= 480 && Math.abs(z) < 40) return 0;
  let h = 14 * Math.sin(x * 0.0011 + 1.7) + 11 * Math.sin(x * 0.0027 + z * 0.0013 + 0.6) + 7 * Math.sin(z * 0.0042 + 2.1);
  h += 5 * Math.sin(x * 0.008 + z * 0.005);
  const riverD = Math.abs(x - (RIVER_X - z * 0.15));
  if (riverD < 90) h -= 10 * (1 - riverD / 90);
  h += 260 * smoothstep(MOUNTAIN_START, 11500, x);
  // The ground beside the runway — and the whole approach corridor west of
  // it — is graded flat, so the strip reads as an airfield instead of a
  // wall of hills crowding the threshold.
  const dxRunway = x < -1600 ? -1600 - x : x > 480 ? x - 480 : 0;
  const dzRunway = Math.max(0, Math.abs(z) - 120);
  const dRunway = Math.hypot(dxRunway, dzRunway);
  h *= smoothstep(50, 300, dRunway);
  return Math.max(-6, h);
}

/** What the ground is at (x, z): field, forest, road, river, runway or mountain. */
export function groundKind(x, z) {
  if (x >= 0 && x <= COURSE.runwayEnd && Math.abs(z) <= COURSE.runwayHalfWidth) return 'runway';
  if (Math.abs(x - (RIVER_X - z * 0.15)) < 26) return 'river';
  if (Math.abs(z - (x * ROAD_SLOPE + ROAD_INTERCEPT)) < 6) return 'road';
  const h = terrainHeight(x, z);
  if (h > 95) return 'mountain';
  const cell = hash2(Math.floor(x / 320), Math.floor(z / 320), 7);
  if (cell < 0.22) return 'forest';
  if (cell < 0.55) return 'fieldA';
  if (cell < 0.8) return 'fieldB';
  return 'fieldC';
}

/** True when the point is on the runway strip (flat, paved, landable). */
export function onRunway(x, z) {
  return x >= COURSE.runwayStart && x <= COURSE.runwayEnd && Math.abs(z) <= COURSE.runwayHalfWidth;
}

/**
 * Build the course from a seed: the rings as the config lists them, the
 * clouds scattered along the valley, and the sun's fixed place in the sky.
 */
export function createWorld(seed) {
  const random = createRandom(seed);
  const rings = COURSE.rings.map((ring) => ({
    x: ring.x,
    y: ring.y,
    z: ring.z,
    radius: COURSE.ringRadius,
    passed: false,
  }));
  const clouds = [];
  for (let i = 0; i < 42; i += 1) {
    clouds.push({
      x: -800 + random() * 12500,
      y: 260 + random() * 260,
      z: -900 + random() * 1800,
      size: 60 + random() * 130,
    });
  }
  const sun = { azimuth: 38, elevation: 34 };

  const state = {
    rings,
    clouds,
    sun,
    seed,
    ringsPassed: 0,
    score: 0,
    elapsed: 0,
    landed: false,
    crashed: false,
    outcome: '',
  };

  function reset() {
    for (const ring of rings) ring.passed = false;
    state.ringsPassed = 0;
    state.score = 0;
    state.elapsed = 0;
    state.landed = false;
    state.crashed = false;
    state.outcome = '';
  }

  /** The next ring the pilot has to fly through, or null when all are done. */
  function nextRing() {
    for (const ring of rings) if (!ring.passed) return ring;
    return null;
  }

  /**
   * Check the plane against the course after a physics step. `prevX` is the
   * plane's x before the step, so a ring crossed between steps still counts.
   * Returns event flags; the caller turns them into sound and screens.
   */
  function checkCourse(plane, prevX, dt) {
    let events = 0;
    state.elapsed += dt;
    const ring = nextRing();
    if (ring !== null && prevX < ring.x && plane.x >= ring.x) {
      const dy = plane.y - ring.y;
      const dz = plane.z - ring.z;
      if (Math.hypot(dy, dz) <= ring.radius) {
        ring.passed = true;
        state.ringsPassed += 1;
        state.score += COURSE.ringPoints;
        events |= EVENT_RING;
      }
    }
    return events;
  }

  reset();
  return { state, reset, nextRing, checkCourse };
}
