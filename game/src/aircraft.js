// The courier aeroplane herself, drawn from just behind and above: cream
// fuselage, teal wings, orange cheatline, registration SW-07, a prop disc
// that blurs with throttle and control surfaces that answer the stick.

import { clamp } from './rng.js';
import { terrainHeight } from './world.js';

export const PLANE_SCREEN = { x: 640, y: 428 };

// Shadow on the ground below — the oldest altimeter there is.
export function drawPlaneShadow(ctx, plane, projector) {
  const ground = Math.max(0, terrainHeight(plane.x, plane.y));
  const heightAbove = plane.alt - ground;
  if (heightAbove > 420) return;
  const p = projector.project(plane.x, plane.y, ground + 0.5);
  if (!p) return;
  const w = clamp(p.scale * 15, 8, 210);
  ctx.fillStyle = `rgba(20,34,30,${clamp(0.42 - heightAbove / 1100, 0.05, 0.42)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawAircraft(ctx, plane, controls, time, carryingParcel) {
  const { x: cx, y: cy } = PLANE_SCREEN;
  const bob = Math.sin(time * 2.1) * 2.2;
  const pitchLift = plane.pitch * 46;

  ctx.save();
  ctx.translate(cx, cy + bob - pitchLift * 0.35);
  ctx.rotate(plane.roll * 0.82);

  // Exhaust puffs trail off when she is working hard.
  if (plane.throttle > 0.55 && !plane.onGround) {
    for (let puff = 0; puff < 4; puff++) {
      const t = (time * 2.4 + puff / 4) % 1;
      ctx.fillStyle = `rgba(240,240,238,${0.16 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(26 + t * 60, 26 + t * 90, 5 + t * 15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Wingtip vortices when the wing is loaded or letting go.
  if (plane.gForce > 1.45 || plane.stalled) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 196, -6);
      ctx.quadraticCurveTo(side * 214, 46, side * 188, 96);
      ctx.stroke();
    }
  }

  const wing = (side) => {
    // Main wing with aileron deflection from roll input, flap droop inboard.
    const tipY = -2 - Math.abs(plane.roll) * 6; // swept back, slight dihedral
    const aileron = controls.roll * side * 9;
    const flapDroop = plane.flaps ? 13 : 0;
    const gradient = ctx.createLinearGradient(0, -30, 0, 34);
    gradient.addColorStop(0, '#1f7a7d');
    gradient.addColorStop(0.55, '#2b989b');
    gradient.addColorStop(1, '#176365');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(side * 28, -26);
    ctx.lineTo(side * 198, tipY);
    ctx.quadraticCurveTo(side * 210, tipY + 8, side * 196, tipY + 20);
    ctx.lineTo(side * 118, 20 + aileron);
    ctx.lineTo(side * 62, 26 + flapDroop);
    ctx.lineTo(side * 26, 24);
    ctx.closePath();
    ctx.fill();
    // Cream tip and a navigation lamp: red left, green right, as it should be.
    ctx.fillStyle = '#f4ead2';
    ctx.beginPath();
    ctx.moveTo(side * 168, tipY + 2);
    ctx.lineTo(side * 198, tipY);
    ctx.quadraticCurveTo(side * 210, tipY + 8, side * 196, tipY + 20);
    ctx.lineTo(side * 168, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = side < 0 ? '#ff4a3c' : '#37e08a';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(side * 202, tipY + 9, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Registration under the right wing.
    if (side > 0) {
      ctx.fillStyle = 'rgba(244,234,210,0.92)';
      ctx.font = '700 17px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('SW-07', 128, 8);
    }
  };
  wing(-1);
  wing(1);

  // Tailplane and fin, elevator and rudder answering the controls.
  const elevator = controls.pitch * 8;
  ctx.fillStyle = '#1f7a7d';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 12, 86);
    ctx.lineTo(side * 80, 76);
    ctx.lineTo(side * 76, 94 + elevator);
    ctx.lineTo(side * 12, 102);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#e8641e';
  ctx.beginPath();
  ctx.moveTo(-4, 100);
  ctx.quadraticCurveTo(-6, 48, 2, 34);
  ctx.quadraticCurveTo(14, 52, 12 + controls.rudder * 7, 100);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4ead2';
  ctx.font = '700 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('SW', 4, 78);

  // Fuselage: a tapered body seen from behind-above, nose away from us.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#d9c9a4');
  body.addColorStop(0.5, '#f7efda');
  body.addColorStop(1, '#cbb98f');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -98);                                    // spinner, far ahead
  ctx.quadraticCurveTo(34, -76, 37, -30);                // cowling to cabin
  ctx.quadraticCurveTo(38, 26, 19, 82);                  // tapering tail cone
  ctx.quadraticCurveTo(9, 104, 0, 106);
  ctx.quadraticCurveTo(-9, 104, -19, 82);
  ctx.quadraticCurveTo(-38, 26, -37, -30);
  ctx.quadraticCurveTo(-34, -76, 0, -98);
  ctx.fill();
  // Orange cheatline along the spine.
  ctx.fillStyle = '#e8641e';
  ctx.beginPath();
  ctx.moveTo(0, -92);
  ctx.quadraticCurveTo(7, -34, 5, 52);
  ctx.quadraticCurveTo(3, 88, 0, 102);
  ctx.quadraticCurveTo(-3, 88, -5, 52);
  ctx.quadraticCurveTo(-7, -34, 0, -92);
  ctx.fill();

  // Canopy glass with sky in it, and the pilot's headset silhouette.
  const glass = ctx.createLinearGradient(0, -78, 0, -6);
  glass.addColorStop(0, '#bfe6f4');
  glass.addColorStop(0.6, '#5d93ad');
  glass.addColorStop(1, '#33566b');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -36, 23, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-9, -54, 6, 15, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(43,36,28,0.9)';
  ctx.beginPath();
  ctx.arc(0, -24, 9.5, 0, Math.PI * 2);                  // head
  ctx.fill();
  ctx.fillRect(-11, -30, 22, 5);                          // headset band

  // Propeller: a translucent disc plus two blurred blades at the nose.
  const propRadius = 64;
  ctx.fillStyle = `rgba(230,238,240,${0.1 + plane.throttle * 0.13})`;
  ctx.beginPath();
  ctx.ellipse(0, -96, propRadius, propRadius * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(70,58,44,${0.55 - plane.throttle * 0.3})`;
  ctx.lineWidth = 6;
  for (let blade = 0; blade < 2; blade++) {
    const a = plane.propAngle + blade * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * -propRadius, -96 + Math.sin(a) * -propRadius * 0.36);
    ctx.lineTo(Math.cos(a) * propRadius, -96 + Math.sin(a) * propRadius * 0.36);
    ctx.stroke();
  }
  ctx.fillStyle = '#e8641e';
  ctx.beginPath();
  ctx.ellipse(0, -96, 8, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Landing gear: legs and spatted wheels when down, doors when up.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#4c4438';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(side * 30, 18);
      ctx.lineTo(side * 52, 62);
      ctx.stroke();
      ctx.fillStyle = '#2e2a24';
      ctx.beginPath();
      ctx.ellipse(side * 54, 72, 10, 16, side * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4ead2';
      ctx.beginPath();
      ctx.ellipse(side * 54, 72, 4, 7, side * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The mail crate slung under the belly on Parcel Drop.
  if (carryingParcel) {
    ctx.fillStyle = '#a9743c';
    ctx.fillRect(-19, 34, 38, 27);
    ctx.strokeStyle = '#6e4a22';
    ctx.lineWidth = 2;
    ctx.strokeRect(-19, 34, 38, 27);
    ctx.beginPath();
    ctx.moveTo(-19, 34); ctx.lineTo(19, 61);
    ctx.moveTo(19, 34); ctx.lineTo(-19, 61);
    ctx.stroke();
    ctx.fillStyle = '#f6ead2';
    ctx.font = '700 9px Georgia, serif';
    ctx.fillText('MAIL', 0, 50);
  }

  ctx.restore();
}
