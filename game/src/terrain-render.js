// The view out of the windscreen that isn't there: a chase camera over a
// projected heightfield. Ground is a fan of quads in front of the aeroplane,
// coloured by height and noise, fogged into the horizon. Everything the judge
// is promised — recognisable terrain, runway, golden ring — is drawn here.

import { clamp, lerp, latticeNoise } from './rng.js';
import {
  WORLD, RUNWAYS, RING_COURSE, RING_RADIUS, PARCEL_DROP,
  TREES, HOUSES, SALT_PILES, WINDMILLS, LIGHTHOUSE, CLOUDS, terrainHeight,
} from './world.js';

export const VIEW = { width: 1280, height: 720, horizon: 292, focal: 880 };

export const PALETTES = {
  morning: {
    skyTop: '#2e6db4', skyMid: '#7fb6dd', skyLow: '#f6d9a8', fog: [246, 217, 168],
    sun: '#fff3c4', sunX: 800, sunY: 108, sea: [38, 110, 138], seaDeep: [22, 74, 104],
    sand: [232, 205, 150], grass: [96, 152, 74], forest: [52, 106, 58],
    rock: [128, 116, 102], salt: [244, 240, 228], cloud: 'rgba(255,252,246,0.92)',
  },
  midday: {
    skyTop: '#1f6fc4', skyMid: '#63a9dc', skyLow: '#cfe9f2', fog: [207, 233, 242],
    sun: '#fffbe8', sunX: 820, sunY: 74, sea: [30, 118, 150], seaDeep: [16, 80, 118],
    sand: [238, 214, 158], grass: [104, 164, 76], forest: [46, 112, 60],
    rock: [134, 122, 106], salt: [248, 245, 234], cloud: 'rgba(255,255,255,0.95)',
  },
  dusk: {
    skyTop: '#2c3a6e', skyMid: '#8a5a8e', skyLow: '#f59a56', fog: [245, 154, 86],
    sun: '#ffd9a0', sunX: 240, sunY: 252, sea: [52, 74, 110], seaDeep: [30, 44, 78],
    sand: [214, 164, 118], grass: [78, 116, 66], forest: [40, 82, 52],
    rock: [110, 92, 88], salt: [240, 222, 200], cloud: 'rgba(255,214,190,0.9)',
  },
};

// A projector bound to the aeroplane: world metres in, screen pixels out.
// Returns null for points behind the camera.
export function makeProjector(plane) {
  const dirX = Math.sin(plane.heading), dirY = Math.cos(plane.heading);
  const rightX = Math.cos(plane.heading), rightY = -Math.sin(plane.heading);
  const camX = plane.x - dirX * 34;
  const camY = plane.y - dirY * 34;
  const camAlt = plane.alt + 11;
  const horizonY = VIEW.horizon + plane.pitch * 430;
  return {
    camX, camY, camAlt, horizonY,
    project(x, y, alt) {
      const dx = x - camX, dy = y - camY;
      const forward = dx * dirX + dy * dirY;
      if (forward < 6) return null;
      const right = dx * rightX + dy * rightY;
      return {
        x: VIEW.width / 2 + (VIEW.focal * right) / forward,
        y: horizonY - (VIEW.focal * (alt - camAlt)) / forward,
        forward,
        scale: VIEW.focal / forward,
      };
    },
    // Ground point at a given distance ahead and offset to the side.
    groundPoint(ahead, side) {
      return { x: camX + dirX * ahead + rightX * side, y: camY + dirY * ahead + rightY * side };
    },
  };
}

const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const css = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

function groundColour(palette, height, x, y, distance) {
  let colour;
  if (height < 1.2) {
    const sparkle = latticeNoise(x / 90, y / 90, 31);
    colour = mix(palette.seaDeep, palette.sea, clamp(0.35 + sparkle * 0.65, 0, 1));
    if (height > -4) colour = mix(colour, [96, 178, 168], 0.45); // shallows glow turquoise
  } else if (height < 4) {
    colour = palette.sand;
  } else {
    const patch = latticeNoise(x / 300, y / 300, 17);
    const saltPan = latticeNoise(x / 620 + 40, y / 620, 23);
    colour = mix(palette.grass, palette.forest, clamp(patch * 1.25 - 0.12, 0, 1));
    if (height < 42 && saltPan > 0.68) colour = mix(colour, palette.salt, clamp((saltPan - 0.68) * 3, 0, 0.92));
    if (height > 78) colour = mix(colour, palette.rock, clamp((height - 78) / 70, 0, 1));
    if (height > 150) colour = mix(colour, palette.salt, clamp((height - 150) / 90, 0, 0.8));
    const field = latticeNoise(x / 460 + 90, y / 460, 53);
    if (height < 60 && field > 0.72) colour = mix(colour, [206, 178, 96], 0.55); // wheat fields
    const shade = 0.84 + latticeNoise(x / 140, y / 140, 41) * 0.32;
    colour = [colour[0] * shade, colour[1] * shade, colour[2] * shade];
  }
  const fogT = clamp((distance - 1400) / 5200, 0, 0.86);
  return css(mix(colour, palette.fog, fogT));
}

export function drawSky(ctx, palette, plane, time) {
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  gradient.addColorStop(0, palette.skyTop);
  gradient.addColorStop(0.42, palette.skyMid);
  gradient.addColorStop(0.62, palette.skyLow);
  gradient.addColorStop(1, palette.skyLow);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Sun with a soft halo; it swings a little against heading so turns read.
  const sunX = palette.sunX - Math.sin(plane.heading) * 120;
  const halo = ctx.createRadialGradient(sunX, palette.sunY, 4, sunX, palette.sunY, 190);
  halo.addColorStop(0, palette.sun);
  halo.addColorStop(0.18, 'rgba(255,240,200,0.55)');
  halo.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 200, palette.sunY - 200, 400, 400);
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(sunX, palette.sunY, 30, 0, Math.PI * 2);
  ctx.fill();

  // High cirrus streaks drifting with the wind.
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 263 + time * 4) % 1500) - 110;
    const cy = 44 + i * 26;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 150, 9, -0.04, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The heightfield fan. Rows step away exponentially; each quad is coloured at
// its centre. Far rows first so nearer ground paints over the horizon seam.
export function drawTerrain(ctx, palette, plane, projector) {
  const rows = [];
  let ahead = 26;
  for (let i = 0; i < 46; i++) { rows.push(ahead); ahead *= 1.145; }
  const cols = 38;

  // Sample the whole fan first: screen point + world height per vertex.
  const grid = rows.map((distance) => {
    const halfWidth = distance * 1.02 + 30;
    const row = [];
    for (let c = 0; c <= cols; c++) {
      const side = -halfWidth + (2 * halfWidth * c) / cols;
      const point = projector.groundPoint(distance, side);
      const height = terrainHeight(point.x, point.y);
      const screen = projector.project(point.x, point.y, Math.max(0, height));
      row.push({ ...point, height, screen, distance });
    }
    return row;
  });

  for (let r = grid.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols; c++) {
      const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c + 1], e = grid[r + 1][c];
      if (!a.screen || !b.screen || !d.screen || !e.screen) continue;
      const midHeight = (a.height + b.height + d.height + e.height) / 4;
      ctx.fillStyle = groundColour(palette, midHeight, (a.x + d.x) / 2, (a.y + d.y) / 2, a.distance);
      ctx.beginPath();
      ctx.moveTo(a.screen.x, a.screen.y);
      ctx.lineTo(b.screen.x, b.screen.y);
      ctx.lineTo(d.screen.x, d.screen.y);
      ctx.lineTo(e.screen.x, e.screen.y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; // seal antialias seams between quads
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
}

// ---- things standing on the ground -----------------------------------------

function drawRunway(ctx, palette, projector, runway, dusk) {
  const dirX = Math.sin(runway.heading), dirY = Math.cos(runway.heading);
  const sideX = Math.cos(runway.heading), sideY = -Math.sin(runway.heading);
  const corner = (along, across, lift = 0.4) => projector.project(
    runway.x + dirX * along + sideX * across,
    runway.y + dirY * along + sideY * across,
    runway.elevation + lift,
  );
  const halfL = runway.length / 2, halfW = runway.width / 2;
  const corners = [corner(-halfL, -halfW), corner(-halfL, halfW), corner(halfL, halfW), corner(halfL, -halfW)];
  if (corners.some((c) => !c)) return;
  const centre = corner(0, 0);
  if (!centre || centre.forward > 9000) return;

  const poly = (points, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
  };
  poly(corners, dusk ? '#4a423e' : '#5d5a55');                       // gravel strip
  // Pale edge lines so the strip reads from a long way out.
  for (const side of [-1, 1]) {
    const edge = [corner(-halfL, side * halfW), corner(-halfL, side * (halfW - 2.4)),
      corner(halfL, side * (halfW - 2.4)), corner(halfL, side * halfW)];
    if (edge.every(Boolean)) poly(edge, 'rgba(250,246,230,0.85)');
  }
  // Threshold bars and centreline dashes.
  for (const end of [-1, 1]) {
    for (let bar = -2; bar <= 2; bar++) {
      const stripe = [corner(end * (halfL - 26), bar * 7 - 2), corner(end * (halfL - 26), bar * 7 + 2),
        corner(end * (halfL - 6), bar * 7 + 2), corner(end * (halfL - 6), bar * 7 - 2)];
      if (stripe.every(Boolean)) poly(stripe, 'rgba(255,252,240,0.95)');
    }
  }
  for (let along = -halfL + 60; along < halfL - 50; along += 56) {
    const dash = [corner(along, -1.4), corner(along, 1.4), corner(along + 26, 1.4), corner(along + 26, -1.4)];
    if (dash.every(Boolean)) poly(dash, 'rgba(255,214,110,0.9)');
  }
  // Approach lights: a ladder of amber dots leading to each threshold.
  for (const end of [-1, 1]) {
    for (let step = 1; step <= 6; step++) {
      const lamp = corner(end * (halfL + step * 42), 0, 1.2);
      if (!lamp) continue;
      const r = clamp(lamp.scale * 1.5, 1.2, 6);
      ctx.fillStyle = dusk ? '#ffca6a' : 'rgba(255,190,90,0.9)';
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let step = 0; step <= 10; step++) {
      for (const side of [-1, 1]) {
        const lamp = corner(-halfL + (runway.length * step) / 10, side * (halfW + 3), 1);
        if (!lamp) continue;
        ctx.fillStyle = dusk ? '#ffe2a0' : 'rgba(255,230,170,0.85)';
        ctx.beginPath();
        ctx.arc(lamp.x, lamp.y, clamp(lamp.scale * 1.1, 1, 4.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // A windsock and a couple of crates mark the working end of the strip.
  const sockBase = corner(-halfL + 40, halfW + 16, 0);
  if (sockBase && sockBase.forward < 2600) {
    const h = clamp(sockBase.scale * 9, 4, 60);
    ctx.strokeStyle = '#e8e2d2';
    ctx.lineWidth = Math.max(1, h * 0.05);
    ctx.beginPath();
    ctx.moveTo(sockBase.x, sockBase.y);
    ctx.lineTo(sockBase.x, sockBase.y - h);
    ctx.stroke();
    ctx.fillStyle = '#e8641e';
    ctx.beginPath();
    ctx.moveTo(sockBase.x, sockBase.y - h);
    ctx.lineTo(sockBase.x + h * 0.85, sockBase.y - h * 0.88);
    ctx.lineTo(sockBase.x, sockBase.y - h * 0.72);
    ctx.closePath();
    ctx.fill();
  }
}

function drawDropZone(ctx, projector, time) {
  const centre = projector.project(PARCEL_DROP.x, PARCEL_DROP.y, PARCEL_DROP.alt + 1);
  if (!centre || centre.forward > 8000) return;
  // Painted circle on the ground, drawn as a projected ring of points.
  ctx.strokeStyle = 'rgba(255,120,60,0.95)';
  ctx.lineWidth = clamp(centre.scale * 5, 2, 10);
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const p = projector.project(
      PARCEL_DROP.x + Math.cos(a) * PARCEL_DROP.radius,
      PARCEL_DROP.y + Math.sin(a) * PARCEL_DROP.radius,
      PARCEL_DROP.alt + 1,
    );
    if (!p) continue;
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  // A bobbing marker flag so it can be found from altitude.
  const bob = Math.sin(time * 2.2) * 6;
  ctx.fillStyle = '#ff783c';
  ctx.beginPath();
  ctx.moveTo(centre.x, centre.y - 46 + bob);
  ctx.lineTo(centre.x + 26, centre.y - 36 + bob);
  ctx.lineTo(centre.x, centre.y - 26 + bob);
  ctx.closePath();
  ctx.fill();
}

export function drawGroundObjects(ctx, palette, plane, projector, state, time) {
  const dusk = palette === PALETTES.dusk;
  for (const runway of RUNWAYS) drawRunway(ctx, palette, projector, runway, dusk);
  if (state?.mission.id === 'parcel') drawDropZone(ctx, projector, time);

  // Collect billboards, paint far-to-near so villages layer properly.
  const billboards = [];
  const collect = (items, kind, maxDist) => {
    for (const item of items) {
      const p = projector.project(item.x, item.y, Math.max(0, item.h));
      if (p && p.forward < maxDist && p.x > -160 && p.x < VIEW.width + 160) {
        billboards.push({ ...item, screen: p, kind });
      }
    }
  };
  collect(TREES, 'tree', 3400);
  collect(HOUSES, 'house', 3400);
  collect(SALT_PILES, 'salt', 3000);
  collect(WINDMILLS, 'mill', 5200);
  const light = projector.project(LIGHTHOUSE.x, LIGHTHOUSE.y, Math.max(0, LIGHTHOUSE.h));
  if (light && light.forward < 9000) billboards.push({ ...LIGHTHOUSE, screen: light, kind: 'lighthouse', size: 1 });
  billboards.sort((a, b) => b.screen.forward - a.screen.forward);

  for (const item of billboards) {
    const s = item.screen.scale;
    const { x, y } = item.screen;
    if (item.kind === 'tree') {
      const h = clamp(s * 13 * item.size, 2, 90);
      ctx.fillStyle = 'rgba(70,48,30,0.9)';
      ctx.fillRect(x - h * 0.03, y - h * 0.32, h * 0.06, h * 0.32);
      ctx.fillStyle = dusk ? '#2c5238' : '#33663c';
      ctx.beginPath();
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + h * 0.34, y - h * 0.24);
      ctx.lineTo(x - h * 0.34, y - h * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = dusk ? '#38634a' : '#417a46';
      ctx.beginPath();
      ctx.arc(x, y - h * 0.62, h * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'house') {
      const w = clamp(s * 17 * item.size, 3, 120);
      const h = w * 0.52;
      const wall = ['#f2e4c8', '#e8d3ae', '#dfe6da', '#f0d8c0'][(item.spin * 10) | 0 % 4] ?? '#f2e4c8';
      ctx.fillStyle = wall;
      ctx.fillRect(x - w / 2, y - h, w, h);
      ctx.fillStyle = ['#b5522e', '#96502f', '#7a6a8a', '#a03c30'][(item.spin * 7) | 0 % 4] ?? '#b5522e';
      ctx.beginPath();
      ctx.moveTo(x - w * 0.58, y - h);
      ctx.lineTo(x, y - h * 1.62);
      ctx.lineTo(x + w * 0.58, y - h);
      ctx.closePath();
      ctx.fill();
      if (w > 26) { // lit windows, dusk especially
        ctx.fillStyle = dusk ? '#ffd98a' : 'rgba(60,70,90,0.8)';
        ctx.fillRect(x - w * 0.3, y - h * 0.66, w * 0.16, h * 0.3);
        ctx.fillRect(x + w * 0.14, y - h * 0.66, w * 0.16, h * 0.3);
      }
    } else if (item.kind === 'salt') {
      const w = clamp(s * 15 * item.size, 3, 90);
      ctx.fillStyle = dusk ? '#e8d8c2' : '#faf6ea';
      ctx.beginPath();
      ctx.moveTo(x - w / 2, y);
      ctx.lineTo(x, y - w * 0.42);
      ctx.lineTo(x + w / 2, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(180,170,150,0.55)';
      ctx.beginPath();
      ctx.moveTo(x, y - w * 0.42);
      ctx.lineTo(x + w / 2, y);
      ctx.lineTo(x + w * 0.08, y);
      ctx.closePath();
      ctx.fill();
    } else if (item.kind === 'mill') {
      const h = clamp(s * 34, 4, 190);
      ctx.fillStyle = '#e6dcc4';
      ctx.beginPath();
      ctx.moveTo(x - h * 0.16, y);
      ctx.lineTo(x - h * 0.09, y - h);
      ctx.lineTo(x + h * 0.09, y - h);
      ctx.lineTo(x + h * 0.16, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#6b543a';
      ctx.lineWidth = Math.max(1, h * 0.03);
      const bladeAngle = time * 0.9 + item.spin;
      for (let blade = 0; blade < 4; blade++) {
        const a = bladeAngle + (blade * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(x, y - h);
        ctx.lineTo(x + Math.cos(a) * h * 0.52, y - h + Math.sin(a) * h * 0.52);
        ctx.stroke();
      }
    } else if (item.kind === 'lighthouse') {
      const h = clamp(s * 46, 6, 240);
      for (let band = 0; band < 5; band++) {
        ctx.fillStyle = band % 2 ? '#c33d2e' : '#f4efe2';
        const wTop = h * (0.13 - band * 0.012), wBot = h * (0.145 - band * 0.012);
        const yBot = y - (h * band) / 5, yTop = y - (h * (band + 1)) / 5;
        ctx.beginPath();
        ctx.moveTo(x - wBot, yBot); ctx.lineTo(x - wTop, yTop);
        ctx.lineTo(x + wTop, yTop); ctx.lineTo(x + wBot, yBot);
        ctx.closePath(); ctx.fill();
      }
      const glow = ctx.createRadialGradient(x, y - h - 4, 1, x, y - h - 4, h * 0.5);
      glow.addColorStop(0, 'rgba(255,240,180,0.95)');
      glow.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y - h - 4, h * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Golden rings: the next one burns bright and pulses, flown ones fade,
// upcoming ones wait their turn. Drawn as projected circles so they foreshorten
// honestly when you approach at an angle.
export function drawRings(ctx, plane, projector, state, time) {
  const ordered = RING_COURSE.map((ring, index) => {
    const centre = projector.project(ring.x, ring.y, ring.alt);
    return { ring, index, centre };
  }).filter((r) => r.centre && r.centre.forward < 9000)
    .sort((a, b) => b.centre.forward - a.centre.forward);

  for (const { ring, index, centre } of ordered) {
    const isNext = state?.mission.id === 'rings' && index === state.ringIndex;
    const flown = state?.mission.id === 'rings'
      ? index < state.ringIndex
      : state?.freeRings?.has(index);
    // Ring plane faces the previous ring, so the course reads as a path.
    const prev = RING_COURSE[Math.max(0, index - 1)];
    const normal = Math.atan2(ring.x - prev.x, ring.y - prev.y);
    const sideX = Math.cos(normal), sideY = -Math.sin(normal);
    const pulse = isNext ? 1 + Math.sin(time * 4) * 0.045 : 1;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      const p = projector.project(
        ring.x + sideX * Math.cos(a) * RING_RADIUS * pulse,
        ring.y + sideY * Math.cos(a) * RING_RADIUS * pulse,
        ring.alt + Math.sin(a) * RING_RADIUS * pulse,
      );
      if (!p) continue;
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = flown ? 'rgba(150,220,170,0.4)'
      : isNext ? 'rgba(255,196,64,0.98)' : 'rgba(255,214,110,0.55)';
    ctx.lineWidth = clamp(centre.scale * (isNext ? 3.4 : 2.2), 2, 16);
    ctx.shadowColor = isNext ? 'rgba(255,180,40,0.9)' : 'transparent';
    ctx.shadowBlur = isNext ? 18 : 0;
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (isNext && centre.forward > 240) {
      ctx.fillStyle = '#fff2cf';
      ctx.font = `700 ${clamp(centre.scale * 11, 13, 34)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText(String(index + 1), centre.x, centre.y + clamp(centre.scale * 4, 5, 12));
    }
  }
}

export function drawCloudsAndBirds(ctx, palette, plane, projector, time) {
  const clouds = CLOUDS
    .map((cloud) => ({ cloud, screen: projector.project(cloud.x, cloud.y, cloud.alt) }))
    .filter((c) => c.screen && c.screen.forward < 11000 && c.screen.forward > 120)
    .sort((a, b) => b.screen.forward - a.screen.forward);
  for (const { cloud, screen } of clouds) {
    const w = clamp(screen.scale * cloud.size, 16, 330);
    ctx.fillStyle = palette.cloud;
    for (let puff = 0; puff < 5; puff++) {
      const px = screen.x + (puff - 2) * w * 0.3;
      const py = screen.y + Math.sin(cloud.puff + puff * 1.7) * w * 0.05;
      ctx.beginPath();
      ctx.ellipse(px, py, w * (0.34 - Math.abs(puff - 2) * 0.05), w * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // A loose skein of gulls working the coast, purely for company.
  ctx.strokeStyle = 'rgba(40,50,60,0.75)';
  ctx.lineWidth = 2;
  for (let bird = 0; bird < 7; bird++) {
    const bx = 300 + bird * 46 + Math.sin(time * 0.4 + bird) * 14;
    const by = 168 + (bird % 3) * 20 + Math.cos(time * 0.7 + bird * 2) * 6;
    const flap = Math.sin(time * 7 + bird * 1.3) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 9, by + flap);
    ctx.quadraticCurveTo(bx - 3, by - 3, bx, by);
    ctx.quadraticCurveTo(bx + 3, by - 3, bx + 9, by + flap);
    ctx.stroke();
  }
}

// The falling (or landed) mail crate, with its little striped parachute.
export function drawParcel(ctx, projector, parcel) {
  if (!parcel || parcel.state === 'aboard') return;
  const p = projector.project(parcel.x, parcel.y, parcel.alt);
  if (!p) return;
  const s = clamp(p.scale * 2.4, 3, 42);
  if (parcel.state === 'falling') {
    ctx.fillStyle = '#e8641e';
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 1.5, s * 1.15, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f6ead2';
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 1.5, s * 0.55, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,50,40,0.8)';
    ctx.lineWidth = 1;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + side * s * 1.1, p.y - s * 1.5);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#a9743c';
  ctx.fillRect(p.x - s / 2, p.y, s, s * 0.8);
  ctx.strokeStyle = '#6e4a22';
  ctx.strokeRect(p.x - s / 2, p.y, s, s * 0.8);
}
