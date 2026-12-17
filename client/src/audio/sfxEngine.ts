export type SfxName =
  | 'stamp_hired'
  | 'buzzer_reject'
  | 'eject_boing'
  | 'trapdoor_fall'
  | 'ordal_fanfare'
  | 'phk_siren'
  | 'fist_punch'
  | 'anvil_crush'
  | 'crane_winch'
  | 'tornado_whoosh'
  | 'chaos_disco'
  | 'chaos_bonus'
  | 'chaos_blackout_slam'
  | 'chaos_switch_on'
  | 'follow_lanyard'
  | 'ufo_warble'
  | 'bowling_roll'
  | 'bowling_crash'
  | 'hired_fanfare'
  | 'ordal_fanfare_big'
  | 'spill_dingdong'
  | 'spill_drama'
  | 'spill_boom'
  | 'spill_gasp'
  | 'spill_buzzer'
  | 'spill_boing'
  | 'spill_powerdown'
  | 'button_press'
  | 'desk_slam'
  | 'bass_drop'
  | 'vine_boom'
  | 'slide_whistle'
  | 'whoosh'
  | 'bouquet_sparkle'
  | 'flying_kiss'
  | 'salto_flip';

let sharedAudioCtx: AudioContext | null = null;
let activeChaosBusGain: GainNode | null = null;
let masterBusGain: GainNode | null = null;
let masterLimiter: DynamicsCompressorNode | null = null;
const customBufferCache = new Map<SfxName, AudioBuffer | 'procedural'>([
  ['fist_punch', 'procedural'],
  ['anvil_crush', 'procedural'],
  ['crane_winch', 'procedural'],
  ['tornado_whoosh', 'procedural'],
  ['chaos_disco', 'procedural'],
  ['chaos_bonus', 'procedural'],
  ['chaos_blackout_slam', 'procedural'],
  ['chaos_switch_on', 'procedural'],
  ['follow_lanyard', 'procedural'],
  ['ufo_warble', 'procedural'],
  ['bowling_roll', 'procedural'],
  ['bowling_crash', 'procedural'],
  ['hired_fanfare', 'procedural'],
  ['ordal_fanfare_big', 'procedural'],
  ['spill_dingdong', 'procedural'],
  ['spill_drama', 'procedural'],
  ['spill_boom', 'procedural'],
  ['spill_gasp', 'procedural'],
  ['spill_buzzer', 'procedural'],
  ['spill_boing', 'procedural'],
  ['spill_powerdown', 'procedural'],
  ['button_press', 'procedural'],
  ['desk_slam', 'procedural'],
  ['bass_drop', 'procedural'],
  ['vine_boom', 'procedural'],
  ['slide_whistle', 'procedural'],
  ['whoosh', 'procedural'],
  ['bouquet_sparkle', 'procedural'],
  ['flying_kiss', 'procedural'],
  ['salto_flip', 'procedural'],
]);

export function getMasterBus(ctx: AudioContext): AudioNode {
  if (!masterBusGain || !masterLimiter) {
    masterBusGain = ctx.createGain();
    masterBusGain.gain.value = 0.9;
    masterLimiter = ctx.createDynamicsCompressor();
    masterLimiter.threshold.setValueAtTime(-3, ctx.currentTime);
    masterLimiter.knee.setValueAtTime(12, ctx.currentTime);
    masterLimiter.ratio.setValueAtTime(12, ctx.currentTime);
    masterLimiter.attack.setValueAtTime(0.001, ctx.currentTime);
    masterLimiter.release.setValueAtTime(0.22, ctx.currentTime);
    masterBusGain.connect(masterLimiter);
    masterLimiter.connect(ctx.destination);
  }
  return masterBusGain;
}
const pendingProbeMap = new Map<SfxName, Promise<AudioBuffer | 'procedural'>>();

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      sharedAudioCtx = new Ctx();
    }
  }
  return sharedAudioCtx;
}

export async function unlockAudioEngine(): Promise<AudioContext | null> {
  const ctx = getSharedAudioContext();
  if (!ctx) return null;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  } catch {
    // ignore browser autoplay errors
  }
  return ctx;
}

async function resolveCustomMp3Buffer(
  ctx: AudioContext,
  name: SfxName
): Promise<AudioBuffer | 'procedural'> {
  const cached = customBufferCache.get(name);
  if (cached) return cached;

  const existingProbe = pendingProbeMap.get(name);
  if (existingProbe) return existingProbe;

  const probe = (async (): Promise<AudioBuffer | 'procedural'> => {
    try {
      const res = await fetch(`/sfx/${name}.mp3`, { method: 'GET' });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      // Pastikan bukan fallback index.html dari Vite SPA
      if (!res.ok || !contentType.includes('audio')) {
        customBufferCache.set(name, 'procedural');
        return 'procedural';
      }
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength === 0) {
        customBufferCache.set(name, 'procedural');
        return 'procedural';
      }
      const decoded = await ctx.decodeAudioData(arrayBuf);
      customBufferCache.set(name, decoded);
      return decoded;
    } catch {
      customBufferCache.set(name, 'procedural');
      return 'procedural';
    } finally {
      pendingProbeMap.delete(name);
    }
  })();

  pendingProbeMap.set(name, probe);
  return probe;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function synthStampHired(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Heavy JEDUG stamp impact
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'triangle';
  sub.frequency.setValueAtTime(165, now);
  sub.frequency.exponentialRampToValueAtTime(38, now + 0.18);
  subGain.gain.setValueAtTime(0.65, now);
  subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
  sub.connect(subGain).connect(getMasterBus(ctx));
  sub.start(now);
  sub.stop(now + 0.25);

  // Crisp paper-slap noise burst
  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, 0.12);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1100, now);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.35, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  noise.connect(filter).connect(noiseGain).connect(getMasterBus(ctx));
  noise.start(now);

  // Positive bright confirmation ding right after stamp
  const ding = ctx.createOscillator();
  const dingGain = ctx.createGain();
  ding.type = 'sine';
  ding.frequency.setValueAtTime(880, now + 0.08);
  ding.frequency.setValueAtTime(1174.66, now + 0.16);
  dingGain.gain.setValueAtTime(0.001, now);
  dingGain.gain.setValueAtTime(0.22, now + 0.08);
  dingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
  ding.connect(dingGain).connect(getMasterBus(ctx));
  ding.start(now + 0.08);
  ding.stop(now + 0.44);
}

function synthBuzzerReject(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Dual-pulse "TE-TOT" harsh game-show buzzer
  const pulses: [number, number, number][] = [
    [0, 0.16, 150],
    [0.2, 0.48, 130],
  ];

  pulses.forEach(([startOffset, endOffset, baseFreq]) => {
    [baseFreq, baseFreq * 1.045].forEach((freq) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now + startOffset);
      gain.gain.setValueAtTime(0.22, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.01, now + endOffset);
      osc.connect(filter).connect(gain).connect(getMasterBus(ctx));
      osc.start(now + startOffset);
      osc.stop(now + endOffset + 0.02);
    });
  });
}

function synthEjectBoing(ctx: AudioContext): void {
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(860, now + 0.28);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.58);

  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(26, now);
  lfoGain.gain.setValueAtTime(55, now);
  lfo.connect(lfoGain).connect(osc.frequency);

  gain.gain.setValueAtTime(0.45, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

  osc.connect(gain).connect(getMasterBus(ctx));
  lfo.start(now);
  osc.start(now);
  lfo.stop(now + 0.62);
  osc.stop(now + 0.62);
}

function synthTrapdoorFall(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Falling whistle glide
  const whistle = ctx.createOscillator();
  const whistleGain = ctx.createGain();
  whistle.type = 'sine';
  whistle.frequency.setValueAtTime(760, now);
  whistle.frequency.exponentialRampToValueAtTime(105, now + 0.72);
  whistleGain.gain.setValueAtTime(0.28, now);
  whistleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
  whistle.connect(whistleGain).connect(getMasterBus(ctx));
  whistle.start(now);
  whistle.stop(now + 0.76);

  // Air whoosh noise
  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, 0.55);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1400, now);
  filter.frequency.exponentialRampToValueAtTime(240, now + 0.52);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.26, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
  noise.connect(filter).connect(noiseGain).connect(getMasterBus(ctx));
  noise.start(now);
}

function synthOrdalFanfare(ctx: AudioContext): void {
  const now = ctx.currentTime;
  // Golden triumphant C-major arpeggio (C5 - E5 - G5 - C6)
  const notes = [523.25, 659.25, 783.99, 1046.5];

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.1;
    const dur = idx === notes.length - 1 ? 0.65 : 0.25;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.28, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain).connect(getMasterBus(ctx));
    osc.start(start);
    osc.stop(start + dur + 0.02);
  });
}

function synthPhkSiren(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(440, now);
  osc.frequency.linearRampToValueAtTime(880, now + 0.28);
  osc.frequency.linearRampToValueAtTime(420, now + 0.56);
  osc.frequency.linearRampToValueAtTime(900, now + 0.84);
  osc.frequency.linearRampToValueAtTime(380, now + 1.15);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1800, now);

  gain.gain.setValueAtTime(0.28, now);
  gain.gain.setValueAtTime(0.28, now + 0.95);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 1.18);

  osc.connect(filter).connect(gain).connect(getMasterBus(ctx));
  osc.start(now);
  osc.stop(now + 1.2);
}

function synthFistPunch(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Quick spring zip before impact
  const zip = ctx.createOscillator();
  const zipGain = ctx.createGain();
  zip.type = 'triangle';
  zip.frequency.setValueAtTime(190, now);
  zip.frequency.exponentialRampToValueAtTime(620, now + 0.12);
  zipGain.gain.setValueAtTime(0.24, now);
  zipGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
  zip.connect(zipGain).connect(getMasterBus(ctx));
  zip.start(now);
  zip.stop(now + 0.14);

  // Heavy cartoon boxing glove punch impact at +0.12s
  const tHit = now + 0.12;
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(210, tHit);
  sub.frequency.exponentialRampToValueAtTime(36, tHit + 0.24);
  subGain.gain.setValueAtTime(0.72, tHit);
  subGain.gain.exponentialRampToValueAtTime(0.001, tHit + 0.28);
  sub.connect(subGain).connect(getMasterBus(ctx));
  sub.start(tHit);
  sub.stop(tHit + 0.29);

  const slap = ctx.createBufferSource();
  slap.buffer = createNoiseBuffer(ctx, 0.16);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(850, tHit);
  const slapGain = ctx.createGain();
  slapGain.gain.setValueAtTime(0.45, tHit);
  slapGain.gain.exponentialRampToValueAtTime(0.001, tHit + 0.15);
  slap.connect(filter).connect(slapGain).connect(getMasterBus(ctx));
  slap.start(tHit);
}

function synthAnvilCrush(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Short incoming drop whistle
  const drop = ctx.createOscillator();
  const dropGain = ctx.createGain();
  drop.type = 'sine';
  drop.frequency.setValueAtTime(580, now);
  drop.frequency.exponentialRampToValueAtTime(160, now + 0.16);
  dropGain.gain.setValueAtTime(0.22, now);
  dropGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
  drop.connect(dropGain).connect(getMasterBus(ctx));
  drop.start(now);
  drop.stop(now + 0.18);

  // Massive heavy stamp crush JEDUG at +0.16s
  const tSlam = now + 0.16;
  const thud = ctx.createOscillator();
  const thudGain = ctx.createGain();
  thud.type = 'triangle';
  thud.frequency.setValueAtTime(145, tSlam);
  thud.frequency.exponentialRampToValueAtTime(28, tSlam + 0.34);
  thudGain.gain.setValueAtTime(0.78, tSlam);
  thudGain.gain.exponentialRampToValueAtTime(0.001, tSlam + 0.38);
  thud.connect(thudGain).connect(getMasterBus(ctx));
  thud.start(tSlam);
  thud.stop(tSlam + 0.4);

  const crunch = ctx.createBufferSource();
  crunch.buffer = createNoiseBuffer(ctx, 0.22);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(680, tSlam);
  const crunchGain = ctx.createGain();
  crunchGain.gain.setValueAtTime(0.48, tSlam);
  crunchGain.gain.exponentialRampToValueAtTime(0.001, tSlam + 0.21);
  crunch.connect(filter).connect(crunchGain).connect(getMasterBus(ctx));
  crunch.start(tSlam);
}

function synthCraneWinch(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Metallic claw clamp CLANG at +0.26s
  const tClamp = now + 0.26;
  const clang = ctx.createOscillator();
  const clangGain = ctx.createGain();
  clang.type = 'square';
  clang.frequency.setValueAtTime(780, tClamp);
  clang.frequency.exponentialRampToValueAtTime(320, tClamp + 0.12);
  clangGain.gain.setValueAtTime(0.26, tClamp);
  clangGain.gain.exponentialRampToValueAtTime(0.001, tClamp + 0.14);
  clang.connect(clangGain).connect(getMasterBus(ctx));
  clang.start(tClamp);
  clang.stop(tClamp + 0.15);

  // Rising crane winch motor whirr hoisting out (+0.38s .. +1.25s)
  const tHoist = now + 0.38;
  const motor = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const motorGain = ctx.createGain();
  motor.type = 'sawtooth';
  motor.frequency.setValueAtTime(165, tHoist);
  motor.frequency.exponentialRampToValueAtTime(520, tHoist + 0.85);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1100, tHoist);
  motorGain.gain.setValueAtTime(0.22, tHoist);
  motorGain.gain.exponentialRampToValueAtTime(0.001, tHoist + 0.88);
  motor.connect(filter).connect(motorGain).connect(getMasterBus(ctx));
  motor.start(tHoist);
  motor.stop(tHoist + 0.9);
}

function synthTornadoWhoosh(ctx: AudioContext): void {
  const now = ctx.currentTime;

  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, 1.35);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(3.2, now);
  filter.frequency.setValueAtTime(280, now);
  filter.frequency.exponentialRampToValueAtTime(1450, now + 1.15);

  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(13, now);
  lfoGain.gain.setValueAtTime(220, now);
  lfo.connect(lfoGain).connect(filter.frequency);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.05, now);
  gain.gain.linearRampToValueAtTime(0.38, now + 0.25);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 1.32);

  noise.connect(filter).connect(gain).connect(getMasterBus(ctx));
  lfo.start(now);
  noise.start(now);
  lfo.stop(now + 1.35);
}

export function stopActiveChaosSfx(): void {
  if (activeChaosBusGain && sharedAudioCtx) {
    try {
      const now = sharedAudioCtx.currentTime;
      activeChaosBusGain.gain.cancelScheduledValues(now);
      activeChaosBusGain.gain.setValueAtTime(
        Math.max(0.001, activeChaosBusGain.gain.value),
        now
      );
      activeChaosBusGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      const oldBus = activeChaosBusGain;
      setTimeout(() => {
        try {
          oldBus.disconnect();
        } catch {
          // ignore disconnect errors
        }
      }, 90);
    } catch {
      // ignore audio teardown errors
    }
    activeChaosBusGain = null;
  }
}

function createChaosBus(ctx: AudioContext, durationSec: number): GainNode {
  stopActiveChaosSfx();
  const bus = ctx.createGain();
  const now = ctx.currentTime;
  bus.gain.setValueAtTime(0.95, now);
  bus.gain.setValueAtTime(0.95, now + Math.max(0.2, durationSec - 0.18));
  bus.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
  bus.connect(getMasterBus(ctx));
  activeChaosBusGain = bus;
  return bus;
}

function synthChaosDisco(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const bus = createChaosBus(ctx, 4.4);
  const beatSec = 60 / 128; // ~0.46875s per beat (9 beats = ~4.22s)
  const hatNoiseBuf = createNoiseBuffer(ctx, 0.08);

  // 4-on-the-floor punchy disco kick + off-beat open hi-hat + clap on 2 & 4
  for (let b = 0; b < 9; b += 1) {
    const tBeat = now + b * beatSec;

    // Kick drum
    const kick = ctx.createOscillator();
    const kickGain = ctx.createGain();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(145, tBeat);
    kick.frequency.exponentialRampToValueAtTime(42, tBeat + 0.13);
    kickGain.gain.setValueAtTime(0.46, tBeat);
    kickGain.gain.exponentialRampToValueAtTime(0.001, tBeat + 0.17);
    kick.connect(kickGain).connect(bus);
    kick.start(tBeat);
    kick.stop(tBeat + 0.18);

    // Off-beat disco hi-hat
    if (b < 8) {
      const tHat = tBeat + beatSec * 0.5;
      const hat = ctx.createBufferSource();
      hat.buffer = hatNoiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6800, tHat);
      const hatGain = ctx.createGain();
      hatGain.gain.setValueAtTime(0.16, tHat);
      hatGain.gain.exponentialRampToValueAtTime(0.001, tHat + 0.075);
      hat.connect(hp).connect(hatGain).connect(bus);
      hat.start(tHat);
    }

    // Snappy clap on beats 1, 3, 5, 7 (backbeat)
    if (b % 2 === 1 && b < 8) {
      const clap = ctx.createBufferSource();
      clap.buffer = hatNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1850, tBeat);
      const clapGain = ctx.createGain();
      clapGain.gain.setValueAtTime(0.24, tBeat);
      clapGain.gain.exponentialRampToValueAtTime(0.001, tBeat + 0.09);
      clap.connect(bp).connect(clapGain).connect(bus);
      clap.start(tBeat);
    }
  }

  // Funky octave disco bass & upbeat synth lead notes (A minor7 -> D9 groove)
  const melodySteps: [number, number, number][] = [
    [0, 440, 0.18],
    [0.5, 523.25, 0.18],
    [1.0, 659.25, 0.22],
    [1.5, 587.33, 0.18],
    [2.0, 659.25, 0.22],
    [2.5, 783.99, 0.2],
    [3.0, 880, 0.3],
    [4.0, 440, 0.18],
    [4.5, 523.25, 0.18],
    [5.0, 659.25, 0.22],
    [5.5, 783.99, 0.2],
    [6.0, 880, 0.22],
    [6.5, 987.77, 0.22],
    [7.0, 1046.5, 0.55],
  ];

  melodySteps.forEach(([beatOffset, freq, dur]) => {
    const tNote = now + beatOffset * beatSec;
    const lead = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    lead.type = 'sawtooth';
    lead.frequency.setValueAtTime(freq, tNote);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, tNote);
    filter.frequency.exponentialRampToValueAtTime(900, tNote + dur);
    gain.gain.setValueAtTime(0.16, tNote);
    gain.gain.exponentialRampToValueAtTime(0.001, tNote + dur);
    lead.connect(filter).connect(gain).connect(bus);
    lead.start(tNote);
    lead.stop(tNote + dur + 0.02);

    // Sub-octave funky bass pluck
    const bass = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bass.type = 'triangle';
    bass.frequency.setValueAtTime(freq * 0.25, tNote);
    bassGain.gain.setValueAtTime(0.22, tNote);
    bassGain.gain.exponentialRampToValueAtTime(0.001, tNote + Math.min(0.22, dur));
    bass.connect(bassGain).connect(bus);
    bass.start(tNote);
    bass.stop(tNote + Math.min(0.24, dur + 0.02));
  });
}

function synthChaosBonus(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const bus = createChaosBus(ctx, 2.4);

  // 1. Crisp mechanical cash drawer "KA-CHUK" at 0.0s
  const click = ctx.createBufferSource();
  click.buffer = createNoiseBuffer(ctx, 0.07);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1600, now);
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.36, now);
  clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
  click.connect(bp).connect(clickGain).connect(bus);
  click.start(now);

  // 2. Bright dual-bell cash register "CHA-CHING!" at +0.09s
  const tBell = now + 0.09;
  const bellHarmonics = [2093.0, 2637.02, 3135.96, 4186.01];
  bellHarmonics.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, tBell);
    gain.gain.setValueAtTime(idx === 0 ? 0.26 : 0.15, tBell);
    gain.gain.exponentialRampToValueAtTime(0.001, tBell + 0.95);
    osc.connect(gain).connect(bus);
    osc.start(tBell);
    osc.stop(tBell + 0.98);
  });

  // 3. Cascading golden coin sparkles
  const sparkleNotes = [1318.51, 1567.98, 2093.0, 2637.02, 3135.96];
  sparkleNotes.forEach((freq, idx) => {
    const tCoin = now + 0.38 + idx * 0.085;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, tCoin);
    gain.gain.setValueAtTime(0.16, tCoin);
    gain.gain.exponentialRampToValueAtTime(0.001, tCoin + 0.32);
    osc.connect(gain).connect(bus);
    osc.start(tCoin);
    osc.stop(tCoin + 0.34);
  });
}

function synthChaosBlackoutSlam(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const bus = createChaosBus(ctx, 1.4);

  // 1. Power outage breaker snap + descending transformer hum (0.0s .. 0.35s)
  const powerDown = ctx.createOscillator();
  const powerGain = ctx.createGain();
  powerDown.type = 'sawtooth';
  powerDown.frequency.setValueAtTime(220, now);
  powerDown.frequency.exponentialRampToValueAtTime(34, now + 0.34);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(620, now);
  powerGain.gain.setValueAtTime(0.32, now);
  powerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
  powerDown.connect(lp).connect(powerGain).connect(bus);
  powerDown.start(now);
  powerDown.stop(now + 0.37);

  // 2. Massive HRD Desk Slam "BRAK!!" low-punch impact at +0.17s
  const tSlam = now + 0.17;
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(215, tSlam);
  sub.frequency.exponentialRampToValueAtTime(28, tSlam + 0.36);
  subGain.gain.setValueAtTime(0.85, tSlam);
  subGain.gain.exponentialRampToValueAtTime(0.001, tSlam + 0.4);
  sub.connect(subGain).connect(bus);
  sub.start(tSlam);
  sub.stop(tSlam + 0.42);

  // Woody desk crack + rattling mug clink
  const slap = ctx.createBufferSource();
  slap.buffer = createNoiseBuffer(ctx, 0.2);
  const slapBp = ctx.createBiquadFilter();
  slapBp.type = 'bandpass';
  slapBp.frequency.setValueAtTime(760, tSlam);
  const slapGain = ctx.createGain();
  slapGain.gain.setValueAtTime(0.55, tSlam);
  slapGain.gain.exponentialRampToValueAtTime(0.001, tSlam + 0.19);
  slap.connect(slapBp).connect(slapGain).connect(bus);
  slap.start(tSlam);

  // Ceramic mug & laptop bounce clatter at +0.52s
  const tClink = tSlam + 0.36;
  const clink = ctx.createOscillator();
  const clinkGain = ctx.createGain();
  clink.type = 'triangle';
  clink.frequency.setValueAtTime(1480, tClink);
  clink.frequency.exponentialRampToValueAtTime(920, tClink + 0.09);
  clinkGain.gain.setValueAtTime(0.2, tClink);
  clinkGain.gain.exponentialRampToValueAtTime(0.001, tClink + 0.1);
  clink.connect(clinkGain).connect(bus);
  clink.start(tClink);
  clink.stop(tClink + 0.11);
}

function synthChaosSwitchOn(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Crisp wall light-switch "KLIK!" + quick fluorescent power-up chime
  const snap = ctx.createBufferSource();
  snap.buffer = createNoiseBuffer(ctx, 0.035);
  const hp = ctx.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.setValueAtTime(2600, now);
  const snapGain = ctx.createGain();
  snapGain.gain.setValueAtTime(0.42, now);
  snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
  snap.connect(hp).connect(snapGain).connect(getMasterBus(ctx));
  snap.start(now);

  const hum = ctx.createOscillator();
  const humGain = ctx.createGain();
  hum.type = 'sine';
  hum.frequency.setValueAtTime(520, now + 0.02);
  hum.frequency.exponentialRampToValueAtTime(1046.5, now + 0.16);
  humGain.gain.setValueAtTime(0.2, now + 0.02);
  humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
  hum.connect(humGain).connect(getMasterBus(ctx));
  hum.start(now + 0.02);
  hum.stop(now + 0.25);
}

function synthFollowLanyard(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // Office RFID access tap-card "BEEP-BEEP" + subtle ID badge camera shutter "cekrek"
  const shutter = ctx.createBufferSource();
  shutter.buffer = createNoiseBuffer(ctx, 0.03);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(3200, now);
  const shutterGain = ctx.createGain();
  shutterGain.gain.setValueAtTime(0.18, now);
  shutterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
  shutter.connect(hp).connect(shutterGain).connect(getMasterBus(ctx));
  shutter.start(now);

  const tones: [number, number, number][] = [
    [0.03, 1318.51, 0.075], // E6
    [0.11, 1760.0, 0.13], // A6
  ];
  tones.forEach(([offset, freq, dur]) => {
    const tStart = now + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, tStart);
    gain.gain.setValueAtTime(0.16, tStart);
    gain.gain.exponentialRampToValueAtTime(0.001, tStart + dur);
    osc.connect(gain).connect(getMasterBus(ctx));
    osc.start(tStart);
    osc.stop(tStart + dur + 0.015);
  });
}

function synthUfoWarble(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const bus = getMasterBus(ctx);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(320, now);
  osc.frequency.linearRampToValueAtTime(980, now + 0.9);
  osc.frequency.linearRampToValueAtTime(280, now + 1.5);
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(11, now);
  lfoGain.gain.setValueAtTime(120, now);
  lfo.connect(lfoGain).connect(osc.frequency);
  gain.gain.setValueAtTime(0.02, now);
  gain.gain.linearRampToValueAtTime(0.32, now + 0.3);
  gain.gain.setValueAtTime(0.32, now + 1.1);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
  osc.connect(gain).connect(bus);
  lfo.start(now); osc.start(now); lfo.stop(now + 1.6); osc.stop(now + 1.6);
  // Beam hum shimmer
  const hum = ctx.createOscillator();
  const humGain = ctx.createGain();
  hum.type = 'triangle';
  hum.frequency.setValueAtTime(88, now + 0.22);
  humGain.gain.setValueAtTime(0.12, now + 0.22);
  humGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
  hum.connect(humGain).connect(bus);
  hum.start(now + 0.22); hum.stop(now + 1.42);
}
function synthBowlingRoll(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, 0.55);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(420, now);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.3, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
  noise.connect(lp).connect(g).connect(getMasterBus(ctx)); noise.start(now);
  const rumble = ctx.createOscillator(); const rg = ctx.createGain();
  rumble.type = 'sine'; rumble.frequency.setValueAtTime(55, now);
  rg.gain.setValueAtTime(0.35, now); rg.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
  rumble.connect(rg).connect(getMasterBus(ctx)); rumble.start(now); rumble.stop(now + 0.52);
}
function synthBowlingCrash(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const bus = getMasterBus(ctx);
  const sub = ctx.createOscillator(); const sg = ctx.createGain();
  sub.type = 'sine'; sub.frequency.setValueAtTime(180, now); sub.frequency.exponentialRampToValueAtTime(38, now + 0.3);
  sg.gain.setValueAtTime(0.8, now); sg.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
  sub.connect(sg).connect(bus); sub.start(now); sub.stop(now + 0.37);
  for (let i = 0; i < 5; i++) {
    const t = now + i * 0.06;
    const o = ctx.createOscillator(); const og = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(900 + (i % 3) * 300, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.12);
    og.gain.setValueAtTime(0.3, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(og).connect(bus); o.start(t); o.stop(t + 0.15);
  }
  const noise = ctx.createBufferSource(); noise.buffer = createNoiseBuffer(ctx, 0.3);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1400, now);
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0.5, now); ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
  noise.connect(bp).connect(ng).connect(bus); noise.start(now);
}
function synthHiredFanfare(ctx: AudioContext): void {
  const now = ctx.currentTime; const bus = getMasterBus(ctx);
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const t = now + i * 0.09;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.52);
  });
  for (let i = 0; i < 6; i++) {
    const t = now + 0.4 + i * 0.07;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(1567 + (i % 3) * 200, t);
    g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.32);
  }
}
function synthOrdalFanfareBig(ctx: AudioContext): void {
  synthHiredFanfare(ctx);
  const now = ctx.currentTime; const bus = getMasterBus(ctx);
  [1046.5, 1318.5, 1567.98].forEach((f, i) => {
    const t = now + 0.55 + i * 0.12;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t);
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(lp).connect(g).connect(bus); o.start(t); o.stop(t + 0.72);
  });
}
function synthSpillDingDong(ctx: AudioContext): void {
  const now = ctx.currentTime; const bus = getMasterBus(ctx);
  [[659.25, 0], [523.25, 0.32]].forEach(([f, off]) => {
    const t = now + off;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.58);
  });
}
function synthSpillDrama(ctx: AudioContext): void {
  const now = ctx.currentTime; const bus = getMasterBus(ctx);
  [110, 116.54, 164.81].forEach((f, i) => {
    const o = ctx.createOscillator(); const g = ctx.createGain(); const lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.9, now); o.frequency.linearRampToValueAtTime(f, now + 0.3);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, now);
    g.gain.setValueAtTime(0.12, now); g.gain.setValueAtTime(0.12, now + 1.4); g.gain.exponentialRampToValueAtTime(0.001, now + 1.7);
    o.connect(lp).connect(g).connect(bus); o.start(now); o.stop(now + 1.72);
  });
}
function synthSpillBoom(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(120, now); o.frequency.exponentialRampToValueAtTime(28, now + 0.6);
  g.gain.setValueAtTime(0.9, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
  o.connect(g).connect(getMasterBus(ctx)); o.start(now); o.stop(now + 0.67);
}
function synthSpillGasp(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const noise = ctx.createBufferSource(); noise.buffer = createNoiseBuffer(ctx, 0.4);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1800, now); bp.Q.setValueAtTime(2, now);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.001, now); g.gain.linearRampToValueAtTime(0.35, now + 0.15); g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
  noise.connect(bp).connect(g).connect(getMasterBus(ctx)); noise.start(now);
}
function synthSpillBuzzer(ctx: AudioContext): void { synthBuzzerReject(ctx); }
function synthSpillBoing(ctx: AudioContext): void { synthEjectBoing(ctx); }
function synthSpillPowerdown(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain(); const lp = ctx.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(220, now); o.frequency.exponentialRampToValueAtTime(30, now + 0.5);
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(600, now);
  g.gain.setValueAtTime(0.28, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
  o.connect(lp).connect(g).connect(getMasterBus(ctx)); o.start(now); o.stop(now + 0.54);
}
function synthButtonPress(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(180, now); o.frequency.exponentialRampToValueAtTime(70, now + 0.1);
  g.gain.setValueAtTime(0.35, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  o.connect(g).connect(getMasterBus(ctx)); o.start(now); o.stop(now + 0.14);
}
function synthDeskSlam(ctx: AudioContext): void {
  const now = ctx.currentTime; const bus = getMasterBus(ctx);
  const sub = ctx.createOscillator(); const sg = ctx.createGain();
  sub.type = 'sine'; sub.frequency.setValueAtTime(160, now); sub.frequency.exponentialRampToValueAtTime(32, now + 0.3);
  sg.gain.setValueAtTime(0.85, now); sg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
  sub.connect(sg).connect(bus); sub.start(now); sub.stop(now + 0.36);
  const noise = ctx.createBufferSource(); noise.buffer = createNoiseBuffer(ctx, 0.18);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(720, now);
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0.55, now); ng.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
  noise.connect(bp).connect(ng).connect(bus); noise.start(now);
}
function synthBassDrop(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(140, now); o.frequency.exponentialRampToValueAtTime(30, now + 0.5);
  g.gain.setValueAtTime(0.9, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
  o.connect(g).connect(getMasterBus(ctx)); o.start(now); o.stop(now + 0.57);
}
function synthVineBoom(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(90, now); o.frequency.exponentialRampToValueAtTime(24, now + 1.1);
  g.gain.setValueAtTime(0.95, now); g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
  o.connect(g).connect(getMasterBus(ctx)); o.start(now); o.stop(now + 1.17);
}
function synthSlideWhistle(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(1800, now); o.frequency.exponentialRampToValueAtTime(300, now + 0.45);
  g.gain.setValueAtTime(0.28, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.47);
  o.connect(g).connect(getMasterBus(ctx)); o.start(now); o.stop(now + 0.49);
}
function synthWhoosh(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const noise = ctx.createBufferSource(); noise.buffer = createNoiseBuffer(ctx, 0.4);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(600, now); bp.frequency.exponentialRampToValueAtTime(2200, now + 0.35);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.001, now); g.gain.linearRampToValueAtTime(0.35, now + 0.15); g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
  noise.connect(bp).connect(g).connect(getMasterBus(ctx)); noise.start(now);
}

/** playBouquetSparkle(): arpeggio naik cepat di atas Master Limiter */
function synthBouquetSparkle(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const bus = getMasterBus(ctx);
  const notes = [523, 659, 784, 1047]; // C5 E5 G5 C6
  notes.forEach((freq, i) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(freq, now);
    const t = now + i * 0.06;
    g.gain.setValueAtTime(0, t - 0.02);
    g.gain.linearRampToValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.26);
  });
}

/** playFlyingKiss(): soft "muah" kiss pop + dreamy romantic chime */
function synthFlyingKiss(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const bus = getMasterBus(ctx);

  // 1. Soft lip-kiss pop ("muah") at t = +0.34s (synced with hand leaving lips)
  const tPop = now + 0.34;
  const popOsc = ctx.createOscillator();
  const popGain = ctx.createGain();
  popOsc.type = 'sine';
  popOsc.frequency.setValueAtTime(340, tPop);
  popOsc.frequency.exponentialRampToValueAtTime(780, tPop + 0.055);
  popOsc.frequency.exponentialRampToValueAtTime(460, tPop + 0.11);
  popGain.gain.setValueAtTime(0.001, tPop);
  popGain.gain.linearRampToValueAtTime(0.16, tPop + 0.025);
  popGain.gain.exponentialRampToValueAtTime(0.001, tPop + 0.13);
  popOsc.connect(popGain).connect(bus);
  popOsc.start(tPop);
  popOsc.stop(tPop + 0.15);

  // 2. Gentle warm bell sparkle chord (F5 - A5 - C6 - E6) floating outward
  const chimeNotes = [698.46, 880.0, 1046.5, 1318.51];
  chimeNotes.forEach((freq, idx) => {
    const tNote = tPop + 0.08 + idx * 0.075;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, tNote);
    g.gain.setValueAtTime(0.001, tNote);
    g.gain.linearRampToValueAtTime(0.11, tNote + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, tNote + 0.42);
    osc.connect(g).connect(bus);
    osc.start(tNote);
    osc.stop(tNote + 0.45);
  });
}

/** playSaltoFlip(): whoosh + boing + chime (salto 360°) */
function synthSaltoFlip(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const bus = getMasterBus(ctx);

  // whoosh
  const noise = ctx.createBufferSource(); noise.buffer = createNoiseBuffer(ctx, 0.35);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(400, now); bp.frequency.exponentialRampToValueAtTime(3000, now + 0.45);
  const ng = ctx.createGain(); ng.gain.setValueAtTime(0, now); ng.gain.linearRampToValueAtTime(0.35, now + 0.18); ng.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
  noise.connect(bp).connect(ng).connect(bus); noise.start(now);

  // boing (sebelah kanan)
  const boing = ctx.createOscillator(); const bg = ctx.createGain();
  boing.type = 'triangle'; boing.frequency.setValueAtTime(300, now + 0.5); boing.frequency.exponentialRampToValueAtTime(900, now + 0.75);
  bg.gain.setValueAtTime(0.25, now + 0.5); bg.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
  boing.connect(bg).connect(bus); boing.start(now + 0.5); boing.stop(now + 0.9);

  // chime atas
  const chime = ctx.createOscillator(); const cg = ctx.createGain();
  chime.type = 'sine'; chime.frequency.setValueAtTime(1568, now + 1.0); // G6
  cg.gain.setValueAtTime(0.3, now + 1.0); cg.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
  chime.connect(cg).connect(bus); chime.start(now + 1.0); chime.stop(now + 1.45);
}

function playProceduralSfx(ctx: AudioContext, name: SfxName): void {
  switch (name) {
    case 'stamp_hired':
      synthStampHired(ctx);
      break;
    case 'buzzer_reject':
      synthBuzzerReject(ctx);
      break;
    case 'eject_boing':
      synthEjectBoing(ctx);
      break;
    case 'trapdoor_fall':
      synthTrapdoorFall(ctx);
      break;
    case 'ordal_fanfare':
      synthOrdalFanfare(ctx);
      break;
    case 'phk_siren':
      synthPhkSiren(ctx);
      break;
    case 'fist_punch':
      synthFistPunch(ctx);
      break;
    case 'anvil_crush':
      synthAnvilCrush(ctx);
      break;
    case 'crane_winch':
      synthCraneWinch(ctx);
      break;
    case 'tornado_whoosh':
      synthTornadoWhoosh(ctx);
      break;
    case 'chaos_disco':
      synthChaosDisco(ctx);
      break;
    case 'chaos_bonus':
      synthChaosBonus(ctx);
      break;
    case 'chaos_blackout_slam':
      synthChaosBlackoutSlam(ctx);
      break;
    case 'chaos_switch_on':
      synthChaosSwitchOn(ctx);
      break;
    case 'follow_lanyard':
      synthFollowLanyard(ctx);
      break;
    case 'ufo_warble': synthUfoWarble(ctx); break;
    case 'bowling_roll': synthBowlingRoll(ctx); break;
    case 'bowling_crash': synthBowlingCrash(ctx); break;
    case 'hired_fanfare': synthHiredFanfare(ctx); break;
    case 'ordal_fanfare_big': synthOrdalFanfareBig(ctx); break;
    case 'spill_dingdong': synthSpillDingDong(ctx); break;
    case 'spill_drama': synthSpillDrama(ctx); break;
    case 'spill_boom': synthSpillBoom(ctx); break;
    case 'spill_gasp': synthSpillGasp(ctx); break;
    case 'spill_buzzer': synthSpillBuzzer(ctx); break;
    case 'spill_boing': synthSpillBoing(ctx); break;
    case 'spill_powerdown': synthSpillPowerdown(ctx); break;
    case 'button_press': synthButtonPress(ctx); break;
    case 'desk_slam': synthDeskSlam(ctx); break;
    case 'bass_drop': synthBassDrop(ctx); break;
    case 'vine_boom': synthVineBoom(ctx); break;
    case 'slide_whistle': synthSlideWhistle(ctx); break;
    case 'whoosh': synthWhoosh(ctx); break;
    case 'bouquet_sparkle': synthBouquetSparkle(ctx); break;
    case 'flying_kiss': synthFlyingKiss(ctx); break;
    case 'salto_flip': synthSaltoFlip(ctx); break;
  }
}

export async function playSfx(name: SfxName, audioUnlocked: boolean): Promise<void> {
  if (!audioUnlocked) return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return;
    }
  }

  const resolved = await resolveCustomMp3Buffer(ctx, name);
  if (resolved !== 'procedural') {
    const src = ctx.createBufferSource();
    src.buffer = resolved;
    const gain = ctx.createGain();
    gain.gain.value = 0.8;
    src.connect(gain).connect(getMasterBus(ctx));
    src.start();
    return;
  }

  playProceduralSfx(ctx, name);
}

export function playBouquetSparkle(audioUnlocked: boolean): void {
  void playSfx('bouquet_sparkle', audioUnlocked);
}

export function playFlyingKiss(audioUnlocked: boolean): void {
  void playSfx('flying_kiss', audioUnlocked);
}

export function playSaltoFlip(audioUnlocked: boolean): void {
  void playSfx('salto_flip', audioUnlocked);
}
