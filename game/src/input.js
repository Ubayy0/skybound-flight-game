// Keyboard and pointer input for Skybound Flight. Held keys steer the plane
// (pitch, bank, throttle); one-shot presses (start, pause, mute, restart)
// are queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. Mouse clicks are reported in
// the game's logical 1280x720 coordinates, so menu buttons can be hit.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;

const PITCH_UP = new Set(['ArrowUp', 'KeyW']);
const PITCH_DOWN = new Set(['ArrowDown', 'KeyS']);
const BANK_LEFT = new Set(['ArrowLeft', 'KeyA']);
const BANK_RIGHT = new Set(['ArrowRight', 'KeyD']);
const THROTTLE_UP = new Set(['ShiftLeft', 'ShiftRight', 'PageUp']);
const THROTTLE_DOWN = new Set(['ControlLeft', 'ControlRight', 'PageDown']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const RESTART = new Set(['KeyR']);

/**
 * `toLogical` turns a pointer event's client coordinates into the game's
 * logical coordinates; the renderer owns the scale, so it supplies it.
 */
export function createInput(canvas, toLogical) {
  const held = new Set();
  let actions = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if ([...PITCH_UP, ...PITCH_DOWN, ...BANK_LEFT, ...BANK_RIGHT, ...THROTTLE_UP, ...THROTTLE_DOWN].includes(event.code)) event.preventDefault();
      return;
    }
    held.add(event.code);
    if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
    else if (PAUSE.has(event.code)) actions |= ACTION_PAUSE;
    else if (MUTE.has(event.code)) actions |= ACTION_MUTE;
    else if (RESTART.has(event.code)) actions |= ACTION_RESTART;
    if (PITCH_UP.has(event.code) || PITCH_DOWN.has(event.code) || BANK_LEFT.has(event.code) || BANK_RIGHT.has(event.code) || THROTTLE_UP.has(event.code) || THROTTLE_DOWN.has(event.code) || CONFIRM.has(event.code) || PAUSE.has(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('pointerdown', (event) => {
    click = toLogical(event.clientX, event.clientY);
    actions |= ACTION_CONFIRM;
  });

  const has = (set) => {
    for (const code of set) if (held.has(code)) return true;
    return false;
  };

  return {
    /** Pitch -1..1 (up positive), bank -1..1 (right positive), throttle -1..1. */
    control() {
      const pitch = (has(PITCH_UP) ? 1 : 0) - (has(PITCH_DOWN) ? 1 : 0);
      const bank = (has(BANK_RIGHT) ? 1 : 0) - (has(BANK_LEFT) ? 1 : 0);
      const throttle = (has(THROTTLE_UP) ? 1 : 0) - (has(THROTTLE_DOWN) ? 1 : 0);
      return { pitch, bank, throttle };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last click in logical coordinates, or null; consumed on read. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
