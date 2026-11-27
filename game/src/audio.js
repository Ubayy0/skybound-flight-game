// Synthesised sound for Skybound Flight: no audio files, only the Web Audio
// API. The engine is a pair of detuned oscillators through a low-pass filter
// whose pitch follows throttle and speed; the wind is looped noise whose
// loudness follows airspeed; rings, landings and crashes are short envelopes.
// Everything starts on the first user gesture, so the page stays silent
// until the pilot is in the seat. M toggles mute.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOscA = null;
  let engineOscB = null;
  let engineFilter = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return true;
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return false;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: two saws a few hertz apart, muffled by a low-pass.
    engineOscA = ctx.createOscillator();
    engineOscB = ctx.createOscillator();
    engineOscA.type = 'sawtooth';
    engineOscB.type = 'sawtooth';
    engineOscB.detune.value = 7;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineFilter.Q.value = 1.2;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOscA.connect(engineFilter);
    engineOscB.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOscA.start();
    engineOscB.start();

    // Wind: white noise through a band-pass, quiet on the ground.
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSource.start();

    started = true;
    return true;
  }

  /** Call on every user gesture; resumes a suspended context too. */
  function unlock() {
    if (ensure() && ctx.state === 'suspended') void ctx.resume();
  }

  /** Continuous engine and wind levels from the flight state, each frame. */
  function update(plane) {
    if (!started) return;
    const now = ctx.currentTime;
    const rpm = 52 + plane.throttle * 68 + plane.speed * 0.35;
    engineOscA.frequency.setTargetAtTime(rpm, now, 0.08);
    engineOscB.frequency.setTargetAtTime(rpm * 1.5, now, 0.08);
    engineFilter.frequency.setTargetAtTime(320 + plane.throttle * 900, now, 0.1);
    const running = plane.fuelEmpty ? 0 : 0.05 + plane.throttle * 0.075;
    engineGain.gain.setTargetAtTime(running, now, 0.1);
    windGain.gain.setTargetAtTime(Math.min(0.16, plane.speed * 0.0016), now, 0.15);
    windFilter.frequency.setTargetAtTime(420 + plane.speed * 9, now, 0.15);
  }

  function blip(frequency, at, duration, volume, type = 'sine') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  /** Two-note chime when the plane threads a ring. */
  function ring() {
    if (!ensure()) return;
    const now = ctx.currentTime;
    blip(880, now, 0.28, 0.22);
    blip(1318, now + 0.09, 0.34, 0.2);
  }

  /** A soft thud for a good touchdown. */
  function touchdown() {
    if (!ensure()) return;
    const now = ctx.currentTime;
    blip(96, now, 0.22, 0.5, 'sine');
    blip(190, now, 0.12, 0.16, 'triangle');
  }

  /** Noise burst plus a falling tone for a crash. */
  function crash() {
    if (!ensure()) return;
    const now = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.25, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    osc.connect(og);
    og.connect(master);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  /** A short warning beep (stall, low fuel). */
  function warn() {
    if (!ensure()) return;
    blip(1180, ctx.currentTime, 0.09, 0.12, 'square');
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.value = muted ? 0 : 0.5;
  }

  return { unlock, update, ring, touchdown, crash, warn, setMuted, isMuted: () => muted };
}
