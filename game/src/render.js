// Drawing only: the world's state and the current screen in, pixels out.
// The view is a cockpit view: a pinhole camera at the plane's nose looks
// along the heading, and the ground is painted as depth bands whose top edge
// follows the terrain, so hills, the river, the road and the runway all read
// as a place. Over it sit the nose and the dashboard with instruments that
// are driven by the flight state — the artificial horizon, the dials, the
// compass and the fuel gauge — and the HUD numbers along the top.
import { COURSE, FIELD, FONT, PALETTE } from './config.js';
import { groundKind, onRunway, terrainHeight } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_HOWTO = 'howto';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const DEG = Math.PI / 180;
const FOCAL = 520;
const CX = FIELD.width / 2;
const CY = FIELD.height * 0.46;

/** Depth bands for the ground, near to far in metres. */
const BANDS = [70, 110, 160, 230, 320, 440, 600, 800, 1050, 1350, 1720, 2180, 2750, 3450, 4300];
const LATERAL_SAMPLES = 40;

const GROUND_COLORS = {
  fieldA: PALETTE.fieldA,
  fieldB: PALETTE.fieldB,
  fieldC: PALETTE.fieldC,
  forest: PALETTE.forest,
  mountain: PALETTE.mountain,
  road: PALETTE.road,
  river: PALETTE.river,
  runway: PALETTE.runway,
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, ratio: 1 };
  let buttons = [];
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.ratio = ratio;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function font(size, weight = '') {
    const key = `${weight}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`.trim());
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align = 'left', weight = '') {
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  /** Client (CSS pixel) coordinates into the game's logical 1280x720 space. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.x / view.ratio) / (view.scale / view.ratio),
      y: (clientY - rect.top - view.y / view.ratio) / (view.scale / view.ratio),
    };
  }

  // ------------------------------------------------------------ projection

  /**
   * A world point into screen space, or null when it is behind the camera.
   * Yaw by the heading, pitch by the nose, then a pinhole divide; the bank
   * rotation is applied by the caller, which rotates the whole world layer.
   */
  function project(wx, wy, wz, cam) {
    const dx = wx - cam.x;
    const dy = wy - cam.y;
    const dz = wz - cam.z;
    const cosH = Math.cos(cam.heading * DEG);
    const sinH = Math.sin(cam.heading * DEG);
    const fwd = dx * cosH + dz * sinH;
    const lat = -dx * sinH + dz * cosH;
    const cosP = Math.cos(cam.pitch * DEG);
    const sinP = Math.sin(cam.pitch * DEG);
    const fwd2 = fwd * cosP + dy * sinP;
    const up2 = -fwd * sinP + dy * cosP;
    if (fwd2 < 10) return null;
    return { x: CX + (lat / fwd2) * FOCAL, y: CY - (up2 / fwd2) * FOCAL, dist: fwd2 };
  }

  /** World point at a forward distance and lateral offset from the camera. */
  function pointAt(cam, fwd, lat, y) {
    const cosH = Math.cos(cam.heading * DEG);
    const sinH = Math.sin(cam.heading * DEG);
    return {
      x: cam.x + fwd * cosH - lat * sinH,
      y,
      z: cam.z + fwd * sinH + lat * cosH,
    };
  }

  // ------------------------------------------------------------ the world

  function drawSky(cam, worldState, now) {
    const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.45, PALETTE.skyMid);
    grad.addColorStop(0.62, PALETTE.skyLow);
    grad.addColorStop(0.63, PALETTE.fieldB);
    grad.addColorStop(1, PALETTE.fieldA);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    // The sun hangs at its fixed azimuth and elevation, far ahead.
    const el = worldState.sun.elevation * DEG;
    const az = (worldState.sun.azimuth - cam.heading) * DEG;
    const sunX = CX + Math.tan(az) * FOCAL;
    const sunY = CY - Math.tan(el) * FOCAL;
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
    glow.addColorStop(0, PALETTE.sunCore);
    glow.addColorStop(0.35, PALETTE.sun);
    glow.addColorStop(1, 'rgba(255,243,196,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
    ctx.fill();

    // Clouds: soft puffs that drift past with parallax. A cloud very close
    // to the nose is faded out instead of filling the frame as a white wall.
    for (const cloud of worldState.clouds) {
      const p = project(cloud.x, cloud.y, cloud.z, cam);
      if (!p) continue;
      const s = Math.min(150, (cloud.size / p.dist) * FOCAL);
      if (s < 2) continue;
      ctx.globalAlpha = Math.min(1, Math.max(0.15, (p.dist - 120) / 300));
      ctx.fillStyle = PALETTE.cloud;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, s, s * 0.36, 0, 0, Math.PI * 2);
      ctx.ellipse(p.x - s * 0.55, p.y + s * 0.1, s * 0.6, s * 0.28, 0, 0, Math.PI * 2);
      ctx.ellipse(p.x + s * 0.55, p.y + s * 0.08, s * 0.62, s * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  /** One depth band's top edge: the terrain silhouette across the screen. */
  function bandEdge(cam, depth) {
    const pts = [];
    const halfSpread = depth * 0.85;
    for (let i = 0; i <= LATERAL_SAMPLES; i += 1) {
      const lat = -halfSpread + (2 * halfSpread * i) / LATERAL_SAMPLES;
      const w = pointAt(cam, depth, lat, 0);
      const h = terrainHeight(w.x, w.z);
      const p = project(w.x, h, w.z, cam);
      pts.push(p === null ? null : { x: p.x, y: p.y, wx: w.x, wz: w.z });
    }
    return pts;
  }

  function drawTerrain(cam) {
    let prev = null;
    let prevDepth = 0;
    for (let b = BANDS.length - 1; b >= 0; b -= 1) {
      const depth = BANDS[b];
      const edge = bandEdge(cam, depth);
      if (prev !== null) {
        // Paint the strip between this band and the farther one, in lateral
        // segments so field colours vary across the width, not just by depth.
        const segs = 8;
        const per = Math.floor(LATERAL_SAMPLES / segs);
        for (let s = 0; s < segs; s += 1) {
          const i0 = s * per;
          const i1 = Math.min(LATERAL_SAMPLES, (s + 1) * per);
          const a = edge[i0];
          const c = edge[i1];
          const a2 = prev[i0];
          const c2 = prev[i1];
          if (!a || !c || !a2 || !c2) continue;
          const mid = edge[Math.floor((i0 + i1) / 2)];
          const kind = groundKind(mid.wx, mid.wz);
          ctx.fillStyle = GROUND_COLORS[kind] ?? PALETTE.fieldA;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(c.x, c.y);
          ctx.lineTo(c2.x, c2.y);
          ctx.lineTo(a2.x, a2.y);
          ctx.closePath();
          ctx.fill();
        }
      }
      prev = edge;
      prevDepth = depth;
    }
    // Below the nearest band, fill to the bottom of the frame in lateral
    // segments, each coloured by the ground under it, so the grass beside
    // the runway stays grass and only the strip itself is paved.
    if (prev !== null) {
      const segs = 8;
      const per = Math.floor(LATERAL_SAMPLES / segs);
      for (let s = 0; s < segs; s += 1) {
        const i0 = s * per;
        const i1 = Math.min(LATERAL_SAMPLES, (s + 1) * per);
        const a = prev[i0];
        const c = prev[i1];
        if (!a || !c) continue;
        const mid = prev[Math.floor((i0 + i1) / 2)];
        ctx.fillStyle = GROUND_COLORS[groundKind(mid.wx, mid.wz)] ?? PALETTE.fieldA;
        const leftX = s === 0 ? 0 : a.x;
        const rightX = s === segs - 1 ? FIELD.width : c.x;
        ctx.beginPath();
        ctx.moveTo(leftX, FIELD.height);
        ctx.lineTo(rightX, FIELD.height);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(a.x, a.y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawRunway(cam) {
    // The strip in 30 m segments: a segment whose far end is behind the
    // camera is simply skipped, so the runway reads from the threshold on.
    for (let x = 0; x < COURSE.runwayEnd; x += 30) {
      const x2 = Math.min(COURSE.runwayEnd, x + 30);
      const corners = [
        project(x, 0.4, -COURSE.runwayHalfWidth, cam),
        project(x, 0.4, COURSE.runwayHalfWidth, cam),
        project(x2, 0.4, COURSE.runwayHalfWidth, cam),
        project(x2, 0.4, -COURSE.runwayHalfWidth, cam),
      ];
      if (corners.some((c) => c === null)) continue;
      ctx.fillStyle = PALETTE.runway;
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const c of corners.slice(1)) ctx.lineTo(c.x, c.y);
      ctx.closePath();
      ctx.fill();
    }
    // Centreline dashes and the threshold bars.
    ctx.strokeStyle = PALETTE.runwayMark;
    ctx.lineWidth = 2;
    for (let x = 30; x < COURSE.runwayEnd - 10; x += 45) {
      const a = project(x, 0.6, 0, cam);
      const b = project(x + 22, 0.6, 0, cam);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    for (const x of [8, COURSE.runwayEnd - 8]) {
      const a = project(x, 0.6, -9, cam);
      const b = project(x, 0.6, 9, cam);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  function drawRings(cam, worldState, now) {
    const next = worldState.rings.find((r) => !r.passed) ?? null;
    for (const ring of worldState.rings) {
      const p = project(ring.x, ring.y, ring.z, cam);
      if (!p) continue;
      const r = (ring.radius / p.dist) * FOCAL;
      if (r < 2 || r > 900) continue;
      const isNext = ring === next;
      const passed = ring.passed;
      const pulse = isNext ? 0.75 + 0.25 * Math.sin(now / 260) : 1;
      ctx.globalAlpha = passed ? 0.85 : 0.9 * pulse;
      ctx.strokeStyle = passed ? PALETTE.ringDone : isNext ? PALETTE.ringNext : PALETTE.ringLater;
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.25 * pulse;
      ctx.lineWidth = Math.max(4, r * 0.2);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (isNext) {
        text(`RING ${worldState.ringsPassed + 1}`, p.x, p.y - r - 12, 20, PALETTE.ringNext, 'center', '700');
      }
    }
  }

  // ------------------------------------------------------------ cockpit

  function drawGauge(cx, cy, r, label, valueText) {
    ctx.fillStyle = PALETTE.gaugeFace;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#39424e';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(label, cx, cy + r + 16, 13, PALETTE.muted, 'center');
    text(valueText, cx, cy + r * 0.42, 15, PALETTE.text, 'center', '600');
  }

  function drawArtificialHorizon(cx, cy, r, plane) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.bank * DEG);
    const dy = (plane.pitch / 30) * r;
    ctx.fillStyle = '#3f7fc1';
    ctx.fillRect(-r, -r + dy - r, r * 2, r * 2);
    ctx.fillStyle = '#8a6b46';
    ctx.fillRect(-r, dy, r * 2, r * 2);
    ctx.strokeStyle = '#f2f5f7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r, dy);
    ctx.lineTo(r, dy);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(242,245,247,0.6)';
    ctx.lineWidth = 1;
    for (const off of [-0.5, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.4, dy + off * r * 0.55);
      ctx.lineTo(r * 0.4, dy + off * r * 0.55);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#39424e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // Fixed wings of the symbol.
    ctx.strokeStyle = PALETTE.needle;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy);
    ctx.lineTo(cx - r * 0.18, cy);
    ctx.moveTo(cx + r * 0.18, cy);
    ctx.lineTo(cx + r * 0.62, cy);
    ctx.stroke();
    ctx.fillStyle = PALETTE.needle;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    text('ATT', cx, cy + r + 16, 13, PALETTE.muted, 'center');
  }

  function drawDial(cx, cy, r, min, max, value, label, unit) {
    drawGauge(cx, cy, r, label, `${Math.round(value)}${unit}`);
    const a0 = -210 * DEG;
    const a1 = 30 * DEG;
    const frac = Math.min(1, Math.max(0, (value - min) / (max - min)));
    const angle = a0 + frac * (a1 - a0);
    for (let i = 0; i <= 10; i += 1) {
      const a = a0 + ((a1 - a0) * i) / 10;
      const inner = r - (i % 5 === 0 ? 12 : 7);
      ctx.strokeStyle = PALETTE.gaugeTick;
      ctx.lineWidth = i % 5 === 0 ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * inner, cy - Math.cos(a) * inner);
      ctx.lineTo(cx + Math.sin(a) * (r - 3), cy - Math.cos(a) * (r - 3));
      ctx.stroke();
    }
    ctx.strokeStyle = PALETTE.needle;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(angle) * (r - 10), cy - Math.cos(angle) * (r - 10));
    ctx.stroke();
    ctx.fillStyle = PALETTE.needle;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCompass(cx, cy, heading, width) {
    ctx.fillStyle = PALETTE.gaugeFace;
    ctx.beginPath();
    ctx.roundRect(cx - width / 2, cy - 16, width, 32, 8);
    ctx.fill();
    ctx.strokeStyle = '#39424e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - width / 2, cy - 16, width, 32, 8);
    ctx.clip();
    const step = 30;
    const pxPerDeg = width / 120;
    const norm = ((heading % 360) + 360) % 360;
    for (let d = -120; d <= 120; d += 10) {
      const deg = Math.round((norm + d) / 10) * 10;
      const off = (d + (Math.round(norm / 10) * 10 - norm)) * pxPerDeg;
      const x = cx + off;
      // A tick every 10 degrees, a label only every 30, so the tape stays readable.
      if (deg % 30 !== 0) {
        ctx.strokeStyle = 'rgba(200,210,220,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, cy - 6);
        ctx.lineTo(x, cy + 6);
        ctx.stroke();
        continue;
      }
      const label = deg % 90 === 0 ? ['N', 'E', 'S', 'W'][((deg / 90) % 4 + 4) % 4] : String(((deg % 360) + 360) % 360);
      ctx.fillStyle = deg % 90 === 0 ? PALETTE.amber : PALETTE.text;
      ctx.font = font(deg % 90 === 0 ? 15 : 12, '600');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, cy);
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.needle;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx - 6, cy - 26);
    ctx.lineTo(cx + 6, cy - 26);
    ctx.closePath();
    ctx.fill();
  }

  function drawCockpit(plane, worldState, now, screen) {
    // Nose and propeller, centre frame.
    const propAngle = (now / 28) % (Math.PI * 2);
    const propR = 74;
    const propX = CX;
    const propY = 668;
    ctx.strokeStyle = 'rgba(220,228,236,0.28)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(propX - Math.cos(propAngle) * propR, propY - Math.sin(propAngle) * propR);
    ctx.lineTo(propX + Math.cos(propAngle) * propR, propY + Math.sin(propAngle) * propR);
    ctx.moveTo(propX - Math.cos(propAngle + Math.PI / 2) * propR, propY - Math.sin(propAngle + Math.PI / 2) * propR);
    ctx.lineTo(propX + Math.cos(propAngle + Math.PI / 2) * propR, propY + Math.sin(propAngle + Math.PI / 2) * propR);
    ctx.stroke();
    ctx.fillStyle = '#2b313b';
    ctx.beginPath();
    ctx.moveTo(CX - 66, 720);
    ctx.quadraticCurveTo(CX - 40, 618, CX, 606);
    ctx.quadraticCurveTo(CX + 40, 618, CX + 66, 720);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3a4150';
    ctx.beginPath();
    ctx.arc(CX, 660, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#565e6c';
    ctx.beginPath();
    ctx.arc(CX, 660, 6, 0, Math.PI * 2);
    ctx.fill();

    // Canopy frame.
    ctx.strokeStyle = PALETTE.cockpitEdge;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, FIELD.height);
    ctx.moveTo(FIELD.width, 0);
    ctx.lineTo(FIELD.width, FIELD.height);
    ctx.stroke();
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, 120);
    ctx.lineTo(150, 210);
    ctx.moveTo(FIELD.width, 120);
    ctx.lineTo(FIELD.width - 150, 210);
    ctx.stroke();

    // Dashboard panel.
    ctx.fillStyle = PALETTE.cockpit;
    ctx.beginPath();
    ctx.moveTo(0, 720);
    ctx.lineTo(0, 600);
    ctx.quadraticCurveTo(180, 566, 340, 580);
    ctx.quadraticCurveTo(640, 596, 940, 580);
    ctx.quadraticCurveTo(1100, 566, 1280, 600);
    ctx.lineTo(1280, 720);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0c0e12';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Instruments, all driven by the flight state.
    drawArtificialHorizon(300, 652, 46, plane);
    drawDial(430, 652, 46, 0, 100, plane.speed * 1.94, 'AIRSPEED', ' kt');
    drawDial(560, 652, 46, 0, 900, plane.y * 3.28, 'ALTITUDE', ' ft');
    drawCompass(CX, 640, plane.heading, 210);

    // Fuel gauge and throttle lever, right side.
    const fuelFrac = plane.fuel / 100;
    ctx.fillStyle = PALETTE.gaugeFace;
    ctx.beginPath();
    ctx.roundRect(880, 612, 120, 66, 8);
    ctx.fill();
    ctx.strokeStyle = '#39424e';
    ctx.lineWidth = 2;
    ctx.stroke();
    text('FUEL', 892, 632, 13, PALETTE.muted);
    ctx.fillStyle = '#1d232c';
    ctx.fillRect(892, 640, 96, 12);
    ctx.fillStyle = fuelFrac < 0.18 ? PALETTE.red : fuelFrac < 0.35 ? PALETTE.amber : PALETTE.green;
    ctx.fillRect(892, 640, 96 * fuelFrac, 12);
    text(`${Math.round(plane.fuel)}%`, 940, 668, 13, PALETTE.text, 'center');

    ctx.fillStyle = PALETTE.gaugeFace;
    ctx.beginPath();
    ctx.roundRect(1030, 606, 54, 78, 8);
    ctx.fill();
    ctx.strokeStyle = '#39424e';
    ctx.stroke();
    const leverY = 672 - plane.throttle * 52;
    ctx.strokeStyle = '#4a545f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(1057, 672);
    ctx.lineTo(1057, 620);
    ctx.stroke();
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(1057, leverY, 8, 0, Math.PI * 2);
    ctx.fill();
    text('THR', 1057, 700, 12, PALETTE.muted, 'center');

    // Warning lamps.
    const lamps = [];
    if (plane.airborne && plane.speed < 26) lamps.push(['STALL', PALETTE.red, now % 500 < 250]);
    if (plane.fuel < 18) lamps.push(['LOW FUEL', PALETTE.amber, now % 700 < 350]);
    if (plane.damage > 0 && plane.damage < 100) lamps.push(['DAMAGE', PALETTE.amber, true]);
    lamps.forEach((lamp, i) => {
      const x = 1130 + i * 52;
      ctx.globalAlpha = lamp[2] ? 1 : 0.25;
      ctx.fillStyle = lamp[1];
      ctx.beginPath();
      ctx.arc(x, 626, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      text(lamp[0], x, 652, 10, lamp[1], 'center', '700');
    });
  }

  // ------------------------------------------------------------ HUD + panels

  function drawHud(plane, worldState) {
    const altFt = Math.round(plane.y * 3.28);
    const spdKt = Math.round(plane.speed * 1.94);
    const hdg = Math.round(((plane.heading % 360) + 360) % 360);
    ctx.fillStyle = 'rgba(10,14,19,0.55)';
    ctx.beginPath();
    ctx.roundRect(16, 12, 372, 44, 8);
    ctx.fill();
    text(`ALT ${altFt} ft`, 30, 42, 20, PALETTE.text, 'left', '600');
    text(`SPD ${spdKt} kt`, 150, 42, 20, PALETTE.text, 'left', '600');
    text(`HDG ${String(hdg).padStart(3, '0')}°`, 272, 42, 20, PALETTE.text, 'left', '600');

    const mins = Math.floor(worldState.elapsed / 60);
    const secs = Math.floor(worldState.elapsed % 60);
    ctx.fillStyle = 'rgba(10,14,19,0.55)';
    ctx.beginPath();
    ctx.roundRect(FIELD.width - 346, 12, 330, 44, 8);
    ctx.fill();
    text(`RINGS ${worldState.ringsPassed}/6`, FIELD.width - 332, 42, 20, PALETTE.text, 'left', '600');
    text(`SCORE ${worldState.score}`, FIELD.width - 216, 42, 20, PALETTE.text, 'left', '600');
    text(`${mins}:${String(secs).padStart(2, '0')}`, FIELD.width - 82, 42, 20, PALETTE.text, 'left', '600');

    if (plane.airborne && plane.speed < 26) {
      text('STALL — PUSH THE NOSE DOWN', CX, 96, 24, PALETTE.red, 'center', '800');
    } else if (!plane.airborne && plane.speed > 5 && plane.speed < 32) {
      text('ROTATE — PULL UP WHEN FAST ENOUGH', CX, 96, 22, PALETTE.amber, 'center', '700');
    }
  }

  function drawButton(id, x, y, w, h, label, primary) {
    buttons.push({ id, x, y, w, h });
    ctx.fillStyle = primary ? '#e8a13a' : '#2e3540';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = primary ? '#f7c46a' : '#4a545f';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(label, x + w / 2, y + h / 2 + 8, 22, primary ? '#241a08' : PALETTE.text, 'center', '700');
  }

  function drawPanel(title, lines, prompt) {
    ctx.fillStyle = 'rgba(8,11,16,0.38)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 640;
    const h = 150 + lines.length * 32;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2 - 30;
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = '#3d4654';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(title, FIELD.width / 2, y + 62, 42, PALETTE.text, 'center', '800');
    lines.forEach((line, i) => {
      text(line, FIELD.width / 2, y + 108 + i * 32, 20, PALETTE.muted, 'center');
    });
    if (prompt) text(prompt, FIELD.width / 2, y + h - 26, 18, PALETTE.amber, 'center', '600');
    return { x, y, w, h };
  }

  // ------------------------------------------------------------ main draw

  /**
   * Paint one frame. `view` is { plane, world, screen, best, message,
   * messageUntil, now }: the flight state, the screen the game is on, and
   * the clock for the propeller and the pulsing ring.
   */
  function draw(view) {
    const { plane, world, screen, best, now } = view;
    buttons = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0e13';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

    const cam = { x: plane.x, y: Math.max(plane.y, 2.5), z: plane.z, heading: plane.heading, pitch: plane.pitch };
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(plane.bank * DEG);
    ctx.translate(-CX, -CY);
    drawSky(cam, world.state, now);
    drawTerrain(cam);
    if (cam.x < 3200 || onRunway(cam.x, cam.z)) drawRunway(cam);
    drawRings(cam, world.state, now);
    ctx.restore();

    drawCockpit(plane, world.state, now, screen);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(plane, world.state);
    if (view.message && now < view.messageUntil) {
      ctx.fillStyle = 'rgba(10,14,19,0.6)';
      const w = ctx.measureText(view.message).width + 48;
      ctx.beginPath();
      ctx.roundRect(CX - w / 2, 128, w, 44, 10);
      ctx.fill();
      text(view.message, CX, 158, 22, PALETTE.text, 'center', '700');
    }

    if (screen === SCREEN_TITLE) {
      const panel = drawPanel('SKYBOUND FLIGHT', [
        'Take off from the valley runway, thread all six rings,',
        'and bring her home — watch the fuel and mind the hills.',
        '',
        `Best score: ${best}`,
      ], '');
      drawButton('start', CX - 230, panel.y + panel.h + 24, 220, 56, 'START FLIGHT', true);
      drawButton('howto', CX + 10, panel.y + panel.h + 24, 220, 56, 'HOW TO FLY', false);
    } else if (screen === SCREEN_HOWTO) {
      const panel = drawPanel('HOW TO FLY', [
        '↑ / W — nose up      ↓ / S — nose down',
        '← → / A D — bank and turn',
        'SHIFT — throttle up      CTRL — throttle down',
        'Fly through each gold ring, then land on the runway.',
        'Land gently: a hard touchdown damages the plane.',
        'P pauses · M mutes · R restarts',
      ], '');
      drawButton('back', CX - 110, panel.y + panel.h + 24, 220, 56, 'BACK', true);
    } else if (screen === SCREEN_PAUSED) {
      const panel = drawPanel('PAUSED', ['The valley waits for you.'], '');
      drawButton('resume', CX - 230, panel.y + panel.h + 24, 220, 56, 'RESUME', true);
      drawButton('restart', CX + 10, panel.y + panel.h + 24, 220, 56, 'RESTART', false);
    } else if (screen === SCREEN_OVER) {
      const outcome = world.state.outcome;
      const title = outcome === 'landed' ? 'SORTIE COMPLETE' : outcome === 'landed-early' ? 'LANDED SAFELY' : outcome === 'off-field' ? 'OFF-FIELD LANDING' : 'CRASHED';
      const lines = [
        `Score ${world.state.score}   ·   Rings ${world.state.ringsPassed}/6`,
        outcome === 'landed'
          ? `All six rings and a gentle landing — the valley is yours.`
          : outcome === 'landed-early'
            ? `You came home early — ${6 - world.state.ringsPassed} ring(s) still waiting out there.`
            : outcome === 'off-field'
              ? `You put her down in a field — the runway was ${Math.abs(Math.round(plane.z))} m to the side.`
              : `The plane did not survive. Fuel ${Math.round(plane.fuel)}% · Damage ${Math.round(plane.damage)}%.`,
        '',
        `Best score: ${best}`,
      ];
      const panel = drawPanel(title, lines, '');
      drawButton('again', CX - 230, panel.y + panel.h + 24, 220, 56, 'FLY AGAIN', true);
      drawButton('title', CX + 10, panel.y + panel.h + 24, 220, 56, 'TITLE', false);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toLogical, buttons: () => buttons };
}
