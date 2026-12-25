/* A small synth. onNote(midi, ms) fires as each note sounds so the page can light up. */
const Sound = (() => {
  let ctx, master, bus, clipNode, timers = [];
  let onNote = () => {};
  let onEnd = () => {};

  function wake() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.7;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function voice(midi, at, dur, out, kind) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    const pad = kind === 'pad';
    const env = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.6;
    if (pad) lp.frequency.value = 750;
    else {
      lp.frequency.setValueAtTime(Math.min(9000, f * 9), at);
      lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 2), at + dur);
    }
    const peak = pad ? 0.07 : 0.24;
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(peak, at + (pad ? 0.25 : 0.008));
    if (pad) env.gain.setValueAtTime(peak, at + Math.max(0.3, dur - 0.7));
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    lp.connect(env).connect(out);
    for (const [type, mult, cents] of pad ? [['sawtooth', 1, -7], ['sawtooth', 1, 7]] : [['triangle', 1, 0], ['sine', 2, 3]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mult;
      o.detune.value = cents;
      o.connect(lp);
      o.start(at);
      o.stop(at + dur + 0.05);
    }
  }

  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
    if (bus) {
      bus.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      bus = null;
      clipNode?.stop(ctx.currentTime + 0.2);
      clipNode = null;
    }
    onEnd();
  }

  /* events: [{ midi, at, dur, kind }] in seconds from now.
     clip: { buffer, rate, dur } plays a recording alongside them. */
  function play(events, clip) {
    wake();
    stop();
    bus = ctx.createGain();
    bus.connect(master);
    const t0 = ctx.currentTime + 0.06;
    let end = 0;
    for (const e of events) {
      voice(e.midi, t0 + e.at, e.dur, bus, e.kind);
      if (e.kind !== 'pad') timers.push(setTimeout(() => onNote(e.midi, Math.min(e.dur, 0.5) * 1000), (e.at + 0.06) * 1000));
      end = Math.max(end, e.at + e.dur);
    }
    if (clip) {
      const src = clipNode = ctx.createBufferSource(), level = ctx.createGain();
      src.buffer = clip.buffer;
      src.playbackRate.value = clip.rate; // pitched the way a sampler does it: speed changes too
      level.gain.setValueAtTime(0.8, t0 + Math.max(0, clip.dur - 0.4));
      level.gain.linearRampToValueAtTime(0, t0 + clip.dur);
      src.connect(level).connect(bus);
      src.start(t0);
      src.stop(t0 + clip.dur);
      end = Math.max(end, clip.dur);
    }
    timers.push(setTimeout(() => { timers = []; onEnd(); }, end * 1000));
  }

  function tap(midi) {
    wake();
    voice(midi, ctx.currentTime + 0.005, 0.9, master, 'lead');
    onNote(midi, 260);
  }

  return {
    play, stop, tap,
    set onNote(f) { onNote = f; },
    set onEnd(f) { onEnd = f; },
  };
})();
