/**
 * Game sounds and background music, synthesized with the Web Audio API (no audio files to download).
 * Browsers only allow audio after a user gesture, so the context is created/resumed on the first tap
 * (see SoundControls). Everything here is a no-op on the server or without Web Audio support.
 */

/* ------------------------------ settings ------------------------------ */

export type SoundSettings = { music: boolean; sfx: boolean };

const KEY = "amigo-secreto:sound";
const DEFAULTS: SoundSettings = { music: true, sfx: true };
let settings: SoundSettings = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) settings = { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    // storage blocked (private mode): keep the defaults
  }
}

export function getSettings(): SoundSettings {
  load();
  return settings;
}

export const getServerSettings = () => DEFAULTS;

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setSettings(patch: Partial<SoundSettings>) {
  load();
  settings = { ...settings, ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // not persisted, still applies for this visit
  }
  if (patch.music === true) startMusic();
  if (patch.music === false) stopMusic();
  listeners.forEach((fn) => fn());
}

/* ------------------------------ audio graph ------------------------------ */

let ctx: AudioContext | null = null;
let sfxBus: GainNode;
let musicBus: GainNode;
let noiseBuffer: AudioBuffer;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.7;
    sfxBus.connect(comp);
    musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    musicBus.connect(comp);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Call from a user gesture: unlocks audio and starts the music if it's on. */
export function unlockAudio() {
  if (!audio()) return;
  if (getSettings().music) startMusic();
}

type ToneOpts = {
  type?: OscillatorType;
  vol?: number;
  attack?: number;
  slideTo?: number;
  dest?: AudioNode;
};

function tone(freq: number, at: number, dur: number, o: ToneOpts = {}) {
  const c = ctx!;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(freq, at);
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, at + dur);
  const vol = o.vol ?? 0.25;
  const attack = o.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(o.dest ?? sfxBus);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

/** Filtered noise burst: whooshes, card slides, sleigh-bell ticks. */
function noise(
  at: number,
  dur: number,
  o: { from: number; to?: number; vol?: number; q?: number; type?: BiquadFilterType; dest?: AudioNode },
) {
  const c = ctx!;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  const f = c.createBiquadFilter();
  f.type = o.type ?? "bandpass";
  f.Q.value = o.q ?? 1.2;
  f.frequency.setValueAtTime(o.from, at);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, at + dur);
  const g = c.createGain();
  const vol = o.vol ?? 0.3;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(o.dest ?? sfxBus);
  src.start(at, Math.random() * 0.5);
  src.stop(at + dur + 0.05);
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A soft bell: sine + quiet inharmonic partials. */
function bell(midi: number, at: number, dur = 1.2, vol = 0.18, dest?: AudioNode) {
  const f = hz(midi);
  tone(f, at, dur, { vol, dest });
  tone(f * 2.76, at, dur * 0.5, { vol: vol * 0.25, dest });
  tone(f * 5.4, at, dur * 0.25, { vol: vol * 0.1, dest });
}

/* ------------------------------ sound effects ------------------------------ */

function sfx(play: (now: number) => void) {
  if (!getSettings().sfx) return;
  const c = audio();
  if (!c) return;
  play(c.currentTime + 0.01);
}

export const sounds = {
  /** Generic button tap. */
  click: () =>
    sfx((t) => {
      tone(620, t, 0.07, { type: "square", vol: 0.06, slideTo: 900 });
      tone(1240, t, 0.05, { type: "triangle", vol: 0.05 });
    }),
  /** Card turning over (single flip). */
  flip: () => sfx((t) => noise(t, 0.28, { from: 700, to: 3200, vol: 0.35 })),
  /** Card turning back face down. */
  flipBack: () => sfx((t) => noise(t, 0.3, { from: 3000, to: 600, vol: 0.3 })),
  /** Reveal: spinning whooshes slowing down, then a sparkling fanfare when the card lands. */
  reveal: (land = 0.93) =>
    sfx((t) => {
      [0, 0.16, 0.36, 0.62].forEach((d, i) => noise(t + d, 0.22 + i * 0.05, { from: 900, to: 3500, vol: 0.32 }));
      const l = t + land;
      noise(l - 0.05, 0.5, { from: 6000, type: "highpass", vol: 0.25 }); // confetti pop
      [72, 76, 79, 84, 88].forEach((m, i) => tone(hz(m), l + i * 0.07, 0.35, { type: "triangle", vol: 0.16 }));
      bell(96, l + 0.35, 1.4, 0.12);
      [0, 1, 2, 3, 4, 5].forEach((i) => bell(91 + ((i * 5) % 12), l + 0.2 + i * 0.09 + Math.random() * 0.05, 0.5, 0.05));
    }),
  /** Choosing a face-down card from the spread. */
  pick: () =>
    sfx((t) => {
      noise(t, 0.18, { from: 1800, to: 900, vol: 0.3 });
      tone(880, t + 0.05, 0.12, { type: "triangle", vol: 0.12 });
      tone(1320, t + 0.12, 0.2, { type: "triangle", vol: 0.1 });
    }),
  /** A new anonymous message arrived. */
  notify: () =>
    sfx((t) => {
      bell(88, t, 0.6, 0.14);
      bell(93, t + 0.12, 0.8, 0.12);
    }),
  /** Message sent. */
  send: () =>
    sfx((t) => {
      tone(500, t, 0.16, { type: "sine", vol: 0.15, slideTo: 1100 });
      noise(t, 0.18, { from: 1500, to: 5000, vol: 0.12 });
    }),
  /** Big success (draw done, cards released). */
  success: () =>
    sfx((t) => {
      [67, 72, 76, 79].forEach((m, i) => tone(hz(m), t + i * 0.1, 0.3, { type: "square", vol: 0.07 }));
      tone(hz(84), t + 0.4, 0.8, { type: "triangle", vol: 0.16 });
      bell(91, t + 0.42, 1.2, 0.1);
    }),
  /** Something went wrong. */
  error: () =>
    sfx((t) => {
      tone(240, t, 0.16, { type: "square", vol: 0.07, slideTo: 200 });
      tone(180, t + 0.15, 0.25, { type: "square", vol: 0.07, slideTo: 140 });
    }),
};

/* ------------------------------ background music ------------------------------ */

// An original, cheerful 8-bar loop (C - Am - F - G - C - Am - Dm - G), 8 eighth-notes per bar.
const BPM = 112;
const EIGHTH = 60 / BPM / 2;
const STEPS = 64;
// [bar, eighth in bar, midi note, length in eighths]
const MELODY: [number, number, number, number][] = [
  [0, 0, 76, 2], [0, 2, 79, 2], [0, 4, 81, 1], [0, 5, 79, 1], [0, 6, 76, 2],
  [1, 0, 72, 2], [1, 2, 76, 2], [1, 4, 74, 4],
  [2, 0, 72, 1], [2, 1, 74, 1], [2, 2, 77, 2], [2, 4, 81, 2], [2, 6, 79, 2],
  [3, 0, 79, 2], [3, 2, 77, 1], [3, 3, 76, 1], [3, 4, 74, 4],
  [4, 0, 76, 2], [4, 2, 79, 2], [4, 4, 84, 2], [4, 6, 83, 1], [4, 7, 81, 1],
  [5, 0, 79, 2], [5, 2, 76, 2], [5, 4, 81, 4],
  [6, 0, 77, 2], [6, 2, 81, 1], [6, 3, 79, 1], [6, 4, 77, 2], [6, 6, 74, 2],
  [7, 0, 74, 2], [7, 2, 71, 2], [7, 4, 67, 4],
];
const CHORDS = [
  [48, 60, 64, 67], // C
  [45, 57, 60, 64], // Am
  [41, 57, 60, 65], // F
  [43, 55, 59, 62], // G
  [48, 60, 64, 67], // C
  [45, 57, 60, 64], // Am
  [38, 57, 62, 65], // Dm
  [43, 55, 59, 62], // G
];

let timer: ReturnType<typeof setInterval> | null = null;
let step = 0;
let nextAt = 0;

function scheduleStep(s: number, at: number) {
  const bar = Math.floor(s / 8);
  const pos = s % 8;
  const [bass, ...triad] = CHORDS[bar];
  // bass: root on 1 and 3, fifth on the "and" of 2
  if (pos === 0 || pos === 4) tone(hz(bass), at, EIGHTH * 1.8, { type: "triangle", vol: 0.32, dest: musicBus });
  if (pos === 3 || pos === 7) tone(hz(bass + 7), at, EIGHTH * 0.9, { type: "triangle", vol: 0.2, dest: musicBus });
  // soft chord stabs on the off-beats
  if (pos % 2 === 1) triad.forEach((m) => tone(hz(m), at, EIGHTH * 0.8, { type: "sine", vol: 0.045, dest: musicBus }));
  // sleigh-bell shimmer
  noise(at, 0.06, { from: 9000, type: "highpass", vol: pos % 2 ? 0.05 : 0.025, dest: musicBus });
  // melody (a gentle square lead doubled by a bell an octave up)
  for (const [b, p, m, len] of MELODY) {
    if (b === bar && p === pos) {
      tone(hz(m), at, EIGHTH * len * 0.95, { type: "square", vol: 0.05, attack: 0.01, dest: musicBus });
      tone(hz(m), at, EIGHTH * len, { type: "triangle", vol: 0.1, dest: musicBus });
      if (len >= 2) bell(m + 12, at, EIGHTH * len, 0.03, musicBus);
    }
  }
}

export function startMusic() {
  const c = audio();
  if (!c || timer) return;
  musicBus.gain.cancelScheduledValues(c.currentTime);
  musicBus.gain.setTargetAtTime(0.35, c.currentTime, 0.8); // fade in
  nextAt = c.currentTime + 0.1;
  timer = setInterval(() => {
    // look ahead 150ms so timing stays tight even if the main thread hiccups
    while (nextAt < c.currentTime + 0.15) {
      scheduleStep(step, nextAt);
      step = (step + 1) % STEPS;
      nextAt += EIGHTH;
    }
  }, 30);
}

export function stopMusic() {
  if (!ctx || !timer) return;
  clearInterval(timer);
  timer = null;
  musicBus.gain.cancelScheduledValues(ctx.currentTime);
  musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.15); // fade out the notes already scheduled
}

/** Pause everything while the app is in the background, resume when it's back. */
export function setHidden(hidden: boolean) {
  if (!ctx) return;
  if (hidden) {
    stopMusic();
    void ctx.suspend();
  } else {
    void ctx.resume();
    if (getSettings().music) startMusic();
  }
}
