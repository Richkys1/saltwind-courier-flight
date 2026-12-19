// Procedural sound, no samples: a puttering radial engine whose note follows
// the throttle, a soft chime for rings, a thud whose weight is your sink rate,
// and wind that rises with airspeed. Starts on the first user gesture.

export function createAudio() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null, master = null;
  let muted = false;

  function ensureStarted() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, chopped by a slow tremolo
    // so it putters like a radial instead of humming like a fridge.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const tremolo = ctx.createOscillator();
    tremolo.frequency.value = 11;
    const tremoloGain = ctx.createGain();
    tremoloGain.gain.value = 0.35;
    tremolo.connect(tremoloGain);
    tremoloGain.connect(engineGain.gain);
    engineOsc.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start(); engineOsc2.start(); tremolo.start();
    engineOsc._partner = engineOsc2;
    engineOsc._tremolo = tremolo;

    // Wind: filtered noise, gain follows airspeed.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    noise.start();
  }

  function blip(frequency, seconds, type = 'sine', volume = 0.22, slideTo = null) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + seconds);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start();
    osc.stop(ctx.currentTime + seconds + 0.02);
  }

  return {
    start: ensureStarted,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    updateEngine(throttle, speed, running) {
      if (!ctx) return;
      const rpm = running ? 34 + throttle * 74 : 0;
      engineOsc.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.08);
      engineOsc._partner.frequency.setTargetAtTime(rpm * 0.5 + 1.5, ctx.currentTime, 0.08);
      engineOsc._tremolo.frequency.setTargetAtTime(6 + throttle * 17, ctx.currentTime, 0.1);
      engineGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.11 : 0, ctx.currentTime, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.16, Math.max(0, (speed - 34)) * 0.0035), ctx.currentTime, 0.2);
    },
    ringChime(combo) { blip(660 + combo * 60, 0.35, 'sine', 0.2); blip(990 + combo * 60, 0.5, 'sine', 0.12); },
    parcelWhistle() { blip(1400, 0.9, 'sine', 0.1, 420); },
    touchdownThud(sinkRate) { blip(72, 0.28, 'sine', Math.min(0.5, 0.14 + sinkRate * 0.06), 38); },
    stallHorn() { blip(392, 0.16, 'square', 0.05); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.4, 'triangle', 0.18), i * 130)); },
    crashNoise() { blip(120, 0.7, 'sawtooth', 0.3, 30); },
  };
}
