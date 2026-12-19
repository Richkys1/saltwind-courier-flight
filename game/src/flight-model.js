// The aeroplane: a forgiving little courier monoplane, but honest about the
// things that bite — stall speed, sink in a bank, fuel burn at full throttle,
// and what a hard arrival does to the undercarriage.

import { clamp, angleDelta } from './rng.js';
import { terrainHeight, runwayUnder } from './world.js';

export const PLANE_LIMITS = {
  stallSpeed: 27,        // m/s, clean
  stallSpeedFlaps: 21,   // m/s, flaps down
  maxSpeed: 96,
  ceiling: 2400,
  tankLitres: 120,
};

export function createPlane(spawn) {
  return {
    x: spawn.x, y: spawn.y, alt: spawn.alt,
    heading: spawn.heading, pitch: spawn.pitch ?? 0, roll: spawn.roll ?? 0,
    speed: spawn.speed ?? 52,
    verticalSpeed: 0,
    throttle: spawn.throttle ?? 0.62,
    flaps: false, gearDown: true, brakes: false,
    fuel: spawn.fuel ?? PLANE_LIMITS.tankLitres,
    damage: 0,              // 0 sound .. 100 wrecked
    stalled: false, onGround: false, crashed: false,
    propAngle: 0, gForce: 1,
    windX: 1.9, windY: -0.8, // a steady salt breeze out of the north-west
    gustPhase: 0,
  };
}

export function stallSpeedOf(plane) {
  const base = plane.flaps ? PLANE_LIMITS.stallSpeedFlaps : PLANE_LIMITS.stallSpeed;
  // A banked wing carries more load, so it stalls sooner. This is the lesson
  // every ring course teaches the hard way.
  return base * Math.sqrt(1 / Math.max(0.35, Math.cos(plane.roll)));
}

// Advance the flight model one step. `controls` carries pilot intent in
// -1..1 ranges; returns events the game layer reacts to (touchdown, scrape…).
export function stepFlight(plane, controls, dt, weather) {
  const events = [];
  if (plane.crashed) return events;
  plane.propAngle += dt * (6 + plane.throttle * 46);
  plane.gustPhase += dt;

  // Throttle lever moves at a human pace, not a teleport.
  plane.throttle = clamp(plane.throttle + controls.throttleRate * dt * 0.55, 0, 1);
  if (plane.fuel <= 0) plane.throttle = Math.min(plane.throttle, 0); // engine starved
  plane.brakes = controls.brakes;

  if (plane.onGround) {
    stepGroundRoll(plane, controls, dt, events);
    return events;
  }

  // --- attitude -----------------------------------------------------------
  const authority = clamp(plane.speed / 46, 0.25, 1.25);
  plane.pitch = clamp(plane.pitch + controls.pitch * dt * 0.62 * authority, -0.62, 0.55);
  plane.roll = clamp(plane.roll + controls.roll * dt * 1.7 * authority, -1.15, 1.15);
  if (Math.abs(controls.roll) < 0.05) plane.roll -= plane.roll * dt * 0.55; // dihedral settles her
  plane.pitch -= plane.pitch * dt * 0.12;

  // --- energy: thrust against drag and gravity ----------------------------
  const drag = 0.0016 * plane.speed * plane.speed
    + (plane.gearDown ? 1.15 : 0)
    + (plane.flaps ? 1.7 : 0)
    + Math.abs(plane.roll) * 1.1;
  const thrust = plane.throttle * 15.5;
  plane.speed = clamp(
    plane.speed + (thrust - drag - 9.81 * Math.sin(plane.pitch)) * dt,
    6, PLANE_LIMITS.maxSpeed,
  );

  // --- lift, stall, turn ----------------------------------------------------
  const stall = stallSpeedOf(plane);
  plane.stalled = plane.speed < stall;
  const liftRatio = clamp(plane.speed / stall, 0, 1.35);
  let sink = plane.stalled ? (stall - plane.speed) * 0.85 + 3.5 : 0;
  if (plane.flaps) sink -= 0.8;
  plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed * Math.min(1, liftRatio) - sink;
  plane.gForce = 1 / Math.max(0.35, Math.cos(plane.roll)) * liftRatio;

  const turnRate = (9.81 * Math.tan(plane.roll)) / Math.max(18, plane.speed);
  plane.heading += (turnRate + controls.rudder * 0.16 * authority) * dt;
  if (plane.stalled) {
    // Nose drops, a wing lets go: recover by unloading, not by pulling.
    plane.pitch = Math.max(-0.5, plane.pitch - dt * 0.5);
    plane.roll += Math.sin(plane.gustPhase * 2.7) * dt * 0.35;
  }

  // --- move through the air mass, wind and gusts included -------------------
  const gust = weather.gustStrength * Math.sin(plane.gustPhase * 0.9)
    + weather.gustStrength * 0.5 * Math.sin(plane.gustPhase * 2.3 + 1.7);
  const dirX = Math.sin(plane.heading), dirY = Math.cos(plane.heading);
  plane.x += (dirX * plane.speed + plane.windX + gust) * dt;
  plane.y += (dirY * plane.speed + plane.windY + gust * 0.6) * dt;
  plane.alt = Math.min(PLANE_LIMITS.ceiling, plane.alt + plane.verticalSpeed * dt);

  // Fuel: full throttle drinks, a throttled-back cruise sips. Plan accordingly.
  plane.fuel = Math.max(0, plane.fuel - dt * (0.22 + plane.throttle * plane.throttle * 1.5));

  // --- meeting the ground ---------------------------------------------------
  const ground = Math.max(0, terrainHeight(plane.x, plane.y));
  if (plane.alt <= ground + 2.2) {
    plane.alt = ground + 2.2;
    judgeTouchdown(plane, ground, events);
  }
  return events;
}

function judgeTouchdown(plane, ground, events) {
  const spot = runwayUnder(plane.x, plane.y, plane.heading);
  const sinkRate = -plane.verticalSpeed;
  const banked = Math.abs(plane.roll) > 0.32;
  if (ground <= 0.5) {
    plane.crashed = true;
    events.push({ type: 'crash', reason: 'You ditched in the sea. The salt got the mail.' });
    return;
  }
  if (!spot || spot.align < 0.86) {
    if (sinkRate < 3.2 && plane.speed < 44 && !banked) {
      // A rough-field arrival you can walk away from — barely.
      plane.damage = Math.min(100, plane.damage + 26);
      plane.onGround = true;
      events.push({ type: 'roughLanding', runway: null, sinkRate });
    } else {
      plane.crashed = true;
      events.push({ type: 'crash', reason: 'That was terrain, not a runway.' });
    }
    return;
  }
  if (!plane.gearDown) {
    plane.damage = Math.min(100, plane.damage + 45);
    plane.onGround = true;
    events.push({ type: 'bellyLanding', runway: spot.runway, sinkRate });
    return;
  }
  if (sinkRate > 7.5 || banked) {
    plane.crashed = true;
    events.push({ type: 'crash', reason: banked ? 'A wingtip dug in on touchdown.' : 'You arrived like a dropped piano.' });
    return;
  }
  plane.onGround = true;
  const quality = sinkRate < 1.1 ? 'greased' : sinkRate < 2.6 ? 'firm' : sinkRate < 4.6 ? 'hard' : 'heavy';
  if (quality === 'hard') plane.damage = Math.min(100, plane.damage + 8);
  if (quality === 'heavy') plane.damage = Math.min(100, plane.damage + 20);
  events.push({ type: 'touchdown', runway: spot.runway, sinkRate, quality, along: spot.along, across: spot.across });
}

function stepGroundRoll(plane, controls, dt, events) {
  plane.roll -= plane.roll * dt * 6;
  plane.pitch -= plane.pitch * dt * 6;
  const accel = plane.throttle * 9 - (plane.brakes ? 7.5 : 0.7) - plane.speed * 0.045;
  plane.speed = Math.max(0, plane.speed + accel * dt);
  plane.heading += controls.rudder * dt * clamp(plane.speed / 22, 0, 1) * 0.5;
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.y += Math.cos(plane.heading) * plane.speed * dt;
  plane.alt = Math.max(0, terrainHeight(plane.x, plane.y)) + 2.2;
  plane.verticalSpeed = 0;
  plane.fuel = Math.max(0, plane.fuel - dt * (0.1 + plane.throttle * 0.5));
  // Rotate: enough speed and a pull on the stick and she flies again.
  if (plane.speed > stallSpeedOf(plane) * 1.08 && controls.pitch > 0.25) {
    plane.onGround = false;
    plane.pitch = 0.16;
    plane.verticalSpeed = 2.5;
    events.push({ type: 'takeoff' });
  }
}

// Heading error to a target point, for the guide needle and mission logic.
export function bearingTo(plane, x, y) {
  return Math.atan2(x - plane.x, y - plane.y);
}
export const headingErrorTo = (plane, x, y) => angleDelta(plane.heading, bearingTo(plane, x, y));
