import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  playBouquetSparkle,
  playFlyingKiss,
  playSfx,
  stopActiveChaosSfx,
  unlockAudioEngine,
} from '../audio/sfxEngine';
import {
  getCurrentTtsGeneration,
  playHrdVoiceTestPreview,
  speakClipSequentially,
  stopAllTtsPlayback,
  waitMs,
} from '../audio/ttsPlayer';
import {
  HRD_BACK_TO_DESK_PATH,
  HRD_BREAK_WALK_SPEED,
  HRD_PANTRY_TO_BALCONY_PATH,
  HRD_TO_PANTRY_PATH,
} from '../scene/layoutConstants';
import { WALK_IN_MS, pathLength } from '../scene/walkPaths';
import { useGameStore } from '../store/gameStore';
import type {
  BouquetPlayPayload,
  BouquetQueuedPayload,
  ChaosEventType,
  ChaosPlayPayload,
  FollowNotificationPayload,
  HrdBreakPlayPayload,
  HrdBreakShortenPayload,
  HrdVoiceTestResponse,
  InputMode,
  LlmConfigPublicState,
  LlmSaveResponse,
  LlmTestResponse,
  OutcomeType,
  ServerGameState,
  TurnOutcomeType,
  TurnPlayPayload,
  SpillQueuedPayload,
  SpillPlayPayload,
  ActiveSpillPublicState,
} from '../types/game';

export const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

export const socket: Socket = io(SERVER_URL, {
  autoConnect: true,
  transports: ['websocket', 'polling'],
});

// ============================================================================
// SINGLE-TURN LOCK & CANCELLATION TOKEN (currentRunId + AbortController)
// ============================================================================

let currentRunId = 0;
let currentAbortController: AbortController | null = null;
let activePlayingTurnId: string | null = null;
let activeBreakId: string | null = null;
let activeChaosId: string | null = null;
let activeBreakChillDeadlineMs = 0;
let activeBreakVipShortened = false;
let breakChillWakeCallback: (() => void) | null = null;

function isRunActive(myRunId: number, signal: AbortSignal): boolean {
  return myRunId === currentRunId && !signal.aborted;
}

function wakeBreakChillWaiter(): void {
  if (breakChillWakeCallback) {
    const cb = breakChillWakeCallback;
    breakChillWakeCallback = null;
    cb();
  }
}

/**
 * Menaikkan `currentRunId`, meng-abort proses lama, menghentikan SEMUA audio/TTS/timer aktif,
 * serta mereset sisa properti animasi 3D dari giliran sebelumnya sebelum memulai aksi baru.
 */
function startExclusiveSequencerRun(): { runId: number; signal: AbortSignal } {
  currentRunId += 1;
  if (currentAbortController) {
    currentAbortController.abort();
  }
  const controller = new AbortController();
  currentAbortController = controller;

  wakeBreakChillWaiter();
  stopAllTtsPlayback();
  stopActiveChaosSfx();

  const store = useGameStore.getState();
  store.setDialogueBanner(null);
  store.setPreOutcomeZoom(null);
  store.bumpStageCleanup();

  return { runId: currentRunId, signal: controller.signal };
}

function cancelActiveSequencerRun(options: {
  hardClear?: boolean;
  clearBreak?: boolean;
  clearChaos?: boolean;
} = {}): void {
  currentRunId += 1;
  if (currentAbortController) {
    currentAbortController.abort();
    currentAbortController = null;
  }

  activePlayingTurnId = null;
  activeSpillId = null;
  activeBouquetId = null;
  if (options.clearBreak !== false) {
    activeBreakId = null;
  }
  if (options.clearChaos !== false) {
    activeChaosId = null;
  }

  wakeBreakChillWaiter();
  stopAllTtsPlayback();
  if (options.clearChaos !== false) {
    stopActiveChaosSfx();
  }

  const store = useGameStore.getState();
  store.setDialogueBanner(null);
  store.setPreOutcomeZoom(null);
  store.setSeatedApplicantId(null);
  store.setSpillCameraFocus(null);
  store.resetBouquetState();
  if (options.clearBreak !== false) {
    store.setHrdBreakVisual(null);
  }
  if (options.clearChaos !== false) {
    store.setChaosVisual(null);
  }
  store.setSequencerBusy(false);

  if (options.hardClear) {
    store.bumpHardClear();
  } else {
    store.bumpStageCleanup();
  }
}

export function emitSimComment(
  username: string,
  comment: string,
  profilePictureUrl?: string
): void {
  socket.emit('sim:comment', { username, comment, profilePictureUrl });
}

export function emitSimGift(
  username: string,
  giftName: string,
  comment?: string,
  profilePictureUrl?: string
): void {
  socket.emit('sim:gift', { username, giftName, comment, profilePictureUrl });
}

export function emitSimOutcome(outcome: OutcomeType, username?: string): void {
  socket.emit('sim:outcome', { outcome, username });
}

export function emitTestSpillAib(username?: string): void {
  socket.emit('sim:gift', {
    username: username || 'cepu_scbd',
    giftName: 'TikTok',
  });
}

export function emitTestBouquet(): void {
  socket.emit('control:trigger_bouquet');
}

export function emitHrdRage(): void {
  socket.emit('sim:hrd_rage');
}

export function emitTestHrdBreak(): void {
  socket.emit('control:test_hrd_break');
}

export function emitSimLike(count: number): void {
  socket.emit('sim:like', { count });
}

export function emitSimFollow(username?: string, profilePictureUrl?: string): void {
  socket.emit('sim:follow', { username, profilePictureUrl });
}

export function emitSetLikeTarget(target: number): void {
  socket.emit('control:set_like_target', { target });
}

export function emitTriggerChaos(type: ChaosEventType): void {
  socket.emit('control:trigger_chaos', { type });
}

export function emitControlSkip(): void {
  cancelActiveSequencerRun({ hardClear: false, clearBreak: true });
  socket.emit('control:skip');
}

export function emitControlClear(): void {
  cancelActiveSequencerRun({ hardClear: true, clearBreak: true });
  socket.emit('control:clear');
}

export function emitSetInputMode(mode: InputMode): void {
  socket.emit('control:set_input_mode', { mode });
}

export function emitConnectTikFinity(url: string): void {
  socket.emit('control:connect_tikfinity', { url });
}

export function emitConnectDirectTikTok(username: string): void {
  socket.emit('control:connect_direct_tiktok', { username });
}

export function emitDisconnectConnector(): void {
  socket.emit('control:disconnect_connector');
}

export async function fetchLlmConfig(): Promise<LlmConfigPublicState> {
  const res = await fetch(`${SERVER_URL}/api/llm-config`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as LlmConfigPublicState;
}

export async function saveLlmConfig(input: {
  baseUrl: string;
  apiKey?: string;
  clearApiKey?: boolean;
  model: string;
}): Promise<LlmSaveResponse> {
  const res = await fetch(`${SERVER_URL}/api/llm-config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as LlmSaveResponse;
  if (!res.ok && data.ok !== false) {
    throw new Error(data.message || `HTTP ${res.status}`);
  }
  return data;
}

export async function testLlmConfig(input: {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}): Promise<LlmTestResponse> {
  const res = await fetch(`${SERVER_URL}/api/llm-test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return (await res.json()) as LlmTestResponse;
}

/**
 * Meminta 1 kalimat galak contoh Bu HRD ke `/api/tts-test-hrd` lalu memutarnya
 * melalui jalur Edge-TTS + Web Audio FX asli (BiquadFilter + DynamicsCompressor).
 */
export async function requestAndPlayHrdVoiceTest(): Promise<HrdVoiceTestResponse> {
  const store = useGameStore.getState();
  if (
    store.sequencerBusy ||
    activePlayingTurnId ||
    activeBreakId ||
    activeChaosId
  ) {
    return {
      ok: false,
      text: '',
      audioBase64: null,
      message: 'Tunggu giliran aktif selesai dulu sebelum tes suara.',
    };
  }

  await unlockAudioEngine();
  if (!useGameStore.getState().audioUnlocked) {
    useGameStore.setState({ audioUnlocked: true });
    socket.emit('client:audio_status', { unlocked: true });
  }

  let sample: HrdVoiceTestResponse = {
    ok: true,
    text: 'Gaji lima puluh juta modal rebahan? Lo waras gak sih, keluar sana!',
    audioBase64: null,
  };

  try {
    const res = await fetch(`${SERVER_URL}/api/tts-test-hrd`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (res.ok) {
      sample = (await res.json()) as HrdVoiceTestResponse;
    }
  } catch {
    // Jika fetch gagal, tetap uji lewat fallback Web Speech galak
  }

  // Jika selama menunggu request HTTP ternyata masuk giliran baru dari Live, batalkan preview agar tidak menabrak
  if (
    useGameStore.getState().sequencerBusy ||
    activePlayingTurnId ||
    activeBreakId ||
    activeChaosId
  ) {
    return {
      ok: false,
      text: sample.text,
      audioBase64: null,
      message: 'Giliran baru dimulai, tes suara ditahan agar tidak bertabrakan.',
    };
  }

  const previewRunId = currentRunId;
  useGameStore.getState().setDialogueBanner({
    speaker: 'HRD',
    username: 'HRD GALAK',
    text: sample.text,
    jobTitle: '🔊 TEST SUARA HRD',
  });

  try {
    await playHrdVoiceTestPreview(sample.text, sample.audioBase64);
  } finally {
    if (
      currentRunId === previewRunId &&
      !activePlayingTurnId &&
      !activeBreakId
    ) {
      useGameStore.getState().setDialogueBanner(null);
    }
  }

  return sample;
}

/**
 * Tunggu sampai pelamar benar-benar selesai berjalan (`WaypointWalker` mencapai kursi
 * dan mengeset `seatedApplicantId === applicantId`), dengan fallback waktu aman jika tab di background.
 */
async function waitForApplicantSeated(
  applicantId: string,
  myRunId: number,
  signal: AbortSignal
): Promise<void> {
  if (!isRunActive(myRunId, signal)) return;
  if (useGameStore.getState().seatedApplicantId === applicantId) {
    return;
  }

  const arrival = useGameStore.getState().applicantArrival;
  const remainingWalkMs =
    arrival && arrival.applicantId === applicantId
      ? Math.max(80, arrival.readyAtMs - Date.now())
      : WALK_IN_MS;
  // Beri sedikit ruang ekstra di atas durasi jalan (940ms) agar WaypointWalker.onArrived menang secara natural,
  // namun tetap dijamin selesai jika rAF browser di-throttle saat window tidak fokus.
  const maxWaitMs = Math.max(300, remainingWalkMs + 320);

  await new Promise<void>((resolve) => {
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(fallbackTimer);
      unsubscribe();
      signal.removeEventListener('abort', finish);
      resolve();
    };

    const unsubscribe = useGameStore.subscribe((state) => {
      if (state.seatedApplicantId === applicantId) {
        finish();
      }
    });

    const fallbackTimer = setTimeout(() => {
      if (isRunActive(myRunId, signal)) {
        useGameStore.getState().setSeatedApplicantId(applicantId);
      }
      finish();
    }, maxWaitMs);

    if (signal.aborted || myRunId !== currentRunId) {
      finish();
      return;
    }
    signal.addEventListener('abort', finish, { once: true });

    if (useGameStore.getState().seatedApplicantId === applicantId) {
      finish();
    }
  });
}

function resolveFullOutcomeDurationMs(outcome: TurnOutcomeType): number {
  switch (outcome) {
    case 'PHK_MASSAL':
      return 2500;
    case 'SPILL_AIB':
      return 2200;
    case 'ORDAL_HIRED':
      return 2150;
    case 'HIRED':
    case 'MAGANG_UNPAID':
      return 2000;
    case 'REJECTED_TRAPDOOR':
    case 'REJECTED_EJECT':
    case 'REJECTED_GIANT_FIST':
    case 'REJECTED_CV_CRUSH':
    case 'REJECTED_CRANE_HOOK':
    case 'REJECTED_TORNADO_SPIN':
    case 'REJECTED_UFO_ABDUCT':
    case 'REJECTED_BOWLING_STRIKE':
    default:
      // Menunggu animasi jebakan penuh (~1.65s) + penutupan daun trapdoor / pemulihan kursi (~0.35s) utuh!
      return 2050;
  }
}

async function waitBreakChillUntilDeadline(
  myRunId: number,
  gen: number,
  signal: AbortSignal
): Promise<void> {
  while (
    isRunActive(myRunId, signal) &&
    gen === getCurrentTtsGeneration()
  ) {
    const remainMs = activeBreakChillDeadlineMs - Date.now();
    if (remainMs <= 0) {
      return;
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const sliceMs = Math.min(remainMs, 350);

      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        if (breakChillWakeCallback === done) {
          breakChillWakeCallback = null;
        }
        resolve();
      };

      const timer = setTimeout(done, sliceMs);
      breakChillWakeCallback = done;

      if (signal.aborted || myRunId !== currentRunId) {
        done();
        return;
      }
      signal.addEventListener('abort', done, { once: true });
    });
  }
}

async function runSequentialHrdBreak(payload: HrdBreakPlayPayload): Promise<void> {
  if (activeBreakId === payload.breakId) {
    return;
  }

  const { runId: myRunId, signal } = startExclusiveSequencerRun();
  activePlayingTurnId = null;
  activeBreakId = payload.breakId;
  activeChaosId = null;
  activeBreakVipShortened = false;

  const gen = getCurrentTtsGeneration();
  const {
    setDialogueBanner,
    setPreOutcomeZoom,
    setHrdBreakVisual,
    setSequencerBusy,
    bumpStageCleanup,
  } = useGameStore.getState();

  setSequencerBusy(true);
  setPreOutcomeZoom(null);

  try {
    const walkToPantryMs = Math.max(
      1800,
      Math.round((pathLength(HRD_TO_PANTRY_PATH) / HRD_BREAK_WALK_SPEED) * 1000)
    );
    const takeDrinkMs = 1500;
    const walkToBalconyMs = Math.max(
      1200,
      Math.round(
        (pathLength(HRD_PANTRY_TO_BALCONY_PATH) / HRD_BREAK_WALK_SPEED) * 1000
      )
    );
    const walkBackMs = Math.max(
      1900,
      Math.round((pathLength(HRD_BACK_TO_DESK_PATH) / HRD_BREAK_WALK_SPEED) * 1000)
    );

    activeBreakChillDeadlineMs =
      Date.now() +
      3200 +
      walkToPantryMs +
      takeDrinkMs +
      walkToBalconyMs +
      payload.chillSeconds * 1000;

    // 1. ANNOUNCE_BREAK: Kamera ke CLOSEUP_HRD, Bu HRD bicara sampai audio benar-benar ended
    setHrdBreakVisual({
      breakId: payload.breakId,
      phase: 'ANNOUNCE_BREAK',
      phaseStartedAtMs: Date.now(),
      phaseDurationMs: 0,
      chillEndsAtMs: activeBreakChillDeadlineMs,
      vipShortened: false,
    });

    setDialogueBanner({
      speaker: 'HRD',
      username: 'HRD GALAK',
      text: payload.departText,
      jobTitle: '☕ PAMIT REHAT',
    });

    await speakClipSequentially({
      text: payload.departText,
      audioBase64: payload.departAudioBase64,
      role: 'HRD',
      audioUnlocked: useGameStore.getState().audioUnlocked,
      generation: gen,
      signal,
    });

    if (!isRunActive(myRunId, signal) || activeBreakId !== payload.breakId) {
      return;
    }

    // Matikan animasi mulut berbicara terlebih dahulu sebelum berjalan
    setDialogueBanner(null);

    // 2. WALK_TO_PANTRY
    setHrdBreakVisual({
      breakId: payload.breakId,
      phase: 'WALK_TO_PANTRY',
      phaseStartedAtMs: Date.now(),
      phaseDurationMs: walkToPantryMs,
      chillEndsAtMs: activeBreakChillDeadlineMs,
      vipShortened: activeBreakVipShortened,
    });

    await waitMs(walkToPantryMs, gen, signal);
    if (!isRunActive(myRunId, signal) || activeBreakId !== payload.breakId) {
      return;
    }

    // 3. TAKE_DRINK
    setHrdBreakVisual({
      breakId: payload.breakId,
      phase: 'TAKE_DRINK',
      phaseStartedAtMs: Date.now(),
      phaseDurationMs: takeDrinkMs,
      chillEndsAtMs: activeBreakChillDeadlineMs,
      vipShortened: activeBreakVipShortened,
    });

    await waitMs(takeDrinkMs, gen, signal);
    if (!isRunActive(myRunId, signal) || activeBreakId !== payload.breakId) {
      return;
    }

    // 4. WALK_TO_BALCONY
    setHrdBreakVisual({
      breakId: payload.breakId,
      phase: 'WALK_TO_BALCONY',
      phaseStartedAtMs: Date.now(),
      phaseDurationMs: walkToBalconyMs,
      chillEndsAtMs: activeBreakChillDeadlineMs,
      vipShortened: activeBreakVipShortened,
    });

    await waitMs(walkToBalconyMs, gen, signal);
    if (!isRunActive(myRunId, signal) || activeBreakId !== payload.breakId) {
      return;
    }

    // 5. CHILL_AT_BALCONY (~12 detik, atau dipersingkat maks 2 detik jika VIP Ordal/PHK Massal masuk)
    const fullChillDeadline = Date.now() + payload.chillSeconds * 1000;
    activeBreakChillDeadlineMs = activeBreakVipShortened
      ? Math.min(fullChillDeadline, Date.now() + 2000)
      : fullChillDeadline;

    setHrdBreakVisual({
      breakId: payload.breakId,
      phase: 'CHILL_AT_BALCONY',
      phaseStartedAtMs: Date.now(),
      phaseDurationMs: Math.max(0, activeBreakChillDeadlineMs - Date.now()),
      chillEndsAtMs: activeBreakChillDeadlineMs,
      vipShortened: activeBreakVipShortened,
    });

    await waitBreakChillUntilDeadline(myRunId, gen, signal);
    if (!isRunActive(myRunId, signal) || activeBreakId !== payload.breakId) {
      return;
    }

    // 6. WALK_BACK_TO_DESK
    setHrdBreakVisual({
      breakId: payload.breakId,
      phase: 'WALK_BACK_TO_DESK',
      phaseStartedAtMs: Date.now(),
      phaseDurationMs: walkBackMs,
      chillEndsAtMs: Date.now(),
      vipShortened: activeBreakVipShortened,
    });

    await waitMs(walkBackMs, gen, signal);
    if (!isRunActive(myRunId, signal) || activeBreakId !== payload.breakId) {
      return;
    }

    // 7. RETURN_ANNOUNCE: Duduk kembali di kursi HRD, kamera CLOSEUP_HRD & putar TTS sampai ended
    setHrdBreakVisual({
      breakId: payload.breakId,
      phase: 'RETURN_ANNOUNCE',
      phaseStartedAtMs: Date.now(),
      phaseDurationMs: 0,
      chillEndsAtMs: Date.now(),
      vipShortened: activeBreakVipShortened,
    });

    setDialogueBanner({
      speaker: 'HRD',
      username: 'HRD GALAK',
      text: payload.returnText,
      jobTitle: '⚡ LANJUT KERJA',
    });

    await speakClipSequentially({
      text: payload.returnText,
      audioBase64: payload.returnAudioBase64,
      role: 'HRD',
      audioUnlocked: useGameStore.getState().audioUnlocked,
      generation: gen,
      signal,
    });

    if (!isRunActive(myRunId, signal) || activeBreakId !== payload.breakId) {
      return;
    }

    // 8. CLEANUP & Transisi kamera kembali ke INTERVIEW_STAGE (~300ms)
    setDialogueBanner(null);
    setHrdBreakVisual(null);
    bumpStageCleanup();

    await waitMs(300, gen, signal);
    if (!isRunActive(myRunId, signal) || activeBreakId !== payload.breakId) {
      return;
    }

    activeBreakId = null;
    setSequencerBusy(false);
    socket.emit('hrd_break:finished', { breakId: payload.breakId });
  } finally {
    if (myRunId === currentRunId) {
      useGameStore.getState().setSequencerBusy(false);
    }
  }
}

async function runSequentialChaos(payload: ChaosPlayPayload): Promise<void> {
  if (activeChaosId === payload.chaosId) {
    return;
  }

  const { runId: myRunId, signal } = startExclusiveSequencerRun();
  activePlayingTurnId = null;
  activeBreakId = null;
  activeChaosId = payload.chaosId;

  const gen = getCurrentTtsGeneration();
  const { setChaosVisual, setHrdBreakVisual, setSequencerBusy } =
    useGameStore.getState();

  setHrdBreakVisual(null);
  setSequencerBusy(true);
  setChaosVisual({
    chaosId: payload.chaosId,
    type: payload.type,
    durationMs: payload.durationMs,
    likeTargetSnapshot: payload.likeTargetSnapshot,
    startedAtMs: Date.now(),
  });

  // ZERO TTS: Hanya SFX synthesizer Web Audio ringan sesuai jenis event Chaos
  const audioOn = useGameStore.getState().audioUnlocked;
  if (payload.type === 'DISCO_PULANG') {
    void playSfx('chaos_disco', audioOn);
  } else if (payload.type === 'BONUS_RAIN') {
    void playSfx('chaos_bonus', audioOn);
  } else if (payload.type === 'BLACKOUT_SLAM') {
    void playSfx('chaos_blackout_slam', audioOn);
  }

  try {
    if (payload.type === 'BLACKOUT_SLAM' && payload.durationMs > 2500) {
      // Lampu padam selama 2.5 detik -> bunyi klik saklar & lampu menyala kembali!
      await waitMs(2500, gen, signal);
      if (!isRunActive(myRunId, signal) || activeChaosId !== payload.chaosId) {
        return;
      }
      void playSfx('chaos_switch_on', useGameStore.getState().audioUnlocked);
      await waitMs(payload.durationMs - 2500, gen, signal);
    } else {
      await waitMs(payload.durationMs, gen, signal);
    }

    if (!isRunActive(myRunId, signal) || activeChaosId !== payload.chaosId) {
      return;
    }

    activeChaosId = null;
    stopActiveChaosSfx();
    setChaosVisual(null);
    setSequencerBusy(false);
    socket.emit('chaos:completed', { chaosId: payload.chaosId });
  } finally {
    if (myRunId === currentRunId) {
      useGameStore.getState().setChaosVisual(null);
      useGameStore.getState().setSequencerBusy(false);
    }
  }
}

async function runSequentialTurn(payload: TurnPlayPayload): Promise<void> {
  if (activePlayingTurnId === payload.turnId) {
    return;
  }

  const { runId: myRunId, signal } = startExclusiveSequencerRun();
  activePlayingTurnId = payload.turnId;
  activeBreakId = null;
  activeChaosId = null;

  const gen = getCurrentTtsGeneration();
  const {
    beginApplicantWalkIn,
    setDialogueBanner,
    setPreOutcomeZoom,
    setSeatedApplicantId,
    setHrdBreakVisual,
    setChaosVisual,
    setSequencerBusy,
    bumpStageCleanup,
  } = useGameStore.getState();

  setHrdBreakVisual(null);
  setChaosVisual(null);
  setSequencerBusy(true);
  setPreOutcomeZoom(null);

  try {
    const isChaosGift =
      payload.outcome === 'PHK_MASSAL' || payload.outcome === 'SPILL_AIB';

    // 1. WALKING_IN: Tunggu pelamar benar-benar selesai berjalan masuk & duduk di kursi!
    if (!isChaosGift) {
      const stageApplicant =
        payload.applicant ?? useGameStore.getState().currentApplicant;
      if (stageApplicant) {
        beginApplicantWalkIn(stageApplicant);
        await waitForApplicantSeated(stageApplicant.id, myRunId, signal);
        if (!isRunActive(myRunId, signal)) return;

        setSeatedApplicantId(stageApplicant.id);
        // Settle singkat pose duduk sebelum kamera pindah ke CLOSEUP_APPLICANT
        await waitMs(45, gen, signal);
        if (!isRunActive(myRunId, signal)) return;
      }
    }

    // 2. APPLICANT_SPEAKING: Kamera ke CLOSEUP_APPLICANT -> putar TTS pelamar sampai benar-benar ended
    setDialogueBanner({
      speaker: 'APPLICANT',
      username: payload.username,
      text: payload.applicantText,
      profilePictureUrl: payload.profilePictureUrl,
      isRoseSkip: payload.isRoseSkip,
      isFollower: Boolean(payload.isFollower || payload.applicant?.isFollower),
      shirtColor: payload.shirtColor,
    });

    await speakClipSequentially({
      text: payload.applicantText,
      audioBase64: payload.applicantAudioBase64,
      role: 'APPLICANT',
      gender: payload.gender,
      audioUnlocked: useGameStore.getState().audioUnlocked,
      generation: gen,
      signal,
    });

    if (!isRunActive(myRunId, signal)) return;

    // Hentikan gerak mulut pelamar selama jeda natural antar pembicara
    setDialogueBanner(null);

    // 3. Jeda natural 250ms sebelum pindah ke Bu HRD
    await waitMs(250, gen, signal);
    if (!isRunActive(myRunId, signal)) return;

    // 4. HRD_SPEAKING: Kamera ke CLOSEUP_HRD -> putar TTS Bu HRD + Web Audio FX sampai benar-benar ended
    setDialogueBanner({
      speaker: 'HRD',
      username: 'HRD GALAK',
      text: payload.hrdText,
      jobTitle: payload.jobTitle,
    });

    await speakClipSequentially({
      text: payload.hrdText,
      audioBase64: payload.hrdAudioBase64,
      role: 'HRD',
      audioUnlocked: useGameStore.getState().audioUnlocked,
      generation: gen,
      signal,
    });

    if (!isRunActive(myRunId, signal)) return;

    // 5. Mulut HRD berhenti bicara terlebih dahulu, lalu transisi kamera zoom-out normal (~300ms)
    setDialogueBanner(null);
    setPreOutcomeZoom(payload.outcome);
    await waitMs(300, gen, signal);
    if (!isRunActive(myRunId, signal)) return;

    // 6. OUTCOME_ANIMATION: Eksekusi animasi outcome / jebakan 3D sampai selesai utuh (tidak terpotong)
    socket.emit('turn:trigger_outcome', { turnId: payload.turnId });
    const fullOutcomeMs = resolveFullOutcomeDurationMs(payload.outcome);
    await waitMs(fullOutcomeMs, gen, signal);
    if (!isRunActive(myRunId, signal)) return;

    // 7. CLEANUP: Reset kursi, trapdoor, rig jebakan, dan kamera kembali ke posisi normal -> kirim ACK turn:completed
    setPreOutcomeZoom(null);
    setSeatedApplicantId(null);
    bumpStageCleanup();
    await waitMs(80, gen, signal);
    if (!isRunActive(myRunId, signal)) return;

    if (activePlayingTurnId === payload.turnId) {
      activePlayingTurnId = null;
    }
    setSequencerBusy(false);

    socket.emit('turn:completed', { turnId: payload.turnId });
  } finally {
    if (myRunId === currentRunId) {
      useGameStore.getState().setSequencerBusy(false);
    }
  }
}

let activeSpillId: string | null = null;

async function runSequentialSpill(payload: SpillPlayPayload): Promise<void> {
  if (activeSpillId === payload.spillId) return;
  const { runId: myRunId, signal } = startExclusiveSequencerRun();
  activeSpillId = payload.spillId;
  activePlayingTurnId = null;
  activeBreakId = null;
  activeChaosId = null;
  activeBouquetId = null;
  const gen = getCurrentTtsGeneration();
  const store = useGameStore.getState();
  const audioOn = store.audioUnlocked;
  store.resetBouquetState();
  store.setSequencerBusy(true);

  const activeSpill: ActiveSpillPublicState = {
    spillId: payload.spillId,
    senderUsername: payload.senderUsername,
    victimUsername: payload.victimUsername,
    isKarmaSelfEject: payload.isKarmaSelfEject,
    aibHeadline: payload.aibHeadline,
    hrdText: payload.hrdText,
    victimActor: payload.victimActor,
    startedAt: Date.now(),
  };
  store.setSpillQueued({
    spillQueued: false,
    pendingSpillCount: Math.max(0, store.pendingSpillCount - 1),
    pendingSpillSender: null,
    activeSpill,
  });

  const targetCubicleIndex =
    !payload.isKarmaSelfEject &&
    typeof payload.victimActor.slotIndex === 'number'
      ? payload.victimActor.slotIndex
      : -1;
  store.setSpillCameraFocus({
    cubicleIndex: targetCubicleIndex,
    startedAtMs: Date.now(),
  });

  try {
    // 1. Intercom ding-dong (ting-nong) while camera zooms onto target victim cubicle
    void playSfx('spill_dingdong', audioOn);
    await waitMs(650, gen, signal);
    if (!isRunActive(myRunId, signal)) return;

    // 2. Drama sting before loudspeaker announcement
    void playSfx('spill_drama', audioOn);
    void playSfx('spill_powerdown', audioOn);
    await waitMs(500, gen, signal);
    if (!isRunActive(myRunId, signal)) return;

    // 3. Office Intercom / Loudspeaker announcement (SYSTEM speaker + ANNOUNCER voice -> Bu HRD mouth stays completely still)
    store.setDialogueBanner({
      speaker: 'SYSTEM',
      username: 'SYSTEM',
      text: payload.hrdText,
      jobTitle: '📢 PENGUMUMAN KANTOR',
    });
    await speakClipSequentially({
      text: payload.hrdText,
      audioBase64: payload.hrdAudioBase64,
      role: 'ANNOUNCER',
      audioUnlocked: audioOn,
      generation: gen,
      signal,
    });
    if (!isRunActive(myRunId, signal)) return;
    store.setDialogueBanner(null);

    // 4. Trigger victim SP3 launch from cubicle right after intercom announcement finishes
    void playSfx('button_press', audioOn);
    void playSfx('spill_boom', audioOn);
    socket.emit('spill:trigger_eject', { spillId: payload.spillId });
    await waitMs(180, gen, signal);
    if (!isRunActive(myRunId, signal)) return;
    void playSfx('spill_buzzer', audioOn);
    void playSfx('spill_gasp', audioOn);
    await waitMs(350, gen, signal);
    if (!isRunActive(myRunId, signal)) return;
    void playSfx('spill_boing', audioOn);
    void playSfx('desk_slam', audioOn);

    // 5. Wait for victim flight to complete while watching cubicle launch, then return camera to normal
    await waitMs(1400, gen, signal);
    if (!isRunActive(myRunId, signal)) return;

    // 6. Cleanup + reset camera focus to normal + ACK
    const latest = useGameStore.getState();
    latest.setSpillCameraFocus(null);
    latest.setSpillQueued({
      spillQueued: latest.spillQueued,
      pendingSpillCount: latest.pendingSpillCount,
      pendingSpillSender: latest.pendingSpillSender,
      activeSpill: null,
    });
    latest.bumpStageCleanup();
    activeSpillId = null;
    latest.setSequencerBusy(false);
    socket.emit('spill:completed', { spillId: payload.spillId });
  } finally {
    if (myRunId === currentRunId) {
      const st = useGameStore.getState();
      st.setSpillCameraFocus(null);
      st.setSequencerBusy(false);
    }
  }
}

let activeBouquetId: string | null = null;

async function runSequentialBouquet(payload: BouquetPlayPayload): Promise<void> {
  if (activeBouquetId === payload.id) return;
  const { runId: myRunId, signal } = startExclusiveSequencerRun();
  activeBouquetId = payload.id;
  activePlayingTurnId = null;
  activeBreakId = null;
  activeChaosId = null;
  activeSpillId = null;
  const gen = getCurrentTtsGeneration();
  const store = useGameStore.getState();
  const audioOn = store.audioUnlocked;
  store.setSpillCameraFocus(null);
  store.setSequencerBusy(true);

  // 1. Fase Terkejut (Salting): blush di pipi + pose kaget manis di meja kerja + kamera CLOSEUP_HRD
  store.setBouquetVisual({
    id: payload.id,
    sender: payload.sender,
    replyText: payload.replyText,
    audioBase64: payload.replyAudioBase64,
    phase: 'shock',
    startedAtMs: Date.now(),
    phaseStartedAtMs: Date.now(),
    patienceAfter: payload.patienceAfter,
  });

  try {
    // Pengumuman interkom masuk sambil kamera close-up menyorot Bu HRD yang sedang terkejut salting
    void playSfx('spill_dingdong', audioOn);
    if (payload.announcementAudioBase64 || payload.announcementText) {
      store.setDialogueBanner({
        speaker: 'SYSTEM',
        username: 'SYSTEM',
        text: payload.announcementText,
        jobTitle: '📢 PENGUMUMAN KANTOR',
      });
      await speakClipSequentially({
        text: payload.announcementText,
        audioBase64: payload.announcementAudioBase64,
        role: 'ANNOUNCER',
        audioUnlocked: audioOn,
        generation: gen,
        signal,
      });
      if (!isRunActive(myRunId, signal)) return;
      store.setDialogueBanner(null);
    } else {
      await waitMs(1100, gen, signal);
      if (!isRunActive(myRunId, signal)) return;
    }

    // 2 & 3. Fase Ucapan Terima Kasih + Promosi Komisaris Utama (angguk ramah + TTS lembut salting)
    void playBouquetSparkle(audioOn);
    store.setBouquetPhase('thanks');
    store.setDialogueBanner({
      speaker: 'HRD',
      username: 'BU HRD',
      text: payload.replyText,
      jobTitle: `💐 @${payload.sender.replace(/^@+/, '')} JADI KOMISARIS UTAMA`,
    });

    await speakClipSequentially({
      text: payload.replyText,
      audioBase64: payload.replyAudioBase64,
      role: 'HRD',
      mood: 'shy',
      audioUnlocked: audioOn,
      generation: gen,
      signal,
    });

    if (!isRunActive(myRunId, signal)) return;
    store.setDialogueBanner(null);

    // 4. Fase Kecupan Manis (Flying Kiss + partikel love 3D pink melayang ke kamera + SFX lembut)
    store.setBouquetPhase('kiss');
    playFlyingKiss(audioOn);
    await waitMs(1600, gen, signal);
    if (!isRunActive(myRunId, signal)) return;

    // 5. Cleanup Bersih: hilangkan blush & reset seluruh state buket ke mode pelacakan normal
    const latest = useGameStore.getState();
    latest.setDialogueBanner(null);
    latest.resetBouquetState();
    latest.bumpStageCleanup();
    latest.setSequencerBusy(false);
    activeBouquetId = null;
    socket.emit('bouquet:completed', { id: payload.id });
  } finally {
    if (myRunId === currentRunId) {
      const st = useGameStore.getState();
      st.resetBouquetState();
      st.setSequencerBusy(false);
    }
  }
}

export function useGameSocket(): void {
  const syncFromServer = useGameStore((s) => s.syncFromServer);
  const setSocketConnected = useGameStore((s) => s.setSocketConnected);
  const audioUnlocked = useGameStore((s) => s.audioUnlocked);

  useEffect(() => {
    if (socket.connected) {
      socket.emit('client:audio_status', { unlocked: audioUnlocked });
    }
  }, [audioUnlocked]);

  useEffect(() => {
    setSocketConnected(socket.connected);
    if (socket.connected) {
      socket.emit('client:audio_status', {
        unlocked: useGameStore.getState().audioUnlocked,
      });
    }

    const onConnect = () => {
      setSocketConnected(true);
      socket.emit('client:audio_status', {
        unlocked: useGameStore.getState().audioUnlocked,
      });
    };
    const onDisconnect = () => {
      setSocketConnected(false);
      cancelActiveSequencerRun({ hardClear: false, clearBreak: true });
    };
    const onStateSync = (payload: ServerGameState) => {
      syncFromServer(payload);
    };
    const onTurnPlay = (payload: TurnPlayPayload) => {
      void runSequentialTurn(payload);
    };
    const onTurnAbort = () => {
      if (activePlayingTurnId) {
        cancelActiveSequencerRun({
          hardClear: false,
          clearBreak: false,
          clearChaos: false,
        });
      }
    };
    const onHrdBreakStart = (payload: HrdBreakPlayPayload) => {
      void runSequentialHrdBreak(payload);
    };
    const onHrdBreakShorten = (payload: HrdBreakShortenPayload) => {
      if (!activeBreakId || activeBreakId !== payload.breakId) return;
      activeBreakVipShortened = true;
      const curr = useGameStore.getState().hrdBreakVisual;
      if (curr && curr.breakId === payload.breakId) {
        if (curr.phase === 'CHILL_AT_BALCONY') {
          const clampedEnd = Math.min(
            activeBreakChillDeadlineMs,
            Date.now() + Math.max(1, payload.remainingSeconds) * 1000
          );
          activeBreakChillDeadlineMs = clampedEnd;
          useGameStore.getState().setHrdBreakVisual({
            ...curr,
            chillEndsAtMs: clampedEnd,
            vipShortened: true,
          });
          wakeBreakChillWaiter();
        } else {
          useGameStore.getState().setHrdBreakVisual({
            ...curr,
            vipShortened: true,
          });
        }
      }
    };
    const onHrdBreakAbort = () => {
      if (activeBreakId) {
        cancelActiveSequencerRun({
          hardClear: false,
          clearBreak: true,
          clearChaos: false,
        });
      }
    };
    const onChaosPlay = (payload: ChaosPlayPayload) => {
      void runSequentialChaos(payload);
    };
    const onChaosAbort = () => {
      if (activeChaosId) {
        cancelActiveSequencerRun({
          hardClear: false,
          clearBreak: false,
          clearChaos: true,
        });
      }
    };
    const onSpillQueued = (payload: SpillQueuedPayload) => {
      useGameStore.getState().setSpillQueued({
        spillQueued: true,
        pendingSpillCount: useGameStore.getState().pendingSpillCount + 1,
        pendingSpillSender: payload.senderUsername,
        activeSpill: useGameStore.getState().activeSpill,
      });
    };
    const onSpillPlay = (payload: SpillPlayPayload) => {
      void runSequentialSpill(payload);
    };
    const onBouquetQueued = (payload: BouquetQueuedPayload) => {
      useGameStore.getState().setBouquetQueuedToast({
        id: payload.id,
        sender: payload.sender,
      });
    };
    const onBouquetPlay = (payload: BouquetPlayPayload) => {
      void runSequentialBouquet(payload);
    };
    const onFollowNew = (payload: FollowNotificationPayload) => {
      useGameStore.getState().enqueueFollowEvent(payload);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('state:sync', onStateSync);
    socket.on('turn:play', onTurnPlay);
    socket.on('turn:abort', onTurnAbort);
    socket.on('hrd_break:start', onHrdBreakStart);
    socket.on('hrd_break:shorten', onHrdBreakShorten);
    socket.on('hrd_break:abort', onHrdBreakAbort);
    socket.on('chaos:play', onChaosPlay);
    socket.on('chaos:abort', onChaosAbort);
    socket.on('follow:new', onFollowNew);
    socket.on('spill:queued', onSpillQueued);
    socket.on('spill:play', onSpillPlay);
    socket.on('bouquet:queued', onBouquetQueued);
    socket.on('bouquet:play', onBouquetPlay);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('state:sync', onStateSync);
      socket.off('turn:play', onTurnPlay);
      socket.off('turn:abort', onTurnAbort);
      socket.off('hrd_break:start', onHrdBreakStart);
      socket.off('hrd_break:shorten', onHrdBreakShorten);
      socket.off('hrd_break:abort', onHrdBreakAbort);
      socket.off('chaos:play', onChaosPlay);
      socket.off('chaos:abort', onChaosAbort);
      socket.off('follow:new', onFollowNew);
      socket.off('spill:queued', onSpillQueued);
      socket.off('spill:play', onSpillPlay);
      socket.off('bouquet:queued', onBouquetQueued);
      socket.off('bouquet:play', onBouquetPlay);
    };
  }, [setSocketConnected, syncFromServer]);
}
