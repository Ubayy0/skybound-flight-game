// The flight model: a small arcade model of a light propeller plane —
// throttle makes thrust, drag caps the speed, pitch trades speed for climb,
// bank turns the nose, and below the stall speed the wing stops flying.
// It knows the terrain only through terrainHeight, and it reports what the
// flight did as event flags, so the caller can react without this file
// knowing about screens or sound.
import { DAMAGE, FUEL, PLANE, STEP } from './config.js';
import { onRunway, terrainHeight } from './world.js';

export const EVENT_RING = 1;
export const EVENT_LANDED = 2;
export const EVENT_CRASH = 4;
export const EVENT_HARD = 8;
export const EVENT_FUEL_EMPTY = 16;

const DEG = Math.PI / 180;

export function createPlane() {
  const plane = {
    x: 60,
    y: 0,
    z: 0,
    speed: 0,
    pitch: 0,
    bank: 0,
    heading: 0,
    throttle: 0,
    fuel: FUEL.start,
    damage: 0,
    airborne: false,
    verticalSpeed: 0,
    fuelEmpty: false,
    /** Seconds since the last touchdown, for the flare message. */
    groundTime: 0,
    /** True once the plane has left the ground this sortie: a plane that
     * has never flown cannot "land" by sitting on the runway. */
    hasFlown: false,
  };

  function reset() {
    plane.x = 60;
    plane.y = 0;
    plane.z = 0;
    plane.speed = 0;
    plane.pitch = 0;
    plane.bank = 0;
    plane.heading = 0;
    plane.throttle = 0;
    plane.fuel = FUEL.start;
    plane.damage = 0;
    plane.airborne = false;
    plane.verticalSpeed = 0;
    plane.fuelEmpty = false;
    plane.groundTime = 0;
    plane.hasFlown = false;
  }

  /**
   * One fixed step. `ctl` is { pitch: -1..1 (up positive), bank: -1..1,
   * throttle: -1..1 } from the input. Returns event flags.
   */
  function step(ctl, dt = STEP) {
    let events = 0;
    const prevX = plane.x;

    plane.throttle = Math.min(1, Math.max(0, plane.throttle + ctl.throttle * PLANE.throttleRate * dt));
    if (ctl.pitch !== 0) {
      plane.pitch = Math.min(PLANE.pitchMax, Math.max(PLANE.pitchMin, plane.pitch + ctl.pitch * PLANE.pitchRate * dt));
    } else {
      // No elevator input: the nose eases back to level, so a released stick
      // holds the attitude instead of climbing or diving forever.
      const level = PLANE.pitchLevelRate * dt;
      plane.pitch = Math.abs(plane.pitch) <= level ? 0 : plane.pitch - Math.sign(plane.pitch) * level;
    }
    if (ctl.bank !== 0) {
      plane.bank = Math.min(PLANE.bankMax, Math.max(-PLANE.bankMax, plane.bank + ctl.bank * PLANE.bankRate * dt));
    } else {
      const level = PLANE.bankLevelRate * dt;
      plane.bank = Math.abs(plane.bank) <= level ? 0 : plane.bank - Math.sign(plane.bank) * level;
    }

    // Fuel: the engine quits when the tank is dry; the plane then glides.
    if (!plane.fuelEmpty) {
      plane.fuel -= (FUEL.baseBurn + FUEL.throttleBurn * plane.throttle) * dt;
      if (plane.fuel <= 0) {
        plane.fuel = 0;
        plane.fuelEmpty = true;
        plane.throttle = 0;
        events |= EVENT_FUEL_EMPTY;
      }
    }

    const thrust = plane.fuelEmpty ? 0 : plane.throttle * PLANE.thrust;
    const drag = PLANE.dragK * plane.speed * plane.speed;
    plane.speed = Math.max(0, plane.speed + (thrust - drag) * dt);

    // A coordinated turn: bank rolls the lift vector and the nose follows.
    const bankRad = plane.bank * DEG;
    if (plane.airborne && plane.speed > 5) {
      plane.heading -= (9.81 * Math.tan(bankRad) / plane.speed) * dt / DEG;
    }

    const headingRad = plane.heading * DEG;
    plane.x += plane.speed * Math.cos(headingRad) * dt;
    plane.z += plane.speed * Math.sin(headingRad) * dt;

    // Climb: pitch points the velocity vector while the wing still flies.
    let climb = plane.speed * Math.sin(plane.pitch * DEG);
    if (plane.airborne && plane.speed < PLANE.stallSpeed) {
      climb -= (PLANE.stallSpeed - plane.speed) * 0.9;
    }
    if (!plane.airborne) {
      climb = 0;
      if (plane.speed >= PLANE.rotateSpeed && plane.pitch > 4) {
        plane.airborne = true;
        plane.hasFlown = true;
        plane.y = terrainHeight(plane.x, plane.z) + 0.5;
      }
    }
    plane.verticalSpeed = plane.airborne ? climb : 0;
    if (plane.airborne) plane.y += climb * dt;

    // Ground contact: a gentle touchdown on the runway ends the sortie; a
    // hard one damages the airframe; coming down on grass or a hillside at
    // a survivable speed is a forced landing in the field, not a fireball —
    // only a fast or steep impact is a crash outright.
    const ground = terrainHeight(plane.x, plane.z);
    if (plane.airborne && plane.y <= ground) {
      plane.y = ground;
      const vs = -plane.verticalSpeed;
      const runway = onRunway(plane.x, plane.z);
      const gentle = vs <= PLANE.hardLandingVs && Math.abs(plane.bank) < 18 && plane.speed < 55;
      plane.airborne = false;
      plane.groundTime = 0;
      if (runway && gentle) {
        events |= EVENT_LANDED;
      } else if (vs <= PLANE.crashVs && plane.speed < 55 && Math.abs(plane.bank) < 18) {
        plane.damage += DAMAGE.hardLanding;
        events |= EVENT_HARD;
        if (plane.damage >= DAMAGE.max) events |= EVENT_CRASH;
      } else {
        plane.damage = DAMAGE.max;
        events |= EVENT_CRASH;
      }
    }
    if (!plane.airborne) {
      // Rolling: drag and a little braking bleed the speed off, and the
      // gear settles the wings level.
      plane.speed = Math.max(0, plane.speed - (2.5 + plane.speed * 0.06) * dt);
      const bankLevel = 90 * dt;
      plane.bank = Math.abs(plane.bank) <= bankLevel ? 0 : plane.bank - Math.sign(plane.bank) * bankLevel;
      plane.groundTime += dt;
      plane.y = terrainHeight(plane.x, plane.z);
      // A full stop ends the sortie wherever the plane came to rest; the
      // caller works out from the position whether it was the runway.
      if (plane.hasFlown && plane.speed < 1 && plane.groundTime > 1) {
        events |= EVENT_LANDED;
      }
    }
    plane._prevX = prevX;
    return events;
  }

  reset();
  return { plane, reset, step };
}

/** True when the wing has stopped flying (slow and in the air). */
export function isStalled(plane) {
  return plane.airborne && plane.speed < PLANE.stallSpeed;
}
