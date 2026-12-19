// Keyboard and mouse, translated into pilot intent. The flight model never
// sees a key code; it sees pitch/roll/rudder/throttle in plain ranges.

import { clamp } from './rng.js';

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    keys,
    mouseSteer: { active: false, pitch: 0, roll: 0 },
    throttleDrag: false,
    pressed: [],          // one-shot actions queued since last frame
    pointer: { x: 0, y: 0, down: false },
    clicked: null,        // {x, y} in canvas coordinates, consumed by the UI
  };

  const toCanvas = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (!keys.has(key)) input.pressed.push(key);
    keys.add(key);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    const point = toCanvas(event);
    input.pointer = { ...point, down: true };
    input.clicked = point;
    // The throttle quadrant lives at the right end of the instrument panel.
    if (point.x > 1136 && point.y > 596) input.throttleDrag = true;
    else input.mouseSteer.active = true;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const point = toCanvas(event);
    input.pointer.x = point.x;
    input.pointer.y = point.y;
    if (input.mouseSteer.active) {
      // Drag away from screen centre to bank and pitch, like hauling a stick.
      input.mouseSteer.roll = clamp((point.x - 640) / 330, -1, 1);
      input.mouseSteer.pitch = clamp((430 - point.y) / 300, -1, 1);
    }
  });
  const release = () => {
    input.pointer.down = false;
    input.mouseSteer.active = false;
    input.mouseSteer.pitch = 0;
    input.mouseSteer.roll = 0;
    input.throttleDrag = false;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    input.wheelThrottle = (input.wheelThrottle ?? 0) - Math.sign(event.deltaY) * 0.07;
  }, { passive: false });

  // Fold the current key/mouse state into one controls object per frame.
  input.readControls = () => {
    const held = (...names) => names.some((name) => keys.has(name));
    let pitch = 0, roll = 0, rudder = 0, throttleRate = 0;
    if (held('arrowup', 'i')) pitch -= 1;        // push: nose down
    if (held('arrowdown', 'k')) pitch += 1;      // pull: nose up, as in a real stick
    if (held('arrowleft', 'j')) roll -= 1;
    if (held('arrowright', 'l')) roll += 1;
    if (held('a')) rudder -= 1;
    if (held('d')) rudder += 1;
    if (held('w', 'shift')) throttleRate += 1;
    if (held('s', 'control')) throttleRate -= 1;
    if (input.mouseSteer.active) {
      pitch += input.mouseSteer.pitch;
      roll += input.mouseSteer.roll;
    }
    return {
      pitch: clamp(pitch, -1, 1),
      roll: clamp(roll, -1, 1),
      rudder,
      throttleRate,
      brakes: held('b'),
    };
  };

  input.takePressed = () => input.pressed.splice(0, input.pressed.length);
  input.takeClick = () => {
    const click = input.clicked;
    input.clicked = null;
    return click;
  };
  return input;
}

export const CONTROL_HELP = [
  ['↑ / ↓  or drag mouse', 'pitch (pull ↓ to climb, like a stick)'],
  ['← / →  or drag mouse', 'bank and turn'],
  ['A / D', 'rudder (taxi steering on the ground)'],
  ['W / S, mouse wheel', 'throttle up / down'],
  ['F', 'flaps — slower stall, more drag'],
  ['G', 'landing gear up / down'],
  ['B (hold)', 'wheel brakes'],
  ['Space', 'drop the parcel (Parcel Drop)'],
  ['P', 'pause        H  help        M  mute'],
  ['R', 'restart the mission'],
  ['1 – 4', 'choose a mission from the start screen'],
];
