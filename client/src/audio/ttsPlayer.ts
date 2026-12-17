import type { ApplicantGender } from '../types/game';
import { getSharedAudioContext, unlockAudioEngine } from './sfxEngine';

declare global {
  interface Window {
    /** Global anchor preventing Chromium/Blink GC from collecting active SpeechSynthesisUtterance mid-sentence */
    __hrdActiveUtterance?: SpeechSynthesisUtterance | null;
  }
}

const INITIAL_METADATA_WATCHDOG_MS = 18_000;
/** Dynamic safety buffer (+3000ms) on top of actual decoded/metadata audio duration */
const DURATION_WATCHDOG_BUFFER_MS = 3_000;
/** Edge-TTS MP3 output is 48kbps CBR = 6000 bytes/sec */
const EDGE_MP3_BYTES_PER_SEC = 6_000;

let activeBufferSource: AudioBufferSourceNode | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
const activeCancelCallbacks = new Set<() => void>();
let sequenceGeneration = 0;

function pinActiveUtterance(utterance: SpeechSynthesisUtterance | null): void {
  activeUtterance = utterance;
  if (typeof window !== 'undefined') {
    window.__hrdActiveUtterance = utterance;
  }
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function estimateBase64Mp3DurationMs(base64: string | null): number | null {
  if (!base64 || base64.length < 64) return null;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const byteLength = Math.floor((base64.length * 3) / 4) - padding;
  if (byteLength <= 0) return null;
  return Math.max(900, Math.ceil((byteLength / EDGE_MP3_BYTES_PER_SEC) * 1000));
}

function shapeHrdFallbackText(raw: string): string {
  let shaped = raw.trim();
  if (!shaped) return '';
  shaped = shaped
    .replace(/\.{2,}|…/g, '!')
    .replace(/(?!\d),(?!\d)\s*/g, ' ')
    .replace(/\.(?=\s|$)/g, '!')
    .replace(/!{2,}/g, '!')
    .replace(/\s+/g, ' ')
    .trim();
  if (shaped && !/[!?]["'”’)]*$/.test(shaped)) {
    shaped = `${shaped}!`;
  }
  return shaped;
}

export function stopAllTtsPlayback(): void {
  sequenceGeneration += 1;

  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // ignore already stopped
    }
    activeBufferSource = null;
  }

  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.onended = null;
      activeHtmlAudio.onerror = null;
      activeHtmlAudio.onloadedmetadata = null;
      activeHtmlAudio.ondurationchange = null;
      activeHtmlAudio.pause();
      activeHtmlAudio.removeAttribute('src');
      activeHtmlAudio.load();
    } catch {
      // ignore
    }
    activeHtmlAudio = null;
  }

  if (activeUtterance) {
    activeUtterance.onend = null;
    activeUtterance.onerror = null;
    pinActiveUtterance(null);
  } else {
    pinActiveUtterance(null);
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  if (activeCancelCallbacks.size > 0) {
    const callbacks = Array.from(activeCancelCallbacks);
    activeCancelCallbacks.clear();
    for (const cb of callbacks) {
      try {
        cb();
      } catch {
        // ignore cancel errors
      }
    }
  }
}

export function getCurrentTtsGeneration(): number {
  return sequenceGeneration;
}

async function playBase64ViaWebAudio(
  base64: string,
  role: 'APPLICANT' | 'HRD' | 'ANNOUNCER',
  gen: number,
  signal?: AbortSignal,
  mood?: 'shy' | 'galak'
): Promise<boolean> {
  if (signal?.aborted || gen !== sequenceGeneration) return true;

  let ctx: AudioContext | null = null;
  try {
    ctx = getSharedAudioContext();
  } catch {
    return false;
  }
  if (!ctx) return false;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }

  if (ctx.state !== 'running') {
    return false;
  }

  try {
    const arrayBuffer = base64ToArrayBuffer(base64);
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    if (signal?.aborted || gen !== sequenceGeneration) return true;

    const watchdogMs =
      Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0
        ? Math.ceil(audioBuffer.duration * 1000) + DURATION_WATCHDOG_BUFFER_MS
        : INITIAL_METADATA_WATCHDOG_MS;

    const audioCtx = ctx;

    return await new Promise<boolean>((resolve) => {
      const source = audioCtx.createBufferSource();
      source.buffer = audioBuffer;
      const fxNodes: AudioNode[] = [];

      if (role === 'HRD' && mood !== 'shy') {
        // Web Audio API Vocal Chain khusus Bu HRD Galak:
        // High-pass ~95Hz buang dengung bawah -> peaking EQ +3.0dB di 2850Hz Q1.15
        // (presence/judes tajam menonjol) -> DynamicsCompressor tebal -> makeup gain.
        try {
          const now = audioCtx.currentTime;
          const hpFilter = audioCtx.createBiquadFilter();
          hpFilter.type = 'highpass';
          hpFilter.frequency.setValueAtTime(95, now);
          hpFilter.Q.setValueAtTime(0.707, now);

          const presenceFilter = audioCtx.createBiquadFilter();
          presenceFilter.type = 'peaking';
          presenceFilter.frequency.setValueAtTime(2850, now);
          presenceFilter.Q.setValueAtTime(1.15, now);
          presenceFilter.gain.setValueAtTime(3.0, now);

          const compressor = audioCtx.createDynamicsCompressor();
          compressor.threshold.setValueAtTime(-20, now);
          compressor.knee.setValueAtTime(12, now);
          compressor.ratio.setValueAtTime(4.5, now);
          compressor.attack.setValueAtTime(0.004, now);
          compressor.release.setValueAtTime(0.16, now);

          const makeupGain = audioCtx.createGain();
          makeupGain.gain.setValueAtTime(1.26, now);

          source.connect(hpFilter);
          hpFilter.connect(presenceFilter);
          presenceFilter.connect(compressor);
          compressor.connect(makeupGain);
          makeupGain.connect(audioCtx.destination);
          fxNodes.push(hpFilter, presenceFilter, compressor, makeupGain);
        } catch {
          // Fallback koneksi langsung jika node FX dibatasi browser
          try {
            fxNodes.forEach((n) => n.disconnect());
          } catch {
            // ignore
          }
          fxNodes.length = 0;
          source.connect(audioCtx.destination);
        }
      } else if (role === 'ANNOUNCER') {
        // Interkom / pengumuman: raw tanpa FX vocal chain
        source.connect(audioCtx.destination);
      } else {
        source.connect(audioCtx.destination);
      }

      activeBufferSource = source;

      let settled = false;
      let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

      const cleanupNodes = () => {
        try {
          source.disconnect();
        } catch {
          // ignore
        }
        for (const node of fxNodes) {
          try {
            node.disconnect();
          } catch {
            // ignore
          }
        }
        fxNodes.length = 0;
      };

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (watchdogTimer) {
          clearTimeout(watchdogTimer);
          watchdogTimer = null;
        }
        if (signal) {
          signal.removeEventListener('abort', onCancel);
        }
        source.onended = null;
        if (activeBufferSource === source) {
          activeBufferSource = null;
        }
        activeCancelCallbacks.delete(onCancel);
        cleanupNodes();
        resolve(ok);
      };

      const onCancel = () => {
        try {
          source.onended = null;
          source.stop();
        } catch {
          // ignore
        }
        finish(true);
      };

      watchdogTimer = setTimeout(() => {
        try {
          source.onended = null;
          source.stop();
        } catch {
          // ignore
        }
        finish(true);
      }, watchdogMs);

      activeCancelCallbacks.add(onCancel);
      if (signal) {
        if (signal.aborted) {
          onCancel();
          return;
        }
        signal.addEventListener('abort', onCancel, { once: true });
      }

      source.onended = () => finish(true);
      source.start(0);
    });
  } catch {
    return false;
  }
}

async function playBase64ViaHtmlAudio(
  base64: string,
  gen: number,
  signal?: AbortSignal
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return false;
  }
  if (signal?.aborted || gen !== sequenceGeneration) return true;

  return await new Promise<boolean>((resolve) => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = 1.0;
    activeHtmlAudio = audio;

    let settled = false;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

    const armWatchdog = (ms: number) => {
      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
      }
      watchdogTimer = setTimeout(() => {
        try {
          audio.pause();
        } catch {
          // ignore
        }
        finish(true);
      }, ms);
    };

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      if (signal) {
        signal.removeEventListener('abort', onCancel);
      }
      audio.onended = null;
      audio.onerror = null;
      audio.onloadedmetadata = null;
      audio.ondurationchange = null;
      if (activeHtmlAudio === audio) {
        activeHtmlAudio = null;
      }
      activeCancelCallbacks.delete(onCancel);
      resolve(ok);
    };

    const onCancel = () => {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // ignore
      }
      finish(true);
    };

    activeCancelCallbacks.add(onCancel);
    if (signal) {
      if (signal.aborted) {
        onCancel();
        return;
      }
      signal.addEventListener('abort', onCancel, { once: true });
    }

    const estimatedMs = estimateBase64Mp3DurationMs(base64);
    armWatchdog(
      estimatedMs
        ? estimatedMs + DURATION_WATCHDOG_BUFFER_MS
        : INITIAL_METADATA_WATCHDOG_MS
    );

    const updateDurationWatchdog = () => {
      if (settled || signal?.aborted || gen !== sequenceGeneration) return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        armWatchdog(Math.ceil(audio.duration * 1000) + DURATION_WATCHDOG_BUFFER_MS);
      }
    };

    audio.onloadedmetadata = updateDurationWatchdog;
    audio.ondurationchange = updateDurationWatchdog;
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    audio.src = `data:audio/mpeg;base64,${base64}`;

    audio.play().catch(() => {
      finish(false);
    });
  });
}

async function playWebSpeechFallback(
  text: string,
  role: 'APPLICANT' | 'HRD' | 'ANNOUNCER',
  gen: number,
  gender: ApplicantGender = 'male',
  signal?: AbortSignal,
  mood?: 'shy' | 'galak'
): Promise<void> {
  if (signal?.aborted || gen !== sequenceGeneration) return;

  const spokenText =
    role === 'HRD' && mood !== 'shy' ? shapeHrdFallbackText(text) : text.trim();
  if (!spokenText) return;

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    const estMs = Math.max(2200, spokenText.split(/\s+/).filter(Boolean).length * 360 + 800);
    await waitMs(estMs, gen, signal);
    return;
  }

  // Watchdog dinamis berdasarkan panjang karakter agar tidak pernah memotong kalimat lebih awal
  const watchdogMs = Math.max(8000, spokenText.length * 140);

  await new Promise<void>((resolve) => {
    let settled = false;
    const utterance = new SpeechSynthesisUtterance(spokenText);
    // Simpan di module ref + window global ref untuk mencegah bug Chrome GC memutus onend di tengah kalimat
    pinActiveUtterance(utterance);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(guardTimer);
      if (signal) {
        signal.removeEventListener('abort', onCancel);
      }
      utterance.onend = null;
      utterance.onerror = null;
      if (activeUtterance === utterance) {
        pinActiveUtterance(null);
      }
      activeCancelCallbacks.delete(onCancel);
      resolve();
    };

    const onCancel = () => {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
      finish();
    };

    const guardTimer = setTimeout(onCancel, watchdogMs);
    activeCancelCallbacks.add(onCancel);

    if (signal) {
      if (signal.aborted) {
        onCancel();
        return;
      }
      signal.addEventListener('abort', onCancel, { once: true });
    }

    try {
      utterance.lang = 'id-ID';

      if (role === 'ANNOUNCER') {
        // Penyiar Interkom: kecepatan normal & jelas
        utterance.rate = 1.0;
        utterance.pitch = 0.96;
        utterance.volume = 0.98;
      } else if (role === 'HRD' && mood === 'shy') {
        // Mode Salting Buket Bu HRD: lembut, ramah, tidak ngegas
        utterance.rate = 1.03;
        utterance.pitch = 1.12;
        utterance.volume = 0.96;
      } else if (role === 'HRD') {
        // Prosody galak Bu HRD (~1.25x cepat, tajam, ketus)
        utterance.rate = 1.25;
        utterance.pitch = 1.24;
        utterance.volume = 1.0;
      } else if (gender === 'female') {
        // Pelamar Wanita: pitch lembut natural agar tetap kontras dari Bu HRD
        utterance.rate = 1.05;
        utterance.pitch = 1.1;
        utterance.volume = 0.95;
      } else {
        // Pelamar Pria: pitch pria natural
        utterance.rate = 1.04;
        utterance.pitch = 0.92;
        utterance.volume = 0.95;
      }

      const voices = window.speechSynthesis.getVoices();
      const idVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('id'));
      const wantFemale = role === 'HRD' || gender === 'female';
      const isAnnouncer = role === 'ANNOUNCER';
      const matchedVoice =
        idVoices.find((v) =>
          isAnnouncer
            ? /ardi|male|pria|laki|andika/i.test(v.name)
            : wantFemale
            ? /gadis|female|wanita|perempuan|damayanti/i.test(v.name)
            : /ardi|male|pria|laki|andika/i.test(v.name)
        ) ?? idVoices[0];

      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onend = () => finish();
      utterance.onerror = () => finish();

      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      finish();
    }
  });
}

export async function waitMs(
  ms: number,
  gen: number,
  signal?: AbortSignal
): Promise<void> {
  if (ms <= 0 || signal?.aborted || gen !== sequenceGeneration) return;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) {
        signal.removeEventListener('abort', finish);
      }
      activeCancelCallbacks.delete(finish);
      resolve();
    };

    const timer = setTimeout(finish, ms);
    activeCancelCallbacks.add(finish);

    if (signal) {
      if (signal.aborted) {
        finish();
        return;
      }
      signal.addEventListener('abort', finish, { once: true });
    }
  });
}

export async function speakClipSequentially(params: {
  text: string;
  audioBase64: string | null;
  role: 'APPLICANT' | 'HRD' | 'ANNOUNCER';
  gender?: ApplicantGender;
  mood?: 'shy' | 'galak';
  audioUnlocked: boolean;
  generation: number;
  signal?: AbortSignal;
}): Promise<void> {
  const { text, audioBase64, role, gender, mood, audioUnlocked, generation, signal } =
    params;
  if (signal?.aborted || generation !== sequenceGeneration) return;

  if (!audioUnlocked) {
    // Jika operator belum klik "AKTIFKAN AUDIO", gunakan durasi MP3 asli (48kbps CBR) bila tersedia
    // agar timing tetap sinkron presisi dengan durasi bicara sesungguhnya.
    const exactMp3Ms = estimateBase64Mp3DurationMs(audioBase64);
    const words = text.split(/\s+/).filter(Boolean).length;
    const readMs =
      exactMp3Ms ?? Math.min(9000, Math.max(1900, words * 340 + 650));
    await waitMs(readMs, generation, signal);
    return;
  }

  if (audioBase64) {
    const okWebAudio = await playBase64ViaWebAudio(
      audioBase64,
      role,
      generation,
      signal,
      mood
    );
    if (okWebAudio || signal?.aborted || generation !== sequenceGeneration) {
      return;
    }

    const okHtmlAudio = await playBase64ViaHtmlAudio(
      audioBase64,
      generation,
      signal
    );
    if (okHtmlAudio || signal?.aborted || generation !== sequenceGeneration) {
      return;
    }
  }

  if (signal?.aborted || generation !== sequenceGeneration) return;
  await playWebSpeechFallback(text, role, generation, gender, signal, mood);
}

/**
 * Memutar 1 contoh suara Bu HRD langsung melalui jalur Edge-TTS + Web Audio FX asli
 * (atau Web Speech fallback galak jika server TTS offline) untuk tombol `🔊 Test Suara HRD`.
 */
export async function playHrdVoiceTestPreview(
  text: string,
  audioBase64: string | null
): Promise<void> {
  await unlockAudioEngine();
  stopAllTtsPlayback();
  const gen = getCurrentTtsGeneration();
  await speakClipSequentially({
    text,
    audioBase64,
    role: 'HRD',
    audioUnlocked: true,
    generation: gen,
  });
}
