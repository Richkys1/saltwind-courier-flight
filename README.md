# Saltwind Courier

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Richkys1/saltwind-courier-flight/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Richkys1/saltwind-courier-flight/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

A small flight game about earning a living with one aeroplane over six salt
islands. You fly SW-07, a cream-and-teal courier monoplane, out of Brineholm:
thread golden rings between the islands, drop the mail crate into the painted
circle at Ternwick, or put her down on Copper Cay's short gravel strip at dusk
with the gusts doing their best to spoil it.

It is honest about the flying, in the ways that matter for a browser game.
Pull too hard in a bank and the wing stalls — the red arc on the airspeed
gauge moves with your bank angle, and the horn will tell you about it. Full
throttle drinks fuel; a throttled-back cruise sips it, so the long jobs are
partly a fuel decision. Landings are judged on sink rate, centreline and
whether you remembered the gear, from "greased it" down to a belly landing
and a repair bill. Park on a strip and the ground crew refuels and patches
the hull.

## Playing

Open `game/index.html` in a desktop browser (or serve `game/` with any static
server). No build step, no network, no libraries — canvas 2D and WebAudio,
all of it in `game/src/`.

Pick a job from the board, or press 1–4:

1. **Ring Run** — ten golden rings threaded between the islands, combo points
   for chaining them quickly.
2. **Parcel Drop** — carry the crate to Ternwick, drop it in the circle
   (Space), then land on the short strip.
3. **Short-Strip Landing** — dusk, crosswind gusts, 560 metres of gravel.
4. **Free Flight** — no clock; rings and landings still score.

Controls: ↑/↓ pitch (pull ↓ to climb, like a stick), ←/→ bank, or drag the
mouse to steer. W/S or the mouse wheel for throttle — the red quadrant lever
on the panel drags too. A/D rudder, F flaps, G gear, B brakes, Space drops
the parcel, P pause, H help, M mute, R restart.

The panel is a real one: airspeed with a moving stall arc, altimeter,
compass card, vertical speed, fuel, RPM, attitude ball, and gear/flap/fuel/
hull lamps. The HUD carries altitude, airspeed and heading in large figures,
and the chart in the corner shows the islands, strips, rings and the gold
needle's target.

## How it's put together

- `game/src/world.js` — the archipelago, grown from one seed: islands,
  runways, ring course, villages, salt piles, windmills, a lighthouse.
- `game/src/flight-model.js` — lift, stall, bank turns, fuel burn, touchdown
  judgement.
- `game/src/missions.js` — the four jobs, scoring, combo and parcel physics.
- `game/src/terrain-render.js` — chase-camera heightfield, runways with
  approach lights, golden rings, clouds.
- `game/src/aircraft.js` — SW-07 from behind: prop blur, control surfaces,
  nav lamps, ground shadow.
- `game/src/instruments.js` — HUD, lit gauges, chart, job board, debrief.
- `game/src/input.js`, `game/src/audio.js` — keyboard/mouse, and a procedural
  radial engine, wind, ring chimes and touchdown thuds (no samples).

`main.ts` hands the entry in: it copies `game/` and `screenshots/` to the
output directory and writes `dossier.json` with the vendored make.fun
library. Locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
(Node 22.18+).

MIT licensed. The islands, the aeroplane and the salt are all made up; any
resemblance to a real courier route is the wind's fault.
