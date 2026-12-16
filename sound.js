/* Original music and sound effects for the orchard. No samples or network requests. */
(function () {
  'use strict';
  const Audio = window.AudioContext || window.webkitAudioContext;
  let ctx, fx, song, rustle, clock, unlocked = false, inBackground = document.hidden;
  let effectsOn = true, musicOn = false, step = 0, nextBeat = 0, tapIndex = 0;
  const recent = Object.create(null);
  const pitch = note => 440 * Math.pow(2, (note - 69) / 12);
  const ramp = (param, value, time, speed) => param.setTargetAtTime(value, time, speed);

  // Separate short, dark reflections give the plucked notes some air on phone speakers.
  function channel(output, delayTime, wet) {
    const input = ctx.createGain(), volume = ctx.createGain(), delay = ctx.createDelay(0.5);
    const shade = ctx.createBiquadFilter(), echo = ctx.createGain();
    volume.gain.value = 0;
    delay.delayTime.value = delayTime;
    shade.type = "lowpass";
    shade.frequency.value = 2400;
    echo.gain.value = wet;
    input.connect(volume);
    input.connect(delay);
    delay.connect(shade);
    shade.connect(echo);
    echo.connect(volume);
    volume.connect(output);
    return {input, volume, sources: new Set()};
  }
  function init() {
    ctx = new Audio();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.knee.value = 9;
    limiter.ratio.value = 3;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.16;
    limiter.connect(ctx.destination);
    fx = channel(limiter, 0.115, 0.115);
    song = channel(limiter, 0.229, 0.16);
    rustle = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.6), ctx.sampleRate);
    const data = rustle.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    // A silent sample, started in the input event, also primes older mobile browsers.
    const silent = ctx.createBufferSource();
    silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    silent.connect(ctx.destination);
    silent.start();
  }
  function cancel(bus, fade) {
    bus.sources.forEach(src => { try { src.stop(ctx.currentTime + fade); } catch (_) {} });
    bus.sources.clear();
  }
  function output(bus, source, node, when, length, level, pan, rise) {
    if (bus.sources.size >= (bus===fx ? 60 : 40)) return;
    const env = ctx.createGain();
    let panner;
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(level, when + rise);
    env.gain.exponentialRampToValueAtTime(level * 0.32, when + rise + (length - rise) * 0.27);
    env.gain.exponentialRampToValueAtTime(0.00003, when + length);
    node.connect(env);
    if (pan && ctx.createStereoPanner) {
      const p = panner = ctx.createStereoPanner();
      p.pan.value = pan;
      env.connect(p);
      p.connect(bus.input);
    } else env.connect(bus.input);
    bus.sources.add(source);
    source.onended = () => {
      bus.sources.delete(source);source.onended = null;
      source.disconnect();if(node!==source)node.disconnect();env.disconnect();
      if(panner)panner.disconnect();
    };
    source.start(when);
    source.stop(when + length + 0.01);
  }
  function tone(bus, t, hz, len, vol, pan, from, rise = 0.005) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(from || hz, t);
    if (from) osc.frequency.exponentialRampToValueAtTime(hz, t + Math.min(0.095, len * 0.27));
    output(bus, osc, osc, t, len, vol, pan, rise);
  }
  function brush(bus, t, hz, len, vol, pan, rise = 0.008) {
    const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    noise.buffer = rustle;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(hz, t);
    filter.frequency.exponentialRampToValueAtTime(hz * 0.47, t + len);
    filter.Q.value = 1.3;
    noise.connect(filter);
    output(bus, noise, filter, t, len, vol, pan, rise);
  }
  // Slightly stretched overtones decay before the fundamental, like plucked strings.
  function pluck(bus, t, note, vol, len, pan = 0) {
    const f = pitch(note);
    tone(bus, t, f, len, vol, pan, f * 1.012);
    tone(bus, t, f * 2.003, len * 0.53, vol * 0.31, pan);
    tone(bus, t, f * 3.015, len * 0.24, vol * 0.125, pan);
  }
  function bell(t, note, vol, len, pan) {
    const f = pitch(note);
    tone(fx, t, f, len, vol, pan, null, 0.009);
    tone(fx, t + 0.004, f * 1.006, len * 0.9, vol * 0.32, pan, null, 0.012);
    tone(fx, t, f * 2.58, len * 0.23, vol * 0.14, pan);
  }
  function bubble(t, note, vol, pan) {
    const f = pitch(note);
    tone(fx, t, f, 0.151, vol, pan, f * 0.48);
    tone(fx, t, f * 2, 0.082, vol * 0.26, pan, f * 1.16);
    brush(fx, t, 1920, 0.046, vol * 0.43, pan, 0.002);
  }

  // “Morning in the orchard”. Each bar has eight gently swung eighth notes.
  const chords = {
    D: [38, 50, 57, 66], B: [35, 50, 54, 57], G: [43, 50, 59, 62],
    A: [45, 52, 57, 64], E: [40, 52, 55, 59], F: [42, 49, 57, 62]
  };
  const scale = [57, 59, 62, 64, 66, 69, 71, 74, 76, 78];
  const score = [
    'D..234.5.', 'B6..545..', 'G42.31.2.', 'A3.....0.',
    'D2.4.5.65', 'B4..32.0.', 'G1.32..1.', 'D2.......',
    'F..454.5.', 'B6.75..4.', 'G5..42.1.', 'A3....23.',
    'D4.52..5.', 'E6.537..6', 'A5.43..0.', 'D2.......',
    'G7...6.5.', 'A3.5...23', 'F4..245..', 'B6....5.4',
    'G2.1...23', 'D4.5.7..5', 'E6.53..2.', 'A3.......',
    'D..234.5.', 'B6..545..', 'G42.31.2.', 'A3...5.6.',
    'D7..54.2.', 'G1.32..6.', 'A5..43.0.', 'D2.......'
  ];
  const beat = 60 / 80;
  function musicNote(i, t) {
    const bar = Math.floor(i / 8) % score.length, pos = i % 8, line = score[bar];
    const chord = chords[line[0]], digit = line[pos + 1], rest = bar % 8 === 7;
    if (pos === 0 || (pos === 4 && !rest)) {
      const root = pos ? chord[1] : chord[0];
      pluck(song, t, root, pos ? 0.085 : 0.14, 1.58, -0.08);
      if (!pos) tone(song, t, pitch(root + 12), 1.9, 0.058, -0.08, null, 0.046);
    }
    if ((pos === 2 || pos === 6) && !rest) {
      pluck(song, t, chord[2], 0.045, 1.12, -0.31);
      pluck(song, t + 0.044, chord[3], 0.035, 1.06, 0.24);
      if (bar >= 4 && bar < 28) {
        brush(song, t, 2940, 0.16, 0.057, 0.24);
        tone(song, t, 362, 0.107, 0.034, 0.24, 493);
      }
    }
    if (digit !== '.') {
      const short = pos < 7 && line[pos + 2] !== '.';
      const note = scale[Number(digit)], vol = pos % 2 ? 0.091 : 0.12;
      pluck(song, t, note, vol, short ? 0.72 : 1.51, 0.115);
      if (!short && bar >= 16 && bar < 24)
        tone(song, t + 0.015, pitch(note) * 0.997, 1.36, 0.047, -0.13, null, 0.125);
    } else if (!rest && pos === 5 && bar % 2 === 1) {
      pluck(song, t, chord[1] + 12, 0.042, 0.92, -0.26);
    }
  }
  function schedule() {
    if (!musicOn || inBackground || !ctx) return;
    const now = ctx.currentTime;
    if (nextBeat < now) nextBeat = now + 0.018;
    while (nextBeat < now + 0.2) {
      musicNote(step, nextBeat);
      nextBeat += beat * ((step % 2) ? 0.46 : 0.54);
      step=(step+1)%(8*score.length);
    }
  }
  function update() {
    if (!ctx) return;
    const now = ctx.currentTime, visible = !inBackground;
    fx.volume.gain.cancelScheduledValues(now);
    song.volume.gain.cancelScheduledValues(now);
    ramp(fx.volume.gain, visible && effectsOn ? 0.87 : 0, now, 0.008);
    ramp(song.volume.gain, visible && musicOn ? 0.43 : 0, now, 0.028);
    if (!visible || !effectsOn) cancel(fx, visible ? 0.04 : 0);
    if (!visible || !musicOn) {
      clearInterval(clock);
      clock = null;
      cancel(song, visible ? 0.11 : 0);
    } else if (clock == null) {
      nextBeat = now + 0.04;
      schedule();
      clock = setInterval(schedule, 85);
    }
  }
  function unlock() {
    unlocked = true;
    if (!Audio || inBackground || (!effectsOn && !musicOn)) return;
    try {
      if (!ctx || ctx.state === 'closed') {
        init();
        update();
      }
      if (ctx.state !== 'running') {
        const pending = ctx.resume();
        if (pending) pending.catch(() => {});
      }
    } catch (_) { ctx = null; }
  }
  function set(sfx = true, music = false) {
    effectsOn = !!sfx;
    musicOn = !!music;
    if (unlocked && (!ctx || ctx.state !== "running")) unlock();
    update();
  }
  function background(hidden) {
    if (inBackground === hidden) return;
    inBackground = hidden;
    if (!ctx) return;
    if (!hidden && unlocked) unlock();
    update();
    if (hidden) {
      try {
        const pending = ctx.suspend();
        if (pending) pending.catch(() => {});
      } catch (_) {}
    }
  }
  document.addEventListener('visibilitychange', () => background(document.hidden));
  window.addEventListener('pagehide', () => background(true));
  window.addEventListener('pageshow', () => background(document.hidden));

  const intervals = {tap: 0.044, fall: 0.14, collect: 0.075, star: 0.06, match: 0.05};
  const run = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83];
  function play(name, n = 1) {
    if (!ctx || !effectsOn || inBackground || ctx.state === 'closed') return;
    const t = ctx.currentTime + 0.006;
    if (t - recent[name] < (intervals[name] || 0.035)) return;
    recent[name] = t;
    const depth = Math.max(0, Math.min(6, (n | 0) - 1));
    if (musicOn && (name === 'win' || name === 'cheer' || name === 'special' || name === 'burst')) {
      song.volume.gain.cancelScheduledValues(t);
      ramp(song.volume.gain, 0.22, t, 0.028);
      ramp(song.volume.gain, 0.43, t + (name === 'win' ? 1.44 : 0.51), 0.18);
    }
    switch (name) {
      case 'tap':
        bubble(t, [69, 71, 69, 66][tapIndex++ % 4], 0.115, 0);
        break;
      case 'swap':
        brush(fx, t, 1590, 0.2, 0.16, 0, 0.052);
        bubble(t, 62, 0.095, -0.16);
        bubble(t + 0.074, 66, 0.103, 0.16);
        break;
      case 'wrong':
        tone(fx, t, 294, 0.154, 0.127, -0.07, 370);
        tone(fx, t + 0.115, 220, 0.253, 0.125, 0.07, 292);
        break;
      case 'match':
        for (let k = 0; k < 3; k++)
          bubble(t + k * 0.057, run[depth + k], 0.158 - k * 0.015, (k - 1) * 0.23);
        pluck(fx, t + 0.037, run[depth] - 12, 0.102, 0.51, -0.08);
        bell(t + 0.12, run[depth + 2], 0.092, 0.66, 0.09);
        if (depth) bell(t + 0.19, run[depth + 3], 0.065, 0.76, -0.17);
        break;
      case 'burst':
        tone(fx, t, 105, 0.32, 0.15, 0, 240);
        brush(fx, t, 1080, 0.28, 0.18, 0, 0.065);
        [62, 69, 74].forEach((v, i) => {
          bubble(t + i * 0.054, v, 0.13, (i - 1) * 0.24);
          bell(t + 0.12 + i * 0.06, v + 5, 0.085, 0.62, (1 - i) * 0.22);
        });
        break;
      case 'special':
        brush(fx, t, 2600, 0.46, 0.23, 0, 0.102);
        tone(fx, t, 112, 0.48, 0.164, 0, 278);
        [57, 62, 66, 69, 74, 78].forEach((v, i) =>
          bell(t + i * 0.061, v, 0.115 - i * 0.008, 0.81, (i - 2.5) * 0.14));
        break;
      case 'fall':
        tone(fx, t, 177, 0.134, 0.089, -0.11, 240);
        tone(fx, t + 0.052, 235, 0.108, 0.065, 0.11, 318);
        brush(fx, t, 1280, 0.11, 0.105, 0);
        break;
      case 'win': {
        const stars = Math.min(3, depth + 1);
        [50, 57, 62, 66, 69, 74].forEach((v, i) =>
          pluck(fx, t + i * 0.099, v, 0.151, 0.85, i % 2 ? 0.14 : -0.14));
        [50, 57, 66, 74].forEach((v, i) =>
          bell(t + 0.823 + i * 0.033, v, 0.129, 1.68, i % 2 ? 0.16 : -0.16));
        for (let i = 0; i < stars; i++)
          bell(t + 1.09 + i * 0.126, [74, 78, 81][i], 0.072, 1.08, 0.16 - i * 0.16);
        break;
      }
      case 'shuffle':
        [62, 69, 66, 71, 69, 74].forEach((v, i) =>
          bubble(t + i * 0.068, v, 0.092, i % 2 ? 0.26 : -0.26));
        brush(fx, t, 2290, 0.52, 0.195, -0.1, 0.127);
        break;
      case 'hint':
        bell(t, 69, 0.104, 0.765, -0.08);
        bell(t + 0.17, 76, 0.095, 0.917, 0.08);
        break;
      case 'collect':
        pluck(fx, t, run[4 + depth % 4], 0.096, 0.325, 0.08);
        break;
      case 'star':
        bell(t, [74, 78, 81][Math.min(depth, 2)], 0.125, 0.94, 0);
        break;
      case 'undo':
        brush(fx, t, 1830, 0.28, 0.131, 0, 0.145);
        [69, 66, 62].forEach((v, i) => pluck(fx, t + i * 0.077, v, 0.11, 0.33));
        break;
      case 'cheer':
        [62, 66, 69, 74].forEach((v, i) => pluck(fx, t + i * 0.092, v, 0.119, 0.72));
        bell(t + 0.276, 78, 0.077, 0.865, 0);
        break;
    }
  }
  window.OrchardAudio = { unlock, set, play };
}());
