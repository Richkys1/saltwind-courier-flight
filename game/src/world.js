// The Saltwind archipelago: five low islands in a warm sea, grown from a seed.
// Coordinates are metres, x east, y north. Altitude is metres above the sea.
// Heading 0 flies north (+y), heading PI/2 flies east (+x).

import { makeRng, clamp, latticeNoise } from './rng.js';

export const WORLD = {
  name: 'Saltwind Archipelago',
  seaLevel: 0,
  // name, centre, radius, peak height, character
  islands: [
    { name: 'Brineholm', x: 0, y: 0, radius: 1500, peak: 118, salt: true },
    { name: 'Gullspire', x: 3400, y: 2600, radius: 1050, peak: 196, salt: false },
    { name: 'Ternwick', x: -3300, y: 2900, radius: 950, peak: 132, salt: false },
    { name: 'Copper Cay', x: 2900, y: -2700, radius: 900, peak: 96, salt: true },
    { name: 'Moth Island', x: -2800, y: -2400, radius: 800, peak: 74, salt: false },
    { name: 'Far Lantern', x: 700, y: 5200, radius: 620, peak: 88, salt: false },
  ],
};

// Runways sit on flattened pads. `heading` is the direction of the strip;
// you may land either way along it. `short` strips are the hard ones.
export const RUNWAYS = [
  { id: 'brineholm', island: 'Brineholm', x: -120, y: -420, heading: 0.32, length: 760, width: 46, elevation: 14, short: false },
  { id: 'ternwick', island: 'Ternwick', x: -3300, y: 2560, heading: -0.5, length: 520, width: 36, elevation: 22, short: true },
  { id: 'copper', island: 'Copper Cay', x: 2900, y: -2620, heading: 1.15, length: 560, width: 38, elevation: 12, short: true },
  { id: 'gullspire', island: 'Gullspire', x: 3220, y: 2180, heading: 0.9, length: 600, width: 40, elevation: 30, short: false },
];

// Golden courier rings for the Ring Run, threaded between the islands so the
// course teaches bank turns, climbs and one honest dive.
export const RING_COURSE = [
  { x: 260, y: 900, alt: 210 },
  { x: 1150, y: 1500, alt: 300 },
  { x: 2150, y: 1250, alt: 250 },
  { x: 2900, y: 2050, alt: 390 },
  { x: 2050, y: 3300, alt: 330 },
  { x: 650, y: 3600, alt: 270 },
  { x: -950, y: 3150, alt: 240 },
  { x: -2150, y: 2300, alt: 300 },
  { x: -1400, y: 900, alt: 220 },
  { x: -250, y: 250, alt: 180 },
];
export const RING_RADIUS = 34;

// Parcel work: pick the crate up at Brineholm, drop it in the painted circle
// by the Ternwick jetty, then put the aeroplane down on the short strip.
export const PARCEL_DROP = { x: -3050, y: 3180, alt: 26, radius: 130, island: 'Ternwick' };

function islandHeight(island, x, y) {
  const dx = x - island.x, dy = y - island.y;
  const dist = Math.hypot(dx, dy) / island.radius;
  if (dist > 1.6) return -26;
  // A domed island with a lumpy rim; the noise keeps coasts from looking spun.
  const lump = 0.72 + 0.55 * latticeNoise(x / 520, y / 520, island.x | 0);
  const dome = Math.max(0, 1 - dist * dist);
  return island.peak * Math.pow(dome, 1.35) * lump - 14 * dist;
}

// Distance from a point to a runway centreline segment, plus how far along it.
export function runwayFrame(runway, x, y) {
  const dirX = Math.sin(runway.heading), dirY = Math.cos(runway.heading);
  const relX = x - runway.x, relY = y - runway.y;
  const along = relX * dirX + relY * dirY;
  const across = relX * dirY - relY * dirX;
  return { along, across, dirX, dirY };
}

export function terrainHeight(x, y) {
  let height = -24; // open sea floor; the surface renders at 0
  for (const island of WORLD.islands) {
    height = Math.max(height, islandHeight(island, x, y));
  }
  // Flatten a pad around each runway so strips sit on honest ground, with a
  // long approach funnel along the centreline: no hill may ambush a final.
  for (const runway of RUNWAYS) {
    const { along, across } = runwayFrame(runway, x, y);
    const halfLen = runway.length / 2 + 460;
    const pad = clamp(1 - Math.max(Math.abs(along) / halfLen, Math.abs(across) / 300), 0, 1);
    if (pad > 0) {
      const blend = pad * pad * (3 - 2 * pad);
      height = height * (1 - blend) + runway.elevation * blend;
    }
    // Obstacle cap: ground may rise away from the strip, but never into the
    // glidepath. Ten percent along the approach, twelve across it.
    if (Math.abs(along) < runway.length / 2 + 900 && Math.abs(across) < 420) {
      const cap = runway.elevation
        + Math.max(0, Math.abs(along) - runway.length / 2) * 0.1
        + Math.max(0, Math.abs(across) - runway.width / 2) * 0.12;
      height = Math.min(height, cap);
    }
  }
  return height;
}

export const isOverWater = (x, y) => terrainHeight(x, y) < 1.2;

// Which runway (if any) is under this point, and how aligned a heading is.
export function runwayUnder(x, y, heading) {
  for (const runway of RUNWAYS) {
    const { along, across } = runwayFrame(runway, x, y);
    if (Math.abs(along) <= runway.length / 2 && Math.abs(across) <= runway.width / 2 + 4) {
      const align = Math.abs(Math.cos(heading - runway.heading));
      return { runway, along, across, align };
    }
  }
  return null;
}

// ---- scenery, scattered once from the seed --------------------------------

function scatterOnLand(count, rng, accept) {
  const placed = [];
  let guard = count * 40;
  while (placed.length < count && guard-- > 0) {
    const island = WORLD.islands[(rng() * WORLD.islands.length) | 0];
    const angle = rng() * Math.PI * 2;
    const dist = Math.sqrt(rng()) * island.radius * 0.92;
    const x = island.x + Math.cos(angle) * dist;
    const y = island.y + Math.sin(angle) * dist;
    const h = terrainHeight(x, y);
    if (accept(h, island, x, y)) placed.push({ x, y, h, island: island.name, spin: rng() * Math.PI * 2, size: 0.75 + rng() * 0.7 });
  }
  return placed;
}

const sceneryRng = makeRng(20261219);

export const TREES = scatterOnLand(420, sceneryRng, (h) => h > 6 && h < 120);
export const HOUSES = scatterOnLand(90, sceneryRng, (h, island, x, y) => {
  if (h < 4 || h > 46) return false;
  // Villages cling to the shore near a strip, not scattered over the hills.
  return RUNWAYS.some((r) => Math.hypot(x - r.x, y - r.y) < 950);
});
export const SALT_PILES = scatterOnLand(46, sceneryRng, (h, island) => island.salt && h > 3 && h < 40);
export const WINDMILLS = [
  { x: 620, y: 480, spin: 0.4 }, { x: -980, y: 760, spin: 2.1 },
  { x: 3050, y: 2950, spin: 1.2 }, { x: -3620, y: 3220, spin: 5.0 },
].map((m) => ({ ...m, h: terrainHeight(m.x, m.y), size: 1 }));
export const LIGHTHOUSE = { x: 760, y: 5120, h: terrainHeight(760, 5120) };

export const CLOUDS = Array.from({ length: 90 }, () => ({
  x: (sceneryRng() - 0.5) * 15000,
  y: (sceneryRng() - 0.5) * 15000,
  alt: 520 + sceneryRng() * 520,
  size: 130 + sceneryRng() * 300,
  puff: sceneryRng() * Math.PI * 2,
}));
