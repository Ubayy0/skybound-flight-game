// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens:
// title, how to fly, play, paused and over (landed or crashed).
//
// ?seed=N fixes the terrain, clouds and rings. ?shot=runway|flight|approach|
// landed (with &seed=N) stages that scene instead of running the loop,
// paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, COURSE, FUEL, SCORING, STEP } from './config.js';
import { createWorld, onRunway } from './world.js';
import { createPlane, isStalled } from './physics.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_HOWTO, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** How long a centre-screen message stays up, in milliseconds. */
const MESSAGE_MS = 2600;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const planeApi = createPlane();
const plane = planeApi.plane;
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, planeApi, world);
  let painted = 0;
  function paint() {
    renderer.draw({
      plane,
      world,
      screen: scene.screen,
      best: scene.best,
      message: null,
      messageUntil: 0,
      now: performance.now(),
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => renderer.toLogical(x, y));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let message = null;
  let messageUntil = 0;
  let stallWarnedAt = 0;
  let fuelWarnedAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each ring.
  function announce(text) {
    status.textContent = text;
  }

  function showMessage(text) {
    message = text;
    messageUntil = performance.now() + MESSAGE_MS;
  }

  function startGame() {
    planeApi.reset();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Flying. Throttle up with Shift, pull up with Up or W.');
    showMessage('THROTTLE UP — SHIFT · ROTATE AT 60 KT');
  }

  function finishSortie(outcome) {
    world.state.outcome = outcome;
    if (outcome === 'landed') {
      const fuelBonus = Math.round(plane.fuel * SCORING.fuelBonusPerUnit);
      const timeBonus = Math.max(0, Math.round(SCORING.timeBonusMax * (1 - world.state.elapsed / (SCORING.parSeconds * 2))));
      world.state.score += SCORING.landingBonus + fuelBonus + timeBonus;
    }
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(
      outcome === 'landed'
        ? `Sortie complete. Score ${world.state.score}. Best ${best}.`
        : outcome === 'landed-early'
          ? `Landed safely. Score ${world.state.score}. Best ${best}.`
          : outcome === 'off-field'
            ? `Forced landing in a field. Score ${world.state.score}. Best ${best}.`
            : `Crashed. Score ${world.state.score}. Best ${best}.`,
    );
  }

  /** Which menu button, if any, a click in logical coordinates hits. */
  function buttonAt(point) {
    if (!point) return null;
    for (const button of renderer.buttons()) {
      if (point.x >= button.x && point.x <= button.x + button.w && point.y >= button.y && point.y <= button.y + button.h) return button.id;
    }
    return null;
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    const button = buttonAt(click);
    if (button === 'start' || button === 'again') {
      startGame();
      return;
    }
    if (button === 'howto') {
      screen = SCREEN_HOWTO;
      return;
    }
    if (button === 'back' || button === 'title') {
      screen = SCREEN_TITLE;
      return;
    }
    if (button === 'resume') {
      screen = SCREEN_PLAY;
      return;
    }
    if (button === 'restart') {
      startGame();
      return;
    }
    if (actions & ACTION_MUTE) {
      audio.setMuted(!audio.isMuted());
      showMessage(audio.isMuted() ? 'SOUND OFF' : 'SOUND ON');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_HOWTO) screen = SCREEN_TITLE;
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
  }

  function step() {
    const ctl = input.control();
    const events = planeApi.step(ctl, STEP);
    const ringEvents = world.checkCourse(plane, plane._prevX, STEP);
    if (ringEvents & 1) {
      audio.ring();
      showMessage(`RING ${world.state.ringsPassed} OF ${COURSE.rings.length} — +${COURSE.ringPoints}`);
      announce(`Ring ${world.state.ringsPassed} of ${COURSE.rings.length}. Score ${world.state.score}.`);
    }
    if (events & 16) {
      showMessage('FUEL EMPTY — GLIDING');
      announce('Fuel empty. Gliding.');
    }
    if (events & 2) {
      audio.touchdown();
      // Where the plane ended up decides the outcome: the runway with all
      // six rings is a complete sortie, the runway early is a safe landing,
      // and anywhere else is a forced landing in the field.
      const home = onRunway(plane.x, plane.z);
      finishSortie(home && world.state.ringsPassed === COURSE.rings.length ? 'landed' : home ? 'landed-early' : 'off-field');
      return;
    }
    if (events & 4) {
      audio.crash();
      finishSortie('crashed');
      return;
    }
    if (events & 8) {
      showMessage('HARD LANDING — AIRFRAME DAMAGED');
      announce('Hard landing. Airframe damaged.');
    }
    const now = performance.now();
    if (isStalled(plane) && now - stallWarnedAt > 1200) {
      stallWarnedAt = now;
      audio.warn();
    }
    if (plane.fuel < FUEL.lowAt && plane.fuel > 0 && now - fuelWarnedAt > 2000) {
      fuelWarnedAt = now;
      audio.warn();
    }
    audio.update(plane);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw({ plane, world, screen, best, message, messageUntil, now });
  }

  // Leaving the tab pauses a running game rather than letting it fly unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A peek at the live state for automated play-testing (read-only).
  window.__skybound = { plane, world, get screen() { return screen; } };

  announce('Skybound Flight. Press Space or click Start Flight.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
