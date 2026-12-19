// Four ways to earn a living over the Saltwind islands. Each mission owns its
// objective text, its scoring and its idea of "done"; the flight model and the
// renderer stay ignorant of all of it.

import { RING_COURSE, RING_RADIUS, PARCEL_DROP, RUNWAYS, terrainHeight } from './world.js';
import { headingErrorTo } from './flight-model.js';
import { clamp } from './rng.js';

export const MISSIONS = [
  {
    id: 'rings', key: '1', title: 'Ring Run',
    blurb: 'Thread ten golden rings between the islands. Chain them quickly for combo points, mind the stall in the climbs.',
    timeLimit: 300, fuel: 120,
    spawn: { x: -60, y: -150, alt: 230, heading: 0.18, speed: 56, throttle: 0.68 },
    timeOfDay: 'morning',
  },
  {
    id: 'parcel', key: '2', title: 'Parcel Drop',
    blurb: 'Carry the mail crate to Ternwick, drop it in the painted circle by the jetty, then land on the short strip.',
    timeLimit: 360, fuel: 95,
    spawn: { x: 120, y: -520, alt: 260, heading: -0.35, speed: 54, throttle: 0.66 },
    timeOfDay: 'midday',
  },
  {
    id: 'landing', key: '3', title: 'Short-Strip Landing',
    blurb: 'Dusk, a gusting crosswind and 520 metres of Copper Cay gravel. Grease it on, stop before the salt piles.',
    timeLimit: 240, fuel: 55,
    spawn: { x: 1980, y: -3480, alt: 330, heading: 0.86, speed: 50, throttle: 0.5 },
    timeOfDay: 'dusk',
  },
  {
    id: 'free', key: '4', title: 'Free Flight',
    blurb: 'No clock, no cargo. Rings and landings still score; the islands are yours until the tank runs dry.',
    timeLimit: Infinity, fuel: 120,
    spawn: { x: -700, y: -900, alt: 380, heading: 0.5, speed: 58, throttle: 0.64 },
    timeOfDay: 'midday',
  },
];

export function createMissionState(mission) {
  return {
    mission,
    score: 0,
    elapsed: 0,
    finished: false,
    outcome: null,           // {headline, detail}
    ringIndex: mission.id === 'rings' ? 0 : -1,
    ringsFlown: 0,
    combo: 0,
    comboTimer: 0,
    parcel: mission.id === 'parcel' ? { state: 'aboard', x: 0, y: 0, alt: 0, vx: 0, vy: 0, vAlt: 0, score: 0 } : null,
    landedRunway: null,
    message: '',
    messageTimer: 0,
  };
}

export function objectiveText(state, plane) {
  const { mission } = state;
  if (state.finished) return state.outcome.headline;
  if (mission.id === 'rings') {
    return state.ringIndex < RING_COURSE.length
      ? `Ring ${state.ringIndex + 1} of ${RING_COURSE.length} — follow the gold needle`
      : 'Course clear — land anywhere to bank the score';
  }
  if (mission.id === 'parcel') {
    if (state.parcel.state === 'aboard') return 'Fly to Ternwick, drop the crate (Space) in the painted circle';
    if (state.parcel.state === 'falling') return 'Crate away… watch where it lands';
    return 'Now land on the Ternwick short strip';
  }
  if (mission.id === 'landing') return 'Land on the Copper Cay strip and stop. Short, gusty, dusk.';
  return plane.onGround ? 'On the ground — refuel happens automatically at a strip' : 'Free flight — rings and landings score';
}

// The point the guide needle and minimap should care about right now.
export function currentTarget(state) {
  if (state.mission.id === 'rings' && state.ringIndex < RING_COURSE.length) {
    const ring = RING_COURSE[state.ringIndex];
    return { ...ring, label: `RING ${state.ringIndex + 1}` };
  }
  if (state.mission.id === 'parcel' && state.parcel.state === 'aboard') {
    return { x: PARCEL_DROP.x, y: PARCEL_DROP.y, alt: 160, label: 'DROP ZONE' };
  }
  if (state.mission.id === 'parcel') {
    const strip = RUNWAYS.find((r) => r.id === 'ternwick');
    return { x: strip.x, y: strip.y, alt: strip.elevation, label: 'TERNWICK STRIP' };
  }
  if (state.mission.id === 'landing') {
    const strip = RUNWAYS.find((r) => r.id === 'copper');
    return { x: strip.x, y: strip.y, alt: strip.elevation, label: 'COPPER CAY' };
  }
  return null;
}

function say(state, message, seconds = 3.2) {
  state.message = message;
  state.messageTimer = seconds;
}

// Per-frame mission logic. `hooks` lets main.js play sounds and flash text
// without missions.js knowing about audio or canvas.
export function updateMission(state, plane, dt, hooks) {
  if (state.finished) return;
  state.elapsed += dt;
  state.messageTimer = Math.max(0, state.messageTimer - dt);
  state.comboTimer = Math.max(0, state.comboTimer - dt);
  if (state.comboTimer === 0) state.combo = 0;

  if (state.elapsed > state.mission.timeLimit) {
    finish(state, 'Out of daylight', 'The courier office closes at dusk. The score stands as flown.');
    return;
  }

  // Rings score in every mission, but only Ring Run has an order to keep.
  const candidates = state.mission.id === 'rings'
    ? (state.ringIndex < RING_COURSE.length ? [state.ringIndex] : [])
    : RING_COURSE.map((_, i) => i).filter((i) => !state.freeRings?.has(i));
  for (const i of candidates) {
    const ring = RING_COURSE[i];
    const dist = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.alt - ring.alt);
    if (dist < RING_RADIUS && !plane.onGround) {
      state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
      state.comboTimer = 14;
      const points = 100 + (state.combo - 1) * 40;
      state.score += points;
      state.ringsFlown += 1;
      if (state.mission.id === 'rings') state.ringIndex += 1;
      else (state.freeRings ??= new Set()).add(i);
      say(state, `Ring! +${points}${state.combo > 1 ? `  (combo ×${state.combo})` : ''}`);
      hooks.onRing(state.combo);
      if (state.mission.id === 'rings' && state.ringIndex >= RING_COURSE.length) {
        const timeBonus = Math.max(0, Math.round((state.mission.timeLimit - state.elapsed) * 2));
        state.score += timeBonus;
        finish(state, 'Ring Run complete!', `All ten rings threaded. Time bonus +${timeBonus}.`);
        hooks.onComplete();
      }
      break;
    }
  }

  // The parcel, once dropped, is just a crate with opinions about gravity.
  const parcel = state.parcel;
  if (parcel?.state === 'falling') {
    parcel.vAlt -= 9.81 * dt;
    parcel.x += parcel.vx * dt;
    parcel.y += parcel.vy * dt;
    parcel.alt += parcel.vAlt * dt;
    const ground = Math.max(0, terrainHeight(parcel.x, parcel.y));
    if (parcel.alt <= ground + 1) {
      parcel.alt = ground + 1;
      parcel.state = 'down';
      const miss = Math.hypot(parcel.x - PARCEL_DROP.x, parcel.y - PARCEL_DROP.y);
      parcel.score = miss <= PARCEL_DROP.radius
        ? Math.round(500 - (miss / PARCEL_DROP.radius) * 320)
        : Math.max(0, Math.round(180 - miss * 0.4));
      state.score += parcel.score;
      say(state, miss <= PARCEL_DROP.radius
        ? `Crate in the circle, ${Math.round(miss)} m from centre! +${parcel.score}`
        : `Crate down ${Math.round(miss)} m from the circle. +${parcel.score}`, 4.5);
      hooks.onParcelDown(parcel.score);
    }
  }

  // Running dry far from a strip ends the working day.
  if (plane.fuel <= 0 && plane.onGround && plane.speed < 1) {
    finish(state, 'Tank dry', 'You are parked wherever the engine quit. The score stands.');
  }
}

export function dropParcel(state, plane, hooks) {
  const parcel = state.parcel;
  if (!parcel || parcel.state !== 'aboard' || plane.onGround) return false;
  parcel.state = 'falling';
  parcel.x = plane.x; parcel.y = plane.y; parcel.alt = plane.alt - 3;
  parcel.vx = Math.sin(plane.heading) * plane.speed * 0.92 + plane.windX;
  parcel.vy = Math.cos(plane.heading) * plane.speed * 0.92 + plane.windY;
  parcel.vAlt = plane.verticalSpeed;
  say(state, 'Crate away!');
  hooks.onParcelDrop();
  return true;
}

// Touchdowns are where missions are won: quality, strip and stopping all pay.
export function onTouchdown(state, plane, event, hooks) {
  const sink = event.sinkRate ?? 0;
  if (event.type === 'crash') {
    finish(state, 'Wrecked', event.reason);
    hooks.onCrash();
    return;
  }
  if (event.type === 'roughLanding') {
    state.score += 40;
    say(state, 'Rough-field arrival. The airframe complains, +40', 4);
    return;
  }
  if (event.type === 'bellyLanding') {
    state.score += 60;
    say(state, 'Belly landing — gear was up! +60, and a repair bill', 4);
    if (state.mission.id === 'landing' || state.mission.id === 'parcel') {
      finish(state, 'Down, but bent', 'You landed gear-up. The strip is yours; the propeller is not.');
    }
    return;
  }
  const qualityPoints = { greased: 400, firm: 260, hard: 140, heavy: 60 }[event.quality] ?? 100;
  const shortBonus = event.runway.short ? 150 : 0;
  const centreBonus = Math.round(clamp(60 - Math.abs(event.across) * 3, 0, 60));
  const total = qualityPoints + shortBonus + centreBonus;
  state.score += total;
  state.landedRunway = event.runway;
  const label = { greased: 'Greased it!', firm: 'Firm and tidy.', hard: 'Hard arrival.', heavy: 'Heavy — check the gear.' }[event.quality];
  say(state, `${label} ${event.runway.island} +${total}`, 4.5);
  hooks.onTouchdown(sink);

  if (state.mission.id === 'landing' && event.runway.id === 'copper') {
    finish(state, 'Copper Cay, conquered', `${label} Sink ${sink.toFixed(1)} m/s on a 560 m strip at dusk.`);
    hooks.onComplete();
  } else if (state.mission.id === 'parcel' && event.runway.id === 'ternwick' && state.parcel.state === 'down') {
    finish(state, 'Delivery complete', `Crate delivered, aeroplane parked at Ternwick. ${label}`);
    hooks.onComplete();
  } else if (state.mission.id === 'rings' && state.ringIndex >= RING_COURSE.length) {
    finish(state, 'Home again', 'Course flown and aeroplane returned in one piece.');
    hooks.onComplete();
  }
}

function finish(state, headline, detail) {
  state.finished = true;
  state.outcome = { headline, detail };
}

// Distance/needle helpers for the HUD.
export function targetInfo(state, plane) {
  const target = currentTarget(state);
  if (!target) return null;
  return {
    ...target,
    distance: Math.hypot(target.x - plane.x, target.y - plane.y),
    error: headingErrorTo(plane, target.x, target.y),
  };
}
