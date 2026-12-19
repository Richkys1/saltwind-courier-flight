// Saltwind Courier — main loop and game state. The world, flight model,
// missions, renderer and instruments each live in their own module; this file
// is the conductor: read the pilot, step the aeroplane, judge the mission,
// paint the frame.

import { clamp } from './rng.js';
import { RUNWAYS } from './world.js';
import { createPlane, stepFlight } from './flight-model.js';
import { MISSIONS, createMissionState, updateMission, dropParcel, onTouchdown, targetInfo } from './missions.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  PALETTES, makeProjector, drawSky, drawTerrain,
  drawGroundObjects, drawRings, drawCloudsAndBirds, drawParcel,
} from './terrain-render.js';
import { drawAircraft, drawPlaneShadow } from './aircraft.js';
import {
  drawHud, drawDashboard, drawStartScreen, drawHelpOverlay,
  drawPauseOverlay, drawDebrief, missionCardRects, THROTTLE_TRACK,
} from './instruments.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();

const game = {
  screen: 'start',          // start | flying | paused | help | debrief
  mission: MISSIONS[0],
  state: null,
  plane: null,
  palette: PALETTES.morning,
  time: 0,
  hoverCard: -1,
  shotMode: 0,              // ?shot=1..4 poses the aeroplane for screenshots
  stallHornTimer: 0,
  refuelNoteShown: false,
};

// Weather per job: the landing mission earns its crosswind honestly.
const WEATHER = {
  rings: { gustStrength: 1.1 },
  parcel: { gustStrength: 1.6 },
  landing: { gustStrength: 3.4 },
  free: { gustStrength: 0.8 },
};

function startMission(mission) {
  game.mission = mission;
  game.state = createMissionState(mission);
  game.plane = createPlane({ ...mission.spawn, fuel: mission.fuel });
  game.palette = PALETTES[mission.timeOfDay];
  game.screen = 'flying';
  game.refuelNoteShown = false;
  audio.start();
}

// Screenshot poses (?shot=1..4): real missions, real rendering, the aeroplane
// held in a photogenic moment — ring ahead, instruments lit, strip in sight.
function poseForScreenshot(shot) {
  const poses = {
    1: { mission: MISSIONS[0], spawn: { x: 138, y: 545, alt: 202, heading: 0.33, speed: 57, throttle: 0.72, roll: -0.16, pitch: 0.05 }, score: 340, ringIndex: 0, ringsFlown: 0 },
    2: { mission: MISSIONS[1], spawn: { x: -2380, y: 2050, alt: 300, heading: -0.72, speed: 55, throttle: 0.66, roll: 0.22, pitch: 0.02 }, score: 0 },
    3: { mission: MISSIONS[0], spawn: null, score: 1240, ringIndex: 10, ringsFlown: 10 },
    4: { mission: MISSIONS[2], spawn: { x: 2280, y: -3220, alt: 240, heading: 1.02, speed: 47, throttle: 0.46, roll: -0.1, pitch: -0.04 }, score: 0 },
  };
  const pose = poses[shot] ?? poses[1];
  startMission(pose.mission);
  if (shot === 3) {
    // Final approach to Brineholm: aligned with the strip, gear down, flaps out.
    const strip = RUNWAYS[0];
    const back = 780;
    // Offset a touch right of the centreline, converging, so the strip, its
    // threshold bars and approach lights show beside the fuselage.
    game.plane = createPlane({
      x: strip.x - Math.sin(strip.heading) * back + Math.cos(strip.heading) * 118,
      y: strip.y - Math.cos(strip.heading) * back - Math.sin(strip.heading) * 118,
      alt: strip.elevation + 66, heading: strip.heading - 0.09,
      speed: 41, throttle: 0.38, pitch: -0.05, roll: -0.07,
    });
    game.plane.flaps = true;
    game.plane.gearDown = true;
  } else {
    game.plane = createPlane({ ...pose.spawn, fuel: pose.mission.fuel - 18 });
  }
  game.state.score = pose.score;
  if (pose.ringIndex !== undefined) game.state.ringIndex = pose.ringIndex;
  if (pose.ringsFlown !== undefined) game.state.ringsFlown = pose.ringsFlown;
  game.state.elapsed = 96;
  game.state.message = shot === 1 ? 'Ring 1 of 10 — thread the gold!' : '';
  game.state.messageTimer = shot === 1 ? 99 : 0;
  game.screen = 'flying';
  game.shotMode = shot;
}

// The start screen flies itself in a lazy circle over Brineholm behind the
// job cards, so the first thing a visitor sees is the game, not a menu void.
function demoFlight(dt) {
  if (!game.plane) startMission(MISSIONS[0]);
  const plane = game.plane;
  plane.heading += dt * 0.11;
  plane.roll = 0.34;
  plane.pitch = 0.03;
  plane.speed = 56;
  plane.alt = 300 + Math.sin(game.time * 0.3) * 26;
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.y += Math.cos(plane.heading) * plane.speed * dt;
  plane.propAngle += dt * 34;
  plane.throttle = 0.66;
  // Keep the demo over the home island.
  const distHome = Math.hypot(plane.x, plane.y);
  if (distHome > 1700) {
    const home = Math.atan2(-plane.x, -plane.y);
    plane.heading += clamp(((home - plane.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -dt, dt);
  }
}

const hooks = {
  onRing: (combo) => audio.ringChime(combo),
  onParcelDrop: () => audio.parcelWhistle(),
  onParcelDown: () => audio.ringChime(2),
  onTouchdown: (sink) => audio.touchdownThud(sink),
  onCrash: () => audio.crashNoise(),
  onComplete: () => audio.fanfare(),
};

function handlePressedKeys() {
  for (const key of input.takePressed()) {
    audio.start();
    if (game.screen === 'start') {
      const mission = MISSIONS.find((m) => m.key === key);
      if (mission) startMission(mission);
      if (key === 'h') game.screen = 'help';
      continue;
    }
    if (key === 'm') { audio.toggleMute(); continue; }
    if (key === 'h') { game.screen = game.screen === 'help' ? 'flying' : 'help'; continue; }
    if (key === 'p' && (game.screen === 'flying' || game.screen === 'paused')) {
      game.screen = game.screen === 'paused' ? 'flying' : 'paused';
      continue;
    }
    if (key === 'r' && game.screen !== 'start') { startMission(game.mission); continue; }
    if (key === 'escape') { game.screen = 'start'; game.plane = null; continue; }
    if (game.screen !== 'flying') continue;
    const plane = game.plane;
    if (key === 'f') plane.flaps = !plane.flaps;
    if (key === 'g' && !plane.onGround) plane.gearDown = !plane.gearDown;
    if (key === ' ') dropParcel(game.state, plane, hooks);
  }
}

function handleClicks() {
  const click = input.takeClick();
  if (!click) return;
  audio.start();
  if (game.screen === 'start') {
    const card = missionCardRects().find((c) =>
      click.x >= c.x && click.x <= c.x + c.w && click.y >= c.y && click.y <= c.y + c.h);
    if (card) startMission(card.mission);
  } else if (game.screen === 'debrief') {
    startMission(game.mission);
  }
}

function stepGame(dt) {
  const plane = game.plane;
  const controls = input.readControls();

  // Mouse wheel and the draggable quadrant both work the throttle lever.
  if (input.wheelThrottle) {
    plane.throttle = clamp(plane.throttle + input.wheelThrottle, 0, 1);
    input.wheelThrottle = 0;
  }
  if (input.throttleDrag) {
    const track = THROTTLE_TRACK;
    plane.throttle = clamp(1 - (input.pointer.y - track.y) / track.h, 0, 1);
  }

  const events = stepFlight(plane, controls, dt, WEATHER[game.mission.id]);
  for (const event of events) {
    if (event.type === 'takeoff') {
      game.state.message = 'Airborne!';
      game.state.messageTimer = 2;
    } else {
      onTouchdown(game.state, plane, event, hooks);
    }
  }

  // Parked on a strip: the ground crew tops the tank and patches the hull.
  if (plane.onGround && plane.speed < 0.6 && !plane.crashed) {
    const before = plane.fuel;
    plane.fuel = Math.min(120, plane.fuel + dt * 14);
    plane.damage = Math.max(0, plane.damage - dt * 3);
    if (before < 118 && plane.fuel >= 118 && !game.refuelNoteShown) {
      game.state.message = 'Tank full, hull patched. Clear for takeoff.';
      game.state.messageTimer = 3;
      game.refuelNoteShown = true;
    }
  }

  updateMission(game.state, plane, dt, hooks);
  if (game.state.finished && game.screen === 'flying') {
    // Let the moment land before the paperwork arrives.
    game.debriefAt = game.time + 1.6;
    game.screen = 'debrief-pending';
  }

  // Stall horn, politely insistent.
  game.stallHornTimer -= dt;
  if (plane.stalled && !plane.onGround && game.stallHornTimer <= 0) {
    audio.stallHorn();
    game.stallHornTimer = 0.55;
  }
  audio.updateEngine(plane.throttle, plane.speed, !plane.crashed);
  game.lastControls = controls;
}

function render() {
  const plane = game.plane;
  const state = game.state;
  const projector = makeProjector(plane);

  drawSky(ctx, game.palette, plane, game.time);

  // The world rolls against the bank; the aeroplane and panel stay put.
  ctx.save();
  ctx.translate(640, 360);
  ctx.rotate(-plane.roll * 0.55);
  ctx.translate(-640, -360);
  drawTerrain(ctx, game.palette, plane, projector);
  drawGroundObjects(ctx, game.palette, plane, projector, state, game.time);
  drawRings(ctx, plane, projector, state, game.time);
  drawParcel(ctx, projector, state?.parcel);
  drawPlaneShadow(ctx, plane, projector);
  drawCloudsAndBirds(ctx, game.palette, plane, projector, game.time);
  ctx.restore();

  const carrying = state?.parcel?.state === 'aboard';
  drawAircraft(ctx, plane, game.lastControls ?? { pitch: 0, roll: 0, rudder: 0 }, game.time, carrying);

  if (game.screen !== 'start') {
    drawHud(ctx, plane, state, targetInfo(state, plane), game.time);
  }
  drawDashboard(ctx, plane, game.time);

  if (game.screen === 'start') drawStartScreen(ctx, game.hoverCard);
  else if (game.screen === 'help') drawHelpOverlay(ctx);
  else if (game.screen === 'paused') drawPauseOverlay(ctx);
  else if (game.screen === 'debrief') drawDebrief(ctx, state, plane);
}

let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  game.time += dt;

  handlePressedKeys();
  handleClicks();

  if (game.screen === 'start') {
    demoFlight(dt);
    const cards = missionCardRects();
    game.hoverCard = cards.findIndex((c) =>
      input.pointer.x >= c.x && input.pointer.x <= c.x + c.w
      && input.pointer.y >= c.y && input.pointer.y <= c.y + c.h);
  } else if (game.screen === 'flying') {
    if (game.shotMode) {
      // Hold the pose; only the prop, clouds and water keep time.
      game.plane.propAngle += dt * 38;
      game.lastControls = { pitch: 0, roll: game.plane.roll * 0.6, rudder: 0 };
    } else {
      stepGame(dt);
    }
  } else if (game.screen === 'debrief-pending') {
    if (!game.shotMode) {
      // Roll out / settle while the debrief waits its turn.
      const plane = game.plane;
      if (plane.onGround && plane.speed > 0) {
        plane.speed = Math.max(0, plane.speed - dt * 6);
        plane.x += Math.sin(plane.heading) * plane.speed * dt;
        plane.y += Math.cos(plane.heading) * plane.speed * dt;
      }
    }
    if (game.time >= game.debriefAt) game.screen = 'debrief';
  }

  if (game.plane) render();
  requestAnimationFrame(frame);
}

// Boot: a ?shot=N parameter poses a screenshot; otherwise the job board.
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) {
  poseForScreenshot(clamp(parseInt(shotParam, 10) || 1, 1, 4));
} else {
  startMission(MISSIONS[0]);
  game.screen = 'start';
  game.plane.x = -900;
  game.plane.y = -1100;
  game.plane.alt = 320;
  game.plane.heading = 0.7;
}
requestAnimationFrame(frame);

// A small handle for automated playtests: read state, never write it.
window.__saltwind = {
  get screen() { return game.screen; },
  get plane() { return game.plane; },
  get state() { return game.state; },
  startMission: (index) => startMission(MISSIONS[index] ?? MISSIONS[0]),
};
