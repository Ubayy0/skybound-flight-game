// Skybound Flight — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size. Distances in the
// world are metres, speeds metres per second, angles degrees.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The course: the runway, then six rings, then back to the runway. */
export const COURSE = {
  runwayStart: 0,
  runwayEnd: 420,
  runwayHalfWidth: 14,
  rings: [
    { x: 1500, y: 120, z: -40 },
    { x: 2600, y: 190, z: 60 },
    { x: 3800, y: 150, z: -90 },
    { x: 5200, y: 240, z: 30 },
    { x: 6800, y: 170, z: 110 },
    { x: 8400, y: 210, z: -50 },
  ],
  ringRadius: 26,
  ringPoints: 100,
};

export const PLANE = {
  /** Takeoff rotation speed and the speed below which the wing stops flying. */
  rotateSpeed: 32,
  stallSpeed: 26,
  /** Full-throttle top speed in level flight, roughly. */
  maxSpeed: 88,
  /** Thrust acceleration at full throttle, m/s^2. */
  thrust: 24,
  /** Drag coefficient: drag = dragK * speed^2. */
  dragK: 0.0031,
  pitchRate: 26,
  pitchMin: -18,
  pitchMax: 30,
  /** How fast the nose returns to level with no elevator input, degrees per second. */
  pitchLevelRate: 10,
  bankRate: 70,
  bankMax: 62,
  /** How fast the wings level themselves with no input, degrees per second. */
  bankLevelRate: 22,
  throttleRate: 0.55,
  /** A touchdown harder than this vertical speed (m/s) damages the airframe. */
  hardLandingVs: 4.5,
  /** A touchdown harder than this is a crash, whatever the surface. */
  crashVs: 9,
};

export const FUEL = {
  start: 100,
  /** Burn per second: a base rate plus a throttle-proportional rate. */
  baseBurn: 0.1,
  throttleBurn: 0.3,
  /** Below this the low-fuel lamp lights and the engine note drops. */
  lowAt: 18,
};

export const DAMAGE = {
  hardLanding: 42,
  /** Damage past this ends the sortie. */
  max: 100,
};

export const SCORING = {
  landingBonus: 250,
  fuelBonusPerUnit: 2,
  /** Seconds under this par time earn a time bonus, scaled down to zero at twice par. */
  parSeconds: 240,
  timeBonusMax: 150,
};

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'skybound-flight.best';

export const PALETTE = {
  skyTop: '#2f6fb4',
  skyMid: '#7fb2dd',
  skyLow: '#cfe6f2',
  sun: '#fff3c4',
  sunCore: '#fffbe8',
  cloud: 'rgba(255,255,255,0.92)',
  cloudShade: 'rgba(226,238,248,0.85)',
  fieldA: '#5d9b4a',
  fieldB: '#74a854',
  fieldC: '#8fae4e',
  forest: '#3f7a37',
  mountain: '#7d8aa0',
  mountainSnow: '#e8eef4',
  road: '#6b6f75',
  river: '#3f8fbf',
  runway: '#3a3d42',
  runwayMark: '#f5f2e8',
  ringNext: '#ffc93c',
  ringDone: '#58d68d',
  ringLater: 'rgba(240,244,248,0.75)',
  cockpit: '#20242c',
  cockpitEdge: '#14171d',
  panel: '#262b34',
  panelFace: '#101318',
  gaugeFace: '#0d1117',
  gaugeTick: '#c8d2dc',
  needle: '#ff5a4e',
  text: '#eef3f7',
  muted: '#9fb0bd',
  amber: '#ffb02e',
  red: '#ff5347',
  green: '#5fd68a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
