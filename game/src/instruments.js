// Cockpit furniture: the lit instrument panel along the bottom, the big HUD
// readouts across the top, a chart of the islands, and the paper screens
// (start, help, pause, debrief) pinned over the view.

import { clamp, headingDegrees, metresToFeet, msToKnots } from './rng.js';
import { WORLD, RUNWAYS, RING_COURSE, terrainHeight } from './world.js';
import { PLANE_LIMITS, stallSpeedOf } from './flight-model.js';
import { MISSIONS, objectiveText } from './missions.js';
import { CONTROL_HELP } from './input.js';

const INK = '#f6ead2';
const AMBER = '#ffc46a';

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

export function drawHud(ctx, plane, state, target, time) {
  // Top strip: altitude, speed, heading in figures nobody can misread.
  ctx.fillStyle = 'rgba(10,22,34,0.86)';
  panel(ctx, 18, 14, 560, 74);
  ctx.fill();
  ctx.strokeStyle = 'rgba(246,234,210,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const readout = (x, label, value, unit) => {
    ctx.fillStyle = 'rgba(246,234,210,0.72)';
    ctx.font = '700 13px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x, 38);
    ctx.fillStyle = INK;
    ctx.font = '700 38px Georgia, serif';
    ctx.fillText(value, x, 76);
    const width = ctx.measureText(value).width;
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = AMBER;
    ctx.fillText(unit, x + width + 6, 76);
  };
  readout(38, 'ALTITUDE', String(metresToFeet(Math.max(0, plane.alt))), 'ft');
  readout(238, 'AIRSPEED', String(msToKnots(plane.speed)), 'kt');
  readout(418, 'HEADING', String(headingDegrees(plane.heading)).padStart(3, '0') + '°', '');

  // Score, clock and combo on the right of the strip.
  ctx.fillStyle = 'rgba(10,22,34,0.86)';
  panel(ctx, 884, 14, 378, 74);
  ctx.fill();
  ctx.strokeStyle = 'rgba(246,234,210,0.35)';
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(246,234,210,0.72)';
  ctx.font = '700 13px Georgia, serif';
  ctx.fillText('SCORE', 904, 38);
  ctx.fillText(state.mission.timeLimit === Infinity ? 'ELAPSED' : 'DAYLIGHT LEFT', 1064, 38);
  ctx.fillStyle = INK;
  ctx.font = '700 34px Georgia, serif';
  ctx.fillText(String(state.score), 904, 74);
  const clock = state.mission.timeLimit === Infinity
    ? state.elapsed : Math.max(0, state.mission.timeLimit - state.elapsed);
  const mm = Math.floor(clock / 60), ss = Math.floor(clock % 60);
  ctx.fillStyle = clock < 30 && state.mission.timeLimit !== Infinity ? '#ff8a6a' : INK;
  ctx.fillText(`${mm}:${String(ss).padStart(2, '0')}`, 1064, 74);
  if (state.combo > 1) {
    ctx.fillStyle = AMBER;
    ctx.font = '700 20px Georgia, serif';
    ctx.fillText(`COMBO ×${state.combo}`, 1190, 74);
  }

  // Mission card, top-left under the strip.
  ctx.fillStyle = 'rgba(10,22,34,0.82)';
  panel(ctx, 18, 100, 430, 86);
  ctx.fill();
  ctx.strokeStyle = 'rgba(246,234,210,0.28)';
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.font = '700 19px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(state.mission.title.toUpperCase(), 36, 128);
  ctx.fillStyle = INK;
  ctx.font = '16px Georgia, serif';
  wrapText(ctx, objectiveText(state, plane), 36, 154, 396, 20, 2);
  if (target) {
    // Gold needle: turn this way, that far to go.
    const nx = 404, ny = 126;
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(target.error);
    ctx.fillStyle = '#ffc440';
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(7, 9); ctx.lineTo(0, 4); ctx.lineTo(-7, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(246,234,210,0.85)';
    ctx.font = '700 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(target.distance > 1000 ? `${(target.distance / 1000).toFixed(1)} km` : `${Math.round(target.distance)} m`, nx, 164);
  }

  drawMinimap(ctx, plane, state, target);

  // Centre-screen announcements: rings, touchdowns, warnings.
  if (state.messageTimer > 0 && state.message) {
    const alpha = clamp(state.messageTimer, 0, 1);
    ctx.font = '700 25px Georgia, serif';
    ctx.fillStyle = `rgba(10,22,34,${0.55 * alpha})`;
    const width = Math.max(320, ctx.measureText(state.message).width + 90);
    panel(ctx, 640 - width / 2, 196, width, 52, 26);
    ctx.fill();
    ctx.fillStyle = `rgba(255,226,160,${alpha})`;
    ctx.font = '700 25px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.message, 640, 231);
  }
  if (plane.stalled && !plane.onGround && Math.sin(time * 9) > -0.2) {
    ctx.fillStyle = 'rgba(160,30,20,0.85)';
    panel(ctx, 552, 262, 176, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 26px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('STALL', 640, 293);
  }
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      line = word;
      lines++;
      if (lines >= maxLines) return;
    } else line = trial;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
}

// Chart of the archipelago: islands, strips, rings, you, and where to go.
export function drawMinimap(ctx, plane, state, target) {
  const cx = 1148, cy = 206, radius = 104, scale = radius / 6400;
  const toMap = (x, y) => ({ x: cx + x * scale, y: cy - y * scale });
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(24,74,104,0.88)';
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  for (const island of WORLD.islands) {
    const p = toMap(island.x, island.y);
    // A lumpy coastline, not a target: radius wobbles with bearing.
    const coast = (shrink) => {
      ctx.beginPath();
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const wobble = 0.82 + 0.3 * Math.abs(Math.sin(a * 2.3 + island.x * 0.001 + island.y * 0.002));
        const r = island.radius * scale * shrink * wobble;
        const px = p.x + Math.cos(a) * r, py = p.y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };
    ctx.fillStyle = '#e8d29a';
    coast(1);
    ctx.fill();
    ctx.fillStyle = '#6d9a52';
    coast(0.8);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,214,110,0.85)';
  ctx.lineWidth = 2;
  for (const runway of RUNWAYS) {
    const a = toMap(runway.x - Math.sin(runway.heading) * runway.length / 2, runway.y - Math.cos(runway.heading) * runway.length / 2);
    const b = toMap(runway.x + Math.sin(runway.heading) * runway.length / 2, runway.y + Math.cos(runway.heading) * runway.length / 2);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  RING_COURSE.forEach((ring, i) => {
    const p = toMap(ring.x, ring.y);
    const isNext = state.mission.id === 'rings' && i === state.ringIndex;
    ctx.fillStyle = isNext ? '#ffc440' : 'rgba(255,214,110,0.55)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, isNext ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
  });
  if (target) {
    const p = toMap(target.x, target.y);
    ctx.strokeStyle = '#ff9a4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.stroke();
  }
  const me = toMap(plane.x, plane.y);
  ctx.save();
  ctx.translate(me.x, me.y);
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(246,234,210,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = '700 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - radius + 17);
}

// ---- the instrument panel ---------------------------------------------------

function gauge(ctx, cx, cy, radius, label, fraction, valueText, dangerFrom = null) {
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  // Brass bezel and a face lit from within, the way old panels glow at dusk.
  const face = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
  face.addColorStop(0, '#2c343c');
  face.addColorStop(0.8, '#161c22');
  face.addColorStop(1, '#0c1014');
  ctx.fillStyle = '#8a6f3c';
  ctx.beginPath(); ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
  if (dangerFrom !== null) {
    ctx.strokeStyle = '#e04a34';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 6, start + sweep * dangerFrom, start + sweep);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(246,234,210,0.85)';
  for (let tick = 0; tick <= 10; tick++) {
    const a = start + (sweep * tick) / 10;
    const inner = radius - (tick % 5 === 0 ? 13 : 8);
    ctx.lineWidth = tick % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (radius - 3), cy + Math.sin(a) * (radius - 3));
    ctx.stroke();
  }
  const needleAngle = start + sweep * clamp(fraction, 0, 1);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needleAngle) * 8, cy - Math.sin(needleAngle) * 8);
  ctx.lineTo(cx + Math.cos(needleAngle) * (radius - 10), cy + Math.sin(needleAngle) * (radius - 10));
  ctx.stroke();
  ctx.fillStyle = '#d8c9a0';
  ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(246,234,210,0.8)';
  ctx.font = '700 10.5px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + radius * 0.52);
  ctx.fillStyle = INK;
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText(valueText, cx, cy + radius * 0.52 + 17);
}

function compassCard(ctx, cx, cy, radius, heading) {
  ctx.fillStyle = '#8a6f3c';
  ctx.beginPath(); ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#141a20';
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  ctx.textAlign = 'center';
  points.forEach((label, i) => {
    const a = (i * Math.PI) / 4 - heading - Math.PI / 2;
    ctx.fillStyle = label === 'N' ? '#ff8a6a' : 'rgba(246,234,210,0.9)';
    ctx.font = `700 ${label.length === 1 ? 15 : 11}px Georgia, serif`;
    ctx.fillText(label, cx + Math.cos(a) * (radius - 14), cy + Math.sin(a) * (radius - 14) + 5);
  });
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius + 2); ctx.lineTo(cx - 6, cy - radius + 14); ctx.lineTo(cx + 6, cy - radius + 14);
  ctx.closePath(); ctx.fill();
  // Little aeroplane symbol that banks with you.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = INK;
  ctx.fillRect(-16, -1.6, 32, 3.2);
  ctx.fillRect(-1.6, -11, 3.2, 18);
  ctx.restore();
  ctx.fillStyle = 'rgba(246,234,210,0.8)';
  ctx.font = '700 10.5px Georgia, serif';
  ctx.fillText('HEADING', cx, cy + radius * 0.62);
}

export const THROTTLE_TRACK = { x: 1172, y: 618, w: 34, h: 68 };

export function drawDashboard(ctx, plane, time) {
  const top = 596;
  const leather = ctx.createLinearGradient(0, top, 0, 720);
  leather.addColorStop(0, '#3a2e22');
  leather.addColorStop(0.12, '#2a2118');
  leather.addColorStop(1, '#171208');
  ctx.fillStyle = leather;
  ctx.fillRect(0, top, 1280, 720 - top);
  ctx.fillStyle = '#8a6f3c';
  ctx.fillRect(0, top, 1280, 3);
  // Rivets along the coaming.
  ctx.fillStyle = 'rgba(216,201,160,0.7)';
  for (let x = 24; x < 1280; x += 64) {
    ctx.beginPath(); ctx.arc(x, top + 11, 2.4, 0, Math.PI * 2); ctx.fill();
  }

  const cy = 654, r = 44;
  gauge(ctx, 108, cy, r, 'SPEED kt', msToKnots(plane.speed) / 190, String(msToKnots(plane.speed)),
    msToKnots(stallSpeedOf(plane)) / 190 > 0 ? null : null);
  // Stall arc drawn in red at the slow end of the ASI.
  ctx.strokeStyle = '#e04a34';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(108, cy, r - 6, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * (msToKnots(stallSpeedOf(plane)) / 190));
  ctx.stroke();
  gauge(ctx, 252, cy, r, 'ALT ft', (metresToFeet(Math.max(0, plane.alt)) % 1000) / 1000,
    String(metresToFeet(Math.max(0, plane.alt))));
  compassCard(ctx, 396, cy, r, plane.heading);
  gauge(ctx, 540, cy, r, 'VERT ft/m', clamp(0.5 + plane.verticalSpeed / 24, 0, 1),
    `${plane.verticalSpeed >= 0 ? '+' : ''}${Math.round(plane.verticalSpeed * 196.85)}`);
  gauge(ctx, 684, cy, r, 'FUEL L', plane.fuel / PLANE_LIMITS.tankLitres,
    String(Math.round(plane.fuel)), null);
  if (plane.fuel < 22) { // low-fuel arc
    ctx.strokeStyle = '#e04a34'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(684, cy, r - 6, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * (22 / PLANE_LIMITS.tankLitres));
    ctx.stroke();
  }
  gauge(ctx, 828, cy, r, 'RPM ×100', plane.throttle, String(Math.round(6 + plane.throttle * 21)));

  // Attitude ball: horizon that rolls and pitches with the aeroplane.
  const ax = 972, ay = cy;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-plane.roll);
  const pitchOffset = clamp(plane.pitch * 62, -34, 34);
  ctx.fillStyle = '#4a90c2';
  ctx.fillRect(-r - 8, -r - 8, (r + 8) * 2, r + 8 + pitchOffset);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r - 8, pitchOffset, (r + 8) * 2, r + 8);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-r - 8, pitchOffset - 1.2, (r + 8) * 2, 2.4);
  ctx.restore();
  ctx.strokeStyle = '#8a6f3c';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(ax, ay, r + 2, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(ax - 26, ay); ctx.lineTo(ax - 8, ay); ctx.lineTo(ax - 8, ay + 6);
  ctx.moveTo(ax + 26, ay); ctx.lineTo(ax + 8, ay); ctx.lineTo(ax + 8, ay + 6);
  ctx.stroke();
  ctx.fillStyle = 'rgba(246,234,210,0.85)';
  ctx.font = '700 10.5px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', ax, ay + r * 0.66);

  // Warning lamps: gear, flaps, fuel, damage.
  const lamp = (x, label, lit, colour) => {
    ctx.fillStyle = lit ? colour : 'rgba(90,80,66,0.55)';
    if (lit) { ctx.shadowColor = colour; ctx.shadowBlur = 10; }
    panel(ctx, x, 618, 64, 24, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = lit ? '#1c1408' : 'rgba(246,234,210,0.55)';
    ctx.font = '700 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + 32, 634);
  };
  const lampAt = (y, label, lit, colour) => { ctx.save(); ctx.translate(0, y - 618); lamp(1046, label, lit, colour); ctx.restore(); };
  lampAt(606, plane.gearDown ? 'GEAR ▼' : 'GEAR ▲', plane.gearDown, '#7ee08a');
  lampAt(634, 'FLAPS', plane.flaps, AMBER);
  lampAt(662, 'FUEL', plane.fuel < 22 && Math.sin(time * 6) > -0.3, '#ff8a5a');
  lampAt(690, `HULL ${100 - Math.round(plane.damage)}%`, plane.damage > 34, '#ff6a5a');

  // Throttle quadrant: drag it, or use W/S and the wheel.
  const track = THROTTLE_TRACK;
  ctx.fillStyle = '#100c06';
  panel(ctx, track.x - 8, track.y - 8, track.w + 16, track.h + 30, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(216,201,160,0.5)';
  ctx.stroke();
  ctx.fillStyle = '#241a10';
  ctx.fillRect(track.x + track.w / 2 - 3, track.y, 6, track.h);
  const leverY = track.y + track.h * (1 - plane.throttle);
  ctx.fillStyle = '#c33d2e';
  panel(ctx, track.x, leverY - 10, track.w, 20, 8);
  ctx.fill();
  ctx.fillStyle = '#f6ead2';
  ctx.font = '700 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('THR', track.x + track.w / 2, track.y + track.h + 18);
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, track.x + track.w / 2, track.y - 14);
}

// ---- paper screens ----------------------------------------------------------

export function missionCardRects() {
  return MISSIONS.map((mission, i) => ({
    mission, x: 96 + i * 282, y: 390, w: 262, h: 192,
  }));
}

export function drawStartScreen(ctx, hoverIndex) {
  ctx.fillStyle = 'rgba(8,18,30,0.42)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,22,34,0.55)';
  panel(ctx, 240, 66, 800, 196, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,106,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffc46a';
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText('· THE SALTWIND COURIER COMPANY ·', 640, 112);
  ctx.fillStyle = INK;
  ctx.font = '700 76px Georgia, serif';
  ctx.fillText('Saltwind Courier', 640, 186);
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillStyle = 'rgba(246,234,210,0.92)';
  ctx.fillText('Mail, rings and short gravel strips among the salt islands', 640, 228);

  for (const [i, card] of missionCardRects().entries()) {
    const hovered = i === hoverIndex;
    ctx.fillStyle = hovered ? 'rgba(58,44,26,0.94)' : 'rgba(16,28,42,0.88)';
    panel(ctx, card.x, card.y, card.w, card.h, 14);
    ctx.fill();
    ctx.strokeStyle = hovered ? '#ffc46a' : 'rgba(246,234,210,0.4)';
    ctx.lineWidth = hovered ? 3 : 1.4;
    ctx.stroke();
    ctx.fillStyle = '#ffc46a';
    ctx.font = '700 15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(`PRESS ${card.mission.key}`, card.x + 18, card.y + 32);
    ctx.fillStyle = INK;
    ctx.font = '700 26px Georgia, serif';
    wrapText(ctx, card.mission.title, card.x + 18, card.y + 66, card.w - 36, 30, 2);
    ctx.font = '15.5px Georgia, serif';
    ctx.fillStyle = 'rgba(246,234,210,0.9)';
    wrapText(ctx, card.mission.blurb, card.x + 18, card.y + 128, card.w - 36, 20, 3);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(246,234,210,0.92)';
  ctx.font = '17px Georgia, serif';
  ctx.fillText('Click a job or press 1–4 ·  ↑↓ pitch · ←→ bank · W/S throttle · F flaps · G gear · H help', 640, 370);
}

export function drawHelpOverlay(ctx) {
  ctx.fillStyle = 'rgba(8,18,30,0.72)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(16,28,42,0.96)';
  panel(ctx, 340, 96, 600, 500, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,106,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffc46a';
  ctx.font = '700 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Flying the courier', 640, 152);
  ctx.textAlign = 'left';
  CONTROL_HELP.forEach(([keys, what], i) => {
    const y = 198 + i * 34;
    ctx.fillStyle = INK;
    ctx.font = '700 18px Georgia, serif';
    ctx.fillText(keys, 392, y);
    ctx.font = '17px Georgia, serif';
    ctx.fillStyle = 'rgba(246,234,210,0.88)';
    ctx.fillText(what, 640, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(246,234,210,0.9)';
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('Watch the red arc: below it the wing quits. Land into the strip, gear down, sink gentle.', 640, 574);
}

export function drawPauseOverlay(ctx) {
  ctx.fillStyle = 'rgba(8,18,30,0.55)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = INK;
  ctx.font = '700 54px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Paused', 640, 340);
  ctx.font = '20px Georgia, serif';
  ctx.fillText('P to fly on · R to restart · H for help', 640, 384);
}

export function drawDebrief(ctx, state, plane) {
  ctx.fillStyle = 'rgba(8,18,30,0.58)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(16,28,42,0.96)';
  panel(ctx, 350, 150, 580, 392, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,196,106,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffc46a';
  ctx.font = '700 20px Georgia, serif';
  ctx.fillText(state.mission.title.toUpperCase() + ' — DEBRIEF', 640, 202);
  ctx.fillStyle = INK;
  ctx.font = '700 46px Georgia, serif';
  wrapTextCentred(ctx, state.outcome.headline, 640, 258, 520, 50);
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillStyle = 'rgba(246,234,210,0.92)';
  wrapTextCentred(ctx, state.outcome.detail, 640, 330, 500, 25);
  ctx.font = '700 30px Georgia, serif';
  ctx.fillStyle = INK;
  ctx.fillText(`Score  ${state.score}`, 640, 414);
  ctx.font = '18px Georgia, serif';
  ctx.fillStyle = 'rgba(246,234,210,0.88)';
  const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
  ctx.fillText(`Rings ${state.ringsFlown} · Time ${mins}:${String(secs).padStart(2, '0')} · Fuel left ${Math.round(plane.fuel)} L · Hull ${100 - Math.round(plane.damage)}%`, 640, 448);
  ctx.fillStyle = '#ffc46a';
  ctx.font = '700 20px Georgia, serif';
  ctx.fillText('R — fly it again        Esc — back to the job board', 640, 500);
}

function wrapTextCentred(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', row = 0;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, cx, y + row * lineHeight);
      line = word; row++;
    } else line = trial;
  }
  if (line) ctx.fillText(line, cx, y + row * lineHeight);
}

// Ground height under the aeroplane, for the radio-altimeter style readout
// the mission card could grow later; exported so main can log it in tests.
export const heightAboveGround = (plane) => plane.alt - Math.max(0, terrainHeight(plane.x, plane.y));
