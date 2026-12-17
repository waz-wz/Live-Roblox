import { randomUUID } from 'node:crypto';
import {
  MAX_REGULAR_COMMENT_QUEUE,
  REGULAR_QUEUE_STALE_MS,
  USER_COMMENT_COOLDOWN_MS,
  checkSpamOrDuplicateComment,
  evaluateKeywordChatFilter,
  recordAcceptedCommentForDedup,
  resetSpamDedupHistory,
} from '../config/chatFilter.js';
import {
  BOUQUET_SALTING_COOLDOWN_MS,
  GIFT_ACTION_CONFIG,
  SPILL_AIB_COOLDOWN_MS,
  type GiftActionType,
  resolveGiftAction,
} from '../config/gifts.js';
import {
  HRD_BREAK_CHILL_SECONDS,
  HRD_BREAK_INTERVAL_MS,
  HRD_BREAK_SAFETY_TIMEOUT_MS,
  HRD_BREAK_VIP_SHORTEN_SECONDS,
  pickRandomBreakDepartLine,
  pickRandomBreakReturnLine,
} from '../config/hrdBreak.js';
import {
  buildSpillAibIntercomNarration,
  pickAntiRepeatSpillAibTemplate,
} from '../config/spillAib.js';
import {
  type AiDecisionSource,
  evaluateApplicantWithAi,
  generateLocalFallback,
  isRejectOutcome,
  onLlmConfigChanged,
} from '../services/hrdAiService.js';
import { synthesizeEdgeTtsBase64 } from '../services/ttsService.js';
import { tiktokConnector } from '../services/tiktokConnectorService.js';
import type {
  ActiveTurnPublicState,
  ApplicantGender,
  ApplicantItem,
  BouquetAckPayload,
  BouquetPlayPayload,
  BouquetQueuedPayload,
  ChaosEventType,
  ChaosPlayPayload,
  ConnectorStatusState,
  EjectedActorSnapshot,
  EmployeeSlot,
  EventLogEntry,
  FollowNotificationPayload,
  FollowerNpcSlot,
  HrdBreakPlayPayload,
  HrdBreakShortenPayload,
  InputMode,
  PendingSpillAibItem,
  PrefetchedAudioData,
  PrefetchedDecisionData,
  PrefetchedTurnBundle,
  RejectOutcomeType,
  ServerGameState,
  SimCommentPayload,
  SimFollowPayload,
  SimGiftPayload,
  SimOutcomePayload,
  SpillPlayPayload,
  SpillQueuedPayload,
  StageFxEvent,
  StageFxType,
  TurnOutcomeType,
  TurnPlayPayload,
} from '../types/game.js';
import {
  createAppearanceSeed,
  resolveApplicantGender,
} from '../utils/genderResolver.js';
import { isProfaneOrUnsafe } from '../utils/profanityFilter.js';

const MAX_EVENT_LOGS = 30;
const CUBICLE_SLOTS = 12;
const INTERN_SLOTS = 2;
/**
 * Failsafe panjang (60 detik) di server HANYA untuk mencegah antrean macet permanen
 * apabila tab browser crash/freeze di tengah giliran. Dalam kondisi normal, server
 * WAJIB menunggu sinyal ACK `turn:completed` dari client.
 */
const TURN_FAILSAFE_TIMEOUT_MS = 60_000;
const WALK_TO_CUBICLE_BUFFER_MS = 4500;

const DEFAULT_LIKE_TARGET = 1000;
const MIN_LIKE_TARGET = 10;
const MAX_LIKE_TARGET = 100_000;
const CHAOS_FAILSAFE_TIMEOUT_MS = 12_000;
const SPILL_AIB_SAFETY_TIMEOUT_MS = 25_000;
const CHAOS_EVENT_OPTIONS: readonly ChaosEventType[] = [
  'DISCO_PULANG',
  'BONUS_RAIN',
  'BLACKOUT_SLAM',
] as const;
const CHAOS_DURATIONS_MS: Record<ChaosEventType, number> = {
  DISCO_PULANG: 4500,
  BONUS_RAIN: 4000,
  BLACKOUT_SLAM: 3500,
};

const MAX_FOLLOWER_SET_SIZE = 2000;

/** Map outcome/pedoman event -> mood prosody suara Bu HRD di Edge-TTS */
export function outcomeToHrdMood(outcome: TurnOutcomeType): 'angry' | 'sarcastic' | 'neutral' | 'hype' {
  if (isRejectOutcome(outcome)) return 'angry';
  switch (outcome) {
    case 'HIRED':
    case 'ORDAL_HIRED':
      return 'hype';
    case 'MAGANG_UNPAID':
      return 'sarcastic';
    case 'SPILL_AIB':
      return 'angry';
    case 'PHK_MASSAL':
      return 'angry';
    default:
      return 'neutral';
  }
}
const FOLLOW_NOTIFY_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_FOLLOWER_3D_SLOTS = 6;
/** Prioritas antrean ringan Follower: di atas komentar non-follower (0), di bawah VIP MAWAR (250) / ORDAL (300) */
const FOLLOWER_COMMENT_PRIORITY = 50;

const SHIRT_PALETTE = [
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
  '#84cc16',
  '#6366f1',
];

const ROSE_VIP_DEFAULT_COMMENTS = [
  'Permisi Bu HRD, saya melamar lewat jalur cepat VIP Mawar, siap kerja serius di SCBD!',
  'Siang Bu HRD, bawa Mawar buat skip antrean, saya siap tes kerja dan kejar target kantor!',
  'Halo Bu HRD, hadir lewat jalur VIP Mawar, pengalaman kerja siap diadu di kubikel SCBD!',
];

interface BroadcasterCallbacks {
  broadcastState: (nextState: ServerGameState) => void;
  emitTurnPlay: (payload: TurnPlayPayload) => void;
  emitTurnAbort: (reason: string) => void;
  emitHrdBreakStart: (payload: HrdBreakPlayPayload) => void;
  emitHrdBreakShorten: (payload: HrdBreakShortenPayload) => void;
  emitHrdBreakAbort: (reason: string) => void;
  emitChaosPlay: (payload: ChaosPlayPayload) => void;
  emitChaosAbort: (reason: string) => void;
  emitFollowNew: (payload: FollowNotificationPayload) => void;
  emitSpillQueued: (payload: SpillQueuedPayload) => void;
  emitSpillPlay: (payload: SpillPlayPayload) => void;
  emitBouquetQueued: (payload: BouquetQueuedPayload) => void;
  emitBouquetPlay: (payload: BouquetPlayPayload) => void;
}

interface InternalTurnContext {
  turnId: string;
  item: ApplicantItem;
  outcome: TurnOutcomeType;
  jobTitle: string;
  hrdReply: string;
  patienceDelta: number;
  aiSource: AiDecisionSource;
  usedKindHrdBuff: boolean;
  outcomeCommitted: boolean;
  safetyTimer: ReturnType<typeof setTimeout> | null;
}

/** Konfigurasi Continuous Background Prefetch Worker (Dapur Masak di Belakang Layar) */
const MAX_PREFETCH_BUFFER = 3;
const MAX_PREFETCH_CONCURRENCY = 2;
/** Batas indeks antrean maksimal yang tetap menyimpan buffer audio TTS jika tersalip banyak VIP */
const MAX_RETAINED_PREFETCH_INDEX = 6;

const gifterTotals = new Map<string, number>();
const userAvatars = new Map<string, string>();
const lastAcceptedCommentAtByUser = new Map<string, number>();
let inFlightPrefetchCount = 0;
let activeStageLlmPrepCount = 0;
let prefetchEpoch = 0;
/** Memory store username follower (normalized lowercase), dibatasi maks 2.000 entri terakhir */
const followerUsersSet = new Set<string>();
/** Deduplikasi 5 menit agar 1 user yang spam follow/unfollow tidak memicu notifikasi berulang */
const recentFollowNotifiedAt = new Map<string, number>();

let rageResetTimer: ReturnType<typeof setTimeout> | null = null;
let spamSyncTimer: ReturnType<typeof setTimeout> | null = null;
let engagementSyncTimer: ReturnType<typeof setTimeout> | null = null;
let breakSafetyTimer: ReturnType<typeof setTimeout> | null = null;
let chaosSafetyTimer: ReturnType<typeof setTimeout> | null = null;
let spillSafetyTimer: ReturnType<typeof setTimeout> | null = null;
let clientReconnectStartTimer: ReturnType<typeof setTimeout> | null = null;
let callbacks: BroadcasterCallbacks | null = null;
let currentTurn: InternalTurnContext | null = null;
let isProcessingTurn = false;
let isHrdBreakActive = false;
let isChaosActive = false;
let isSpillAibActive = false;
let activeTurnToken: string | null = null;
let activeBreakToken: string | null = null;
let activeChaosToken: string | null = null;
let activeSpillToken: string | null = null;
let lastChaosEventType: ChaosEventType | null = null;
let buffReservedByTurnId: string | null = null;
let manualBreakRequested = false;
let nextScheduledBreakAtMs = Date.now() + HRD_BREAK_INTERVAL_MS;
let lastSpillAibAcceptedAtMs = 0;
let lastBouquetSaltingAcceptedAtMs = 0;

interface BouquetQueueItem {
  id: string;
  sender: string;
  timestamp: number;
  replyText: string;
  announcementText: string;
  announcementAudioBase64: string | null;
  replyAudioBase64: string | null;
  patienceAfter: number;
}
const bouquetQueue: BouquetQueueItem[] = [];
let activeBouquet: BouquetQueueItem | null = null;

/** Pelacak socket client aktif & status unlock audio (mencegah tab bisu memotong tab utama OBS) */
const connectedClientAudioMap = new Map<string, boolean>();

export type EventOrigin = 'simulator' | 'live';

const state: ServerGameState = {
  queue: [],
  currentApplicant: null,
  activeTurn: null,
  hrdBreak: null,
  hrdPatience: 100,
  skippedSpamCount: 0,
  likeProgress: 0,
  likeTarget: DEFAULT_LIKE_TARGET,
  pendingChaosEvent: null,
  chaosQueued: false,
  activeChaos: null,
  kindHrdBuffRemaining: 0,
  followerCount: 0,
  followerNpcs: [],
  spillQueued: false,
  pendingSpillCount: 0,
  pendingSpillSender: null,
  pendingSpillAibs: [],
  activeSpill: null,
  cubicleEmployees: Array.from({ length: CUBICLE_SLOTS }, () => null),
  internEmployees: Array.from({ length: INTERN_SLOTS }, () => null),
  commissioner: null,
  inputMode: 'SIMULATOR',
  connectorStatus: {
    mode: 'SIMULATOR',
    state: 'idle',
    target: '',
    message: 'Mode Simulator lokal aktif.',
  },
  lastEventLog: null,
  eventLogs: [],
  lastFxEvent: null,
  bouquetQueue: [],
  activeBouquet: null,
}; // bouquet sync appended below in getState()

// Saat operator melakukan hot-swap konfigurasi LLM dari panel, bersihkan hasil prefetch
// yang sebelumnya memakai local_fallback atau failed agar antrean langsung merasakan otak AI baru.
onLlmConfigChanged(() => {
  for (const item of state.queue) {
    if (
      item.prefetchStatus === 'failed' ||
      (item.prefetchStatus === 'ready' &&
        item.prefetchedDecision?.aiSource === 'local_fallback')
    ) {
      invalidateApplicantPrefetch(item);
    }
  }
  pumpApplicantPrefetch();
});

export function configureGameBroadcaster(cb: BroadcasterCallbacks): void {
  callbacks = cb;
}

export function registerClientSocket(socketId: string): void {
  connectedClientAudioMap.set(socketId, false);
  if (clientReconnectStartTimer) {
    clearTimeout(clientReconnectStartTimer);
  }
  clientReconnectStartTimer = setTimeout(() => {
    clientReconnectStartTimer = null;
    if (!isStageBusy()) {
      if (state.pendingChaosEvent) {
        startChaosEvent(state.pendingChaosEvent);
      } else if (dispatchNextPendingSpillAib()) {
        return;
      } else if (dispatchNextPendingBouquet()) {
        return;
      } else if (state.queue.length > 0) {
        void maybeStartNextTurn();
      }
    }
  }, 180);
}

export function setClientSocketAudioUnlocked(
  socketId: string,
  unlocked: boolean
): void {
  if (connectedClientAudioMap.has(socketId)) {
    connectedClientAudioMap.set(socketId, Boolean(unlocked));
  }
}

export function canSocketDriveTurnLifecycle(socketId: string): boolean {
  const anyAudioUnlocked = Array.from(connectedClientAudioMap.values()).some(
    Boolean
  );
  if (!anyAudioUnlocked) {
    return true;
  }
  return connectedClientAudioMap.get(socketId) === true;
}

export function unregisterClientSocket(socketId: string): void {
  connectedClientAudioMap.delete(socketId);

  // Jika seluruh tab browser tertutup / satu-satunya tab sedang di-refresh (F5),
  // pulihkan lock giliran yang belum selesai agar saat tab baru siap langsung diputar ulang dengan bersih.
  if (connectedClientAudioMap.size === 0) {
    if (clientReconnectStartTimer) {
      clearTimeout(clientReconnectStartTimer);
      clientReconnectStartTimer = null;
    }

    if (isProcessingTurn || activeTurnToken !== null) {
      if (buffReservedByTurnId && buffReservedByTurnId === activeTurnToken) {
        buffReservedByTurnId = null;
      }
      if (currentTurn && !currentTurn.outcomeCommitted) {
        clearApplicantPrefetchData(currentTurn.item);
        state.queue.unshift(currentTurn.item);
        sortQueueInPlace();
      }
      clearActiveTurnTimers();
      currentTurn = null;
      activeTurnToken = null;
      isProcessingTurn = false;
      state.activeTurn = null;
      state.currentApplicant = null;
      pumpApplicantPrefetch();
    }

    if (isHrdBreakActive || activeBreakToken !== null) {
      clearBreakSafetyTimer();
      activeBreakToken = null;
      isHrdBreakActive = false;
      state.hrdBreak = null;
    }

    if (isChaosActive || activeChaosToken !== null) {
      clearChaosSafetyTimer();
      activeChaosToken = null;
      isChaosActive = false;
      state.activeChaos = null;
    }

    if (isSpillAibActive || activeSpillToken !== null) {
      clearSpillSafetyTimer();
      currentSpillContext = null;
      activeSpillToken = null;
      isSpillAibActive = false;
      state.activeSpill = null;
    }
  }
}

function isStageBusy(): boolean {
  return (
    isProcessingTurn ||
    activeTurnToken !== null ||
    isHrdBreakActive ||
    activeBreakToken !== null ||
    isChaosActive ||
    activeChaosToken !== null ||
    activeBouquet !== null ||
    rageResetTimer !== null ||
    isSpillAibActive ||
    activeSpillToken !== null
  );
}

// Cek jadwal istirahat berkala setiap 5 detik HANYA saat panggung benar-benar idle (tanpa memotong giliran aktif).
const breakIntervalTicker = setInterval(() => {
  if (
    callbacks &&
    connectedClientAudioMap.size > 0 &&
    !isStageBusy() &&
    state.pendingChaosEvent === null &&
    state.pendingSpillAibs.length === 0 &&
    bouquetQueue.length === 0 &&
    (manualBreakRequested || Date.now() >= nextScheduledBreakAtMs)
  ) {
    void maybeStartHrdBreak(manualBreakRequested ? 'manual' : 'scheduled');
  }
}, 5000);
breakIntervalTicker.unref?.();

function emitState(): void {
  if (spamSyncTimer) {
    clearTimeout(spamSyncTimer);
    spamSyncTimer = null;
  }
  if (engagementSyncTimer) {
    clearTimeout(engagementSyncTimer);
    engagementSyncTimer = null;
  }
  callbacks?.broadcastState(getState());
}

function scheduleThrottledEngagementSync(): void {
  if (engagementSyncTimer) {
    return;
  }
  engagementSyncTimer = setTimeout(() => {
    engagementSyncTimer = null;
    callbacks?.broadcastState(getState());
  }, 180);
}

function scheduleThrottledSpamStatSync(): void {
  if (spamSyncTimer) {
    return;
  }
  spamSyncTimer = setTimeout(() => {
    spamSyncTimer = null;
    callbacks?.broadcastState(getState());
  }, 1000);
}

let lastPickedShirtIndex = -1;

function pickShirtColor(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let idx = (hash >>> 0) % SHIRT_PALETTE.length;
  if (idx === lastPickedShirtIndex) {
    idx = (idx + 1) % SHIRT_PALETTE.length;
  }
  lastPickedShirtIndex = idx;
  return SHIRT_PALETTE[idx];
}

/**
 * Buat avatar fallback SVG data URI otomatis jika foto profil penonton tidak tersedia,
 * bebas masalah CORS untuk tag <img> maupun tekstur WebGL.
 */
function buildFallbackAvatarDataUri(username: string, bgColor: string): string {
  const clean = username.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const initials = (clean.slice(0, 2) || 'SC').replace(/[<>&"']/g, '');
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(bgColor) ? bgColor : '#3b82f6';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="${safeColor}"/><circle cx="48" cy="48" r="44" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="4"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="34">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function sanitizeAvatarUrl(raw: string | undefined): string | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function resolveUserProfilePicture(
  username: string,
  shirtColor: string,
  incomingUrl?: string
): string {
  const userKey = username.toLowerCase();
  const cleanIncoming = sanitizeAvatarUrl(incomingUrl);
  if (cleanIncoming) {
    userAvatars.set(userKey, cleanIncoming);
    return cleanIncoming;
  }
  return (
    userAvatars.get(userKey) ?? buildFallbackAvatarDataUri(username, shirtColor)
  );
}

function clampPatience(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function appendLog(type: EventLogEntry['type'], message: string): void {
  const entry: EventLogEntry = {
    id: randomUUID(),
    type,
    message,
    timestamp: Date.now(),
  };
  state.lastEventLog = entry;
  state.eventLogs = [entry, ...state.eventLogs].slice(0, MAX_EVENT_LOGS);
}

function setFxEvent(fx: Omit<StageFxEvent, 'id' | 'timestamp'>): void {
  state.lastFxEvent = {
    ...fx,
    id: randomUUID(),
    timestamp: Date.now(),
  };
}

function sortQueueInPlace(): void {
  state.queue.sort((a, b) => {
    if (b.priority !== a.priority) {
      return b.priority - a.priority;
    }
    return a.joinedAt - b.joinedAt;
  });
}

function insertSortedByPriority(item: ApplicantItem): void {
  state.queue.push(item);
  sortQueueInPlace();
}

function assignCubicleSlot(params: {
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  jobTitle?: string;
  id?: string;
}): { slotIndex: number; employee: EmployeeSlot } {
  const now = Date.now();
  const emptyIndices: number[] = [];
  const occupiedIndices: number[] = [];

  state.cubicleEmployees.forEach((slot, idx) => {
    if (slot === null) {
      emptyIndices.push(idx);
    } else {
      occupiedIndices.push(idx);
    }
  });

  let targetIndex: number;
  if (emptyIndices.length > 0) {
    targetIndex = emptyIndices[0];
  } else {
    const settledIndices = occupiedIndices.filter((idx) => {
      const occupant = state.cubicleEmployees[idx];
      return occupant !== null && now - occupant.hiredAt >= WALK_TO_CUBICLE_BUFFER_MS;
    });
    const pool = settledIndices.length > 0 ? settledIndices : occupiedIndices;
    targetIndex = pool[Math.floor(Math.random() * pool.length)] ?? 0;
    state.cubicleEmployees[targetIndex] = null;
  }

  const employee: EmployeeSlot = {
    id: params.id ?? randomUUID(),
    username: params.username,
    shirtColor: params.shirtColor,
    gender: params.gender,
    appearanceSeed: params.appearanceSeed,
    profilePictureUrl: params.profilePictureUrl,
    jobTitle: params.jobTitle,
    role: 'cubicle',
    hiredAt: now,
  };
  state.cubicleEmployees[targetIndex] = employee;
  return { slotIndex: targetIndex, employee };
}

function assignInternSlot(params: {
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  jobTitle?: string;
  id?: string;
}): { slotIndex: number; employee: EmployeeSlot } {
  let targetIndex = state.internEmployees.findIndex((slot) => slot === null);

  if (targetIndex === -1) {
    let oldestIndex = 0;
    let oldestTime = Number.POSITIVE_INFINITY;
    state.internEmployees.forEach((slot, idx) => {
      if (slot && slot.hiredAt < oldestTime) {
        oldestTime = slot.hiredAt;
        oldestIndex = idx;
      }
    });
    targetIndex = oldestIndex;
  }

  const employee: EmployeeSlot = {
    id: params.id ?? randomUUID(),
    username: params.username,
    shirtColor: params.shirtColor,
    gender: params.gender,
    appearanceSeed: params.appearanceSeed,
    profilePictureUrl: params.profilePictureUrl,
    jobTitle: params.jobTitle,
    role: 'intern',
    hiredAt: Date.now(),
  };
  state.internEmployees[targetIndex] = employee;
  return { slotIndex: targetIndex, employee };
}

function schedulePatienceReset(): void {
  if (rageResetTimer) {
    clearTimeout(rageResetTimer);
  }
  rageResetTimer = setTimeout(() => {
    rageResetTimer = null;
    state.hrdPatience = 100;
    appendLog('system', 'HRD tarik napas SCBD — kesabaran reset kembali ke 100%.');
    emitState();
    if (!isStageBusy()) {
      if (state.pendingChaosEvent) {
        startChaosEvent(state.pendingChaosEvent);
      } else if (!dispatchNextPendingSpillAib() && !dispatchNextPendingBouquet()) {
        void maybeStartNextTurn();
      }
    }
  }, 1300);
}

function checkAndTriggerHrdRage(emitRageFx = true): void {
  if (state.hrdPatience > 0) {
    return;
  }
  state.hrdPatience = 0;
  if (emitRageFx) {
    setFxEvent({ type: 'hrd_rage' });
  }
  appendLog('system', 'HRD NGAMUK! Kesabaran 0% — meja bergetar lalu reset ke 100%!');
  schedulePatienceReset();
}

function sanitizeUsername(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/^@+/, '');
  return trimmed.length > 0 ? trimmed.slice(0, 32) : 'pelamar_scbd';
}

function defaultGiftComment(action: GiftActionType): string {
  switch (action) {
    case 'KOPI':
      return 'Siang Bu HRD, saya bawain kopi susu SCBD biar Ibu semangat interview saya!';
    case 'ORDAL':
      return 'Permisi Bu HRD, saya kirim Jari Hati lewat jalur ordal titipan Pak Komisaris!';
    case 'SPILL_AIB':
      return 'Bu HRD, ada staf kubikel belakang yang ketahuan gibahin Ibu di grup kantor!';
    case 'PHK_MASSAL':
      return 'Perhatian! Komisaris Utama baru mengirim Donat keputusan PHK Massal!';
    case 'MAWAR':
      return ROSE_VIP_DEFAULT_COMMENTS[
        Math.floor(Math.random() * ROSE_VIP_DEFAULT_COMMENTS.length)
      ];
    case 'REGULER':
    default:
      return 'Permisi Bu HRD, saya kirim gift dan siap diinterview kerja di SCBD!';
  }
}

const REJECT_FX_META: Record<
  RejectOutcomeType,
  { fxType: StageFxType; logSuffix: string }
> = {
  REJECTED_TRAPDOOR: {
    fxType: 'rejected_trapdoor',
    logSuffix: 'jatuh ke lubang PENGANGGURAN!',
  },
  REJECTED_EJECT: {
    fxType: 'rejected_eject',
    logSuffix: 'dilontarkan keluar atap SCBD!',
  },
  REJECTED_GIANT_FIST: {
    fxType: 'rejected_giant_fist',
    logSuffix: 'ditonjok Tinju Raksasa HRD!',
  },
  REJECTED_CV_CRUSH: {
    fxType: 'rejected_cv_crush',
    logSuffix: 'digeprek Stempel GAGAL ATS!',
  },
  REJECTED_CRANE_HOOK: {
    fxType: 'rejected_crane_hook',
    logSuffix: 'diangkut Kait Derek keluar kantor!',
  },
  REJECTED_TORNADO_SPIN: {
    fxType: 'rejected_tornado_spin',
    logSuffix: 'diputar Tornado SCBD keluar gedung!',
  },
  REJECTED_UFO_ABDUCT: {
    fxType: 'rejected_ufo_abduct',
    logSuffix: 'ditarik UFO keluar orbit SCBD!',
  },
  REJECTED_BOWLING_STRIKE: {
    fxType: 'rejected_bowling_strike',
    logSuffix: 'ditendang Bowling Strike keluar SCBD!',
  },
};

/**
 * Buang referensi berat (base64 audio, decision internal, Promise) saat menyalin
 * ApplicantItem ke payload Socket.IO agar state:sync tetap super ringan & JSON-clean.
 */
function sanitizeApplicantForBroadcast(item: ApplicantItem): ApplicantItem {
  const {
    prefetchedDecision: _decision,
    prefetchedAudio: _audio,
    prefetchPromise: _promise,
    prefetchCacheKey: _cacheKey,
    prefetchToken: _token,
    ...publicFields
  } = item;
  return publicFields;
}

export function getState(): ServerGameState {
  return {
    ...state,
    queue: state.queue.map(sanitizeApplicantForBroadcast),
    currentApplicant: state.currentApplicant
      ? sanitizeApplicantForBroadcast(state.currentApplicant)
      : null,
    activeTurn: state.activeTurn ? { ...state.activeTurn } : null,
    hrdBreak: state.hrdBreak ? { ...state.hrdBreak } : null,
    activeChaos: state.activeChaos ? { ...state.activeChaos } : null,
    pendingSpillAibs: [...state.pendingSpillAibs],
    activeSpill: state.activeSpill ? { ...state.activeSpill } : null,
    followerNpcs: [...state.followerNpcs],
    cubicleEmployees: [...state.cubicleEmployees],
    internEmployees: [...state.internEmployees],
    commissioner: state.commissioner ? { ...state.commissioner } : null,
    connectorStatus: { ...state.connectorStatus },
    lastEventLog: state.lastEventLog ? { ...state.lastEventLog } : null,
    eventLogs: [...state.eventLogs],
    lastFxEvent: state.lastFxEvent ? { ...state.lastFxEvent } : null,
    bouquetQueue: [...bouquetQueue],
    activeBouquet: activeBouquet ? { ...activeBouquet } : null,
  };
}

export function updateConnectorStatus(status: ConnectorStatusState): void {
  state.connectorStatus = { ...status };
  if (
    status.state === 'connected' ||
    status.state === 'error' ||
    status.state === 'disconnected'
  ) {
    appendLog('system', `[${status.mode}] ${status.message}`);
  }
  emitState();
}

function clearActiveTurnTimers(): void {
  if (currentTurn?.safetyTimer) {
    clearTimeout(currentTurn.safetyTimer);
    currentTurn.safetyTimer = null;
  }
}

function applyTurnOutcomeState(ctx: InternalTurnContext): void {
  if (ctx.outcomeCommitted) {
    return;
  }
  ctx.outcomeCommitted = true;

  const { item, outcome, jobTitle, patienceDelta } = ctx;
  state.hrdPatience = clampPatience(state.hrdPatience + patienceDelta);

  if (state.activeTurn && state.activeTurn.turnId === ctx.turnId) {
    state.activeTurn = {
      ...state.activeTurn,
      phase: 'OUTCOME',
    };
  }

  if (isRejectOutcome(outcome)) {
    state.currentApplicant = null;
    const meta = REJECT_FX_META[outcome];
    setFxEvent({
      type: meta.fxType,
      actor: {
        id: item.id,
        username: item.username,
        shirtColor: item.shirtColor,
        gender: item.gender,
        appearanceSeed: item.appearanceSeed,
        profilePictureUrl: item.profilePictureUrl,
        role: 'applicant',
      },
    });
    appendLog(
      'system',
      `${outcome}: @${item.username} (${jobTitle}) ${meta.logSuffix}`
    );
  } else {
    switch (outcome) {
      case 'HIRED': {
        state.currentApplicant = null;
        const { slotIndex, employee } = assignCubicleSlot({
          username: item.username,
          shirtColor: item.shirtColor,
          gender: item.gender,
          appearanceSeed: item.appearanceSeed,
          profilePictureUrl: item.profilePictureUrl,
          jobTitle,
          id: item.id,
        });
        setFxEvent({
          type: 'hired',
          actor: {
            id: employee.id,
            username: employee.username,
            shirtColor: employee.shirtColor,
            gender: employee.gender,
            appearanceSeed: employee.appearanceSeed,
            profilePictureUrl: employee.profilePictureUrl,
            role: 'cubicle',
            slotIndex,
          },
        });
        appendLog(
          'system',
          `HIRED: @${employee.username} (${jobTitle}) masuk Kubikel #${slotIndex + 1}!`
        );
        break;
      }

      case 'ORDAL_HIRED': {
        state.currentApplicant = null;
        const { slotIndex, employee } = assignCubicleSlot({
          username: item.username,
          shirtColor: item.shirtColor,
          gender: item.gender,
          appearanceSeed: item.appearanceSeed,
          profilePictureUrl: item.profilePictureUrl,
          jobTitle,
          id: item.id,
        });
        setFxEvent({
          type: 'ordal',
          triggeredBy: item.username,
          actor: {
            id: employee.id,
            username: employee.username,
            shirtColor: employee.shirtColor,
            gender: employee.gender,
            appearanceSeed: employee.appearanceSeed,
            profilePictureUrl: employee.profilePictureUrl,
            role: 'cubicle',
            slotIndex,
          },
        });
        appendLog(
          'gift',
          `JALUR ORDAL: @${employee.username} (${jobTitle}) auto-HIRED di Kubikel #${slotIndex + 1}!`
        );
        break;
      }

      case 'MAGANG_UNPAID': {
        state.currentApplicant = null;
        const { slotIndex, employee } = assignInternSlot({
          username: item.username,
          shirtColor: item.shirtColor,
          gender: item.gender,
          appearanceSeed: item.appearanceSeed,
          profilePictureUrl: item.profilePictureUrl,
          jobTitle,
          id: item.id,
        });
        setFxEvent({
          type: 'magang_unpaid',
          actor: {
            id: employee.id,
            username: employee.username,
            shirtColor: employee.shirtColor,
            gender: employee.gender,
            appearanceSeed: employee.appearanceSeed,
            profilePictureUrl: employee.profilePictureUrl,
            role: 'intern',
            slotIndex,
          },
        });
        appendLog(
          'system',
          `MAGANG_UNPAID: @${employee.username} (${jobTitle}) menyapu di Pojok Magang #${slotIndex + 1}!`
        );
        break;
      }

      case 'SPILL_AIB': {
        const occupiedIndices = state.cubicleEmployees
          .map((slot, index) => (slot ? index : -1))
          .filter((index) => index !== -1);

        let ejectedActors: EjectedActorSnapshot[] = [];
        if (occupiedIndices.length > 0) {
          const pickedIdx =
            occupiedIndices[Math.floor(Math.random() * occupiedIndices.length)];
          const victim = state.cubicleEmployees[pickedIdx];
          if (victim) {
            state.cubicleEmployees[pickedIdx] = null;
            ejectedActors = [
              {
                id: victim.id,
                username: victim.username,
                shirtColor: victim.shirtColor,
                gender: victim.gender,
                appearanceSeed: victim.appearanceSeed,
                profilePictureUrl: victim.profilePictureUrl,
                role: 'cubicle',
                slotIndex: pickedIdx,
              },
            ];
          }
        }

        setFxEvent({
          type: 'spill_aib',
          triggeredBy: item.username,
          ejectedActors,
        });
        appendLog(
          'gift',
          ejectedActors.length > 0
            ? `SPILL AIB oleh @${item.username}! @${ejectedActors[0].username} terpental keluar kubikel!`
            : `SPILL AIB oleh @${item.username}! Kesabaran HRD turun menjadi ${state.hrdPatience}%.`
        );
        break;
      }

      case 'PHK_MASSAL': {
        const ejectedActors: EjectedActorSnapshot[] = [];

        state.cubicleEmployees.forEach((slot, idx) => {
          if (slot) {
            ejectedActors.push({
              id: slot.id,
              username: slot.username,
              shirtColor: slot.shirtColor,
              gender: slot.gender,
              appearanceSeed: slot.appearanceSeed,
              profilePictureUrl: slot.profilePictureUrl,
              role: 'cubicle',
              slotIndex: idx,
            });
          }
        });

        state.internEmployees.forEach((slot, idx) => {
          if (slot) {
            ejectedActors.push({
              id: slot.id,
              username: slot.username,
              shirtColor: slot.shirtColor,
              gender: slot.gender,
              appearanceSeed: slot.appearanceSeed,
              profilePictureUrl: slot.profilePictureUrl,
              role: 'intern',
              slotIndex: idx,
            });
          }
        });

        state.cubicleEmployees = Array.from({ length: CUBICLE_SLOTS }, () => null);
        state.internEmployees = Array.from({ length: INTERN_SLOTS }, () => null);

        const totalCoins = gifterTotals.get(item.username.toLowerCase()) ?? item.coins ?? 500;
        state.commissioner = {
          username: item.username,
          displayName: item.username,
          avatarUrl:
            item.profilePictureUrl ?? userAvatars.get(item.username.toLowerCase()),
          totalCoins,
          badgeLabel: `SULTAN PHK MASSAL • ${totalCoins} COINS`,
        };

        setFxEvent({
          type: 'phk_massal',
          triggeredBy: item.username,
          ejectedActors,
        });
        appendLog(
          'gift',
          `PHK MASSAL oleh @${item.username}! ${ejectedActors.length} staf terpental & @${item.username} resmi KOMISARIS UTAMA!`
        );
        break;
      }
    }
  }

  if (state.hrdPatience <= 0) {
    checkAndTriggerHrdRage(
      outcome !== 'SPILL_AIB' &&
        outcome !== 'PHK_MASSAL' &&
        !isRejectOutcome(outcome)
    );
  }

  emitState();
}

// ============================================================================
// CONTINUOUS BACKGROUND PREFETCH WORKER (Dapur Masak di Belakang Layar)
// ============================================================================

function buildPrefetchKey(item: ApplicantItem, kindHrdBuff: boolean): string {
  return [
    item.id,
    `p=${item.priority}`,
    `ga=${item.giftAction ?? 'NONE'}`,
    `rose=${item.isRoseSkip ? '1' : '0'}`,
    `src=${item.source}`,
    `buff=${kindHrdBuff ? '1' : '0'}`,
    item.comment,
  ].join('::');
}

function willApplicantEnterAiEvaluation(item: ApplicantItem): boolean {
  if (
    item.giftAction === 'PHK_MASSAL' ||
    item.giftAction === 'SPILL_AIB' ||
    item.giftAction === 'ORDAL'
  ) {
    return false;
  }
  if (item.source === 'comment' && !item.giftAction) {
    const keywordEval = evaluateKeywordChatFilter(item.comment, {
      commitRejectHistory: false,
    });
    if (keywordEval.bypassLlm) {
      return false;
    }
  }
  return true;
}

/**
 * Bersihkan hasil keputusan, buffer audio TTS, dan referensi Promise pada item pelamar
 * agar memori langsung dibebaskan oleh Garbage Collector (anti memory-leak).
 */
function clearApplicantPrefetchData(item: ApplicantItem): void {
  item.prefetchStatus = 'idle';
  item.prefetchedDecision = undefined;
  item.prefetchedAudio = undefined;
  item.prefetchPromise = undefined;
  item.prefetchCacheKey = undefined;
  item.prefetchToken = undefined;
}

/**
 * Invalidate cache prefetch item antrean ketika status/prioritas/gift berubah
 * (misal naik jadi MAWAR / ORDAL atau mendapat Buff Hujan Bonus).
 */
function invalidateApplicantPrefetch(item: ApplicantItem): void {
  clearApplicantPrefetchData(item);
}

function clearAllApplicantPrefetches(): void {
  prefetchEpoch += 1;
  for (const item of state.queue) {
    clearApplicantPrefetchData(item);
  }
}

function buildEmergencyGalakFallbackBundle(
  item: ApplicantItem,
  cacheKey: string,
  kindHrdBuff: boolean
): PrefetchedTurnBundle {
  const isChaosGift =
    item.giftAction === 'SPILL_AIB' || item.giftAction === 'PHK_MASSAL';
  const fallback = generateLocalFallback(
    item.username,
    item.comment,
    item.giftAction,
    true,
    kindHrdBuff
  );
  return {
    cacheKey,
    decision: {
      outcome: fallback.outcome,
      jobTitle: fallback.job_title,
      hrdReply: fallback.hrd_reply,
      patienceDelta:
        item.giftAction === 'KOPI'
          ? Math.max(fallback.patience_delta, GIFT_ACTION_CONFIG.KOPI.patienceDelta)
          : fallback.patience_delta,
      aiSource: 'local_fallback',
      usedKindHrdBuff: kindHrdBuff,
      applicantSpokenText: isChaosGift
        ? `Pengumuman gift dari ${item.username}. ${item.comment}`
        : item.comment,
    },
    audio: {
      applicantAudioBase64: null,
      hrdAudioBase64: null,
    },
  };
}

async function prepareTurnDataForApplicant(
  item: ApplicantItem,
  referencePatience: number,
  kindHrdBuff = false
): Promise<PrefetchedTurnBundle> {
  const cacheKey = buildPrefetchKey(item, kindHrdBuff);
  const isChaosGift =
    item.giftAction === 'SPILL_AIB' || item.giftAction === 'PHK_MASSAL';

  let outcome: TurnOutcomeType = 'REJECTED_TRAPDOOR';
  let jobTitle = 'Kandidat SCBD';
  let hrdReply = 'Hah?! Melamar kerja di SCBD kok tidak siap mental, keluar sana!';
  let patienceDelta = -5;
  let aiSource: AiDecisionSource = 'local_fallback';
  let usedKindHrdBuff = false;
  let bypassLogMessage: string | undefined;

  if (item.giftAction === 'PHK_MASSAL') {
    outcome = 'PHK_MASSAL';
    jobTitle = 'Komisaris Utama Baru';
    hrdReply = `Perhatian seluruh staf! Komisaris baru ${item.username} ngamuk, kalian semua resmi di-PHK sekarang juga!`;
    patienceDelta = GIFT_ACTION_CONFIG.PHK_MASSAL.patienceDelta;
    aiSource = 'gift_script';
  } else if (item.giftAction === 'SPILL_AIB') {
    outcome = 'SPILL_AIB';
    jobTitle = 'Intel Gibah Kantor';
    hrdReply =
      'Apa?! Ada karyawan kubikel berani gibahin saya di jam kerja?! Langsung saya tendang keluar ruangan!';
    patienceDelta = GIFT_ACTION_CONFIG.SPILL_AIB.patienceDelta;
    aiSource = 'gift_script';
  } else if (item.giftAction === 'ORDAL') {
    outcome = 'ORDAL_HIRED';
    jobTitle = 'Titipan Jalur Ordal';
    hrdReply =
      'Eh astaga keluarga Pak Komisaris! Maaf tadi saya galak, silakan langsung duduk di kubikel VIP ya kak!';
    patienceDelta = GIFT_ACTION_CONFIG.ORDAL.patienceDelta;
    aiSource = 'gift_script';
  } else {
    const keywordEval = evaluateKeywordChatFilter(item.comment, {
      commitRejectHistory: true,
    });
    if (item.source === 'comment' && !item.giftAction && keywordEval.bypassLlm) {
      outcome = keywordEval.bypassOutcome ?? 'REJECTED_TRAPDOOR';
      jobTitle = keywordEval.bypassJobTitle ?? 'Gagal Seleksi ATS';
      hrdReply =
        keywordEval.bypassHrdReply ??
        `Masuk kantor SCBD cuma bilang '${item.comment}' doang tanpa skill, dikira pos satpam?! Keluar!`;
      patienceDelta = -5;
      aiSource = 'short_bypass';
      bypassLogMessage = `[HEMAT-TOKEN] Komentar singkat/sapaan @${item.username} ("${item.comment}") di-bypass tanpa panggil LLM.`;
    } else {
      usedKindHrdBuff = kindHrdBuff;
      const aiEval = await evaluateApplicantWithAi({
        username: item.username,
        comment: keywordEval.extractedPayload || item.comment,
        giftAction: item.giftAction,
        hrdPatience: referencePatience,
        kindHrdBuff,
      });
      outcome = aiEval.outcome;
      jobTitle = aiEval.job_title;
      hrdReply = aiEval.hrd_reply;
      patienceDelta =
        item.giftAction === 'KOPI'
          ? Math.max(aiEval.patience_delta, GIFT_ACTION_CONFIG.KOPI.patienceDelta)
          : aiEval.patience_delta;
      aiSource = aiEval.source;
    }
  }

  const applicantSpokenText = isChaosGift
    ? `Pengumuman gift dari ${item.username}. ${item.comment}`
    : item.comment;

  // Sintesis Edge-TTS 2 suara secara paralel di background mengikuti gender pelamar vs Ibu HRD Galak
  const hrdMood = outcomeToHrdMood(outcome);
  const [applicantAudioBase64, hrdAudioBase64] = await Promise.all([
    synthesizeEdgeTtsBase64(applicantSpokenText, 'APPLICANT', {
      gender: item.gender,
      seed: item.appearanceSeed,
    }),
    synthesizeEdgeTtsBase64(hrdReply, 'HRD', {
      seed: item.id,
      mood: hrdMood,
    }),
  ]);

  const decision: PrefetchedDecisionData = {
    outcome,
    jobTitle,
    hrdReply,
    patienceDelta,
    aiSource,
    usedKindHrdBuff,
    applicantSpokenText,
    bypassLogMessage,
  };

  const audio: PrefetchedAudioData = {
    applicantAudioBase64,
    hrdAudioBase64,
  };

  return {
    cacheKey,
    decision,
    audio,
  };
}

function startBackgroundPrefetchTask(
  item: ApplicantItem,
  expectedKey: string,
  referencePatience: number,
  kindHrdBuff: boolean
): void {
  const taskToken = randomUUID();
  const taskEpoch = prefetchEpoch;
  const snapshot: ApplicantItem = {
    ...item,
    prefetchedDecision: undefined,
    prefetchedAudio: undefined,
    prefetchPromise: undefined,
  };

  item.prefetchStatus = 'pending';
  item.prefetchCacheKey = expectedKey;
  item.prefetchToken = taskToken;
  item.prefetchedDecision = undefined;
  item.prefetchedAudio = undefined;

  inFlightPrefetchCount += 1;

  const workPromise = prepareTurnDataForApplicant(
    snapshot,
    referencePatience,
    kindHrdBuff
  )
    .then((bundle) => {
      if (taskEpoch === prefetchEpoch && item.prefetchToken === taskToken) {
        item.prefetchedDecision = bundle.decision;
        item.prefetchedAudio = bundle.audio;
        item.prefetchStatus = 'ready';
      }
      return bundle;
    })
    .catch((err) => {
      console.error(
        `[PREFETCH-WORKER] Gagal memasak prefetch untuk @${snapshot.username}:`,
        err instanceof Error ? err.message : String(err)
      );
      if (taskEpoch === prefetchEpoch && item.prefetchToken === taskToken) {
        item.prefetchedDecision = undefined;
        item.prefetchedAudio = undefined;
        item.prefetchPromise = undefined;
        item.prefetchStatus = 'failed';
      }
      throw err;
    })
    .finally(() => {
      inFlightPrefetchCount = Math.max(0, inFlightPrefetchCount - 1);
      // Segera lanjut masak pelamar berikutnya di top-3 begitu 1 slot worker kosong
      queueMicrotask(() => {
        pumpApplicantPrefetch();
      });
    });

  // Cegah unhandledRejection bila promise ditolak ketika item belum dikonsumsi panggung
  void workPromise.catch(() => {});
  item.prefetchPromise = workPromise;
}

/**
 * Continuous Background Prefetch Worker Loop:
 * - Berjalan terus secara independen di belakang layar tanpa peduli status panggung
 *   (interview aktif, animasi outcome, spill_aib, buket bunga, HRD istirahat, chaos, PHK, maupun idle).
 * - Bounded Buffer: hanya pre-generate maksimal 3 pelamar terdepan (`MAX_PREFETCH_BUFFER = 3`).
 * - Concurrency Limit: maksimal 2 request berjalan bersamaan (`MAX_PREFETCH_CONCURRENCY = 2`).
 * - Priority-Aware & Cache Invalidation: otomatis memasak ulang item yang berubah status/prioritasnya,
 *   serta membersihkan buffer audio item yang terlempar jauh ke belakang agar hemat RAM.
 */
export function pumpApplicantPrefetch(): void {
  if (state.queue.length === 0) {
    return;
  }

  // Lepas buffer audio base64 untuk item yang terdorong terlalu jauh ke belakang (> index 6) oleh banjir VIP
  for (let i = MAX_RETAINED_PREFETCH_INDEX; i < state.queue.length; i += 1) {
    const farItem = state.queue[i];
    if (farItem && farItem.prefetchStatus === 'ready') {
      clearApplicantPrefetchData(farItem);
    }
  }

  const projectedPatience =
    currentTurn && !currentTurn.outcomeCommitted
      ? clampPatience(state.hrdPatience + currentTurn.patienceDelta)
      : state.hrdPatience;

  let remainingUnreservedBuffs =
    buffReservedByTurnId !== null
      ? Math.max(0, state.kindHrdBuffRemaining - 1)
      : state.kindHrdBuffRemaining;

  // Batasi total konkurensi agar proxy LLM tidak kena HTTP 429
  const maxBackgroundSlots =
    activeStageLlmPrepCount > 0
      ? Math.max(1, MAX_PREFETCH_CONCURRENCY - activeStageLlmPrepCount)
      : MAX_PREFETCH_CONCURRENCY;

  const frontWindowCount = Math.min(state.queue.length, MAX_PREFETCH_BUFFER);

  for (let i = 0; i < frontWindowCount; i += 1) {
    const item = state.queue[i];
    if (!item) continue;

    const itemWillUseBuff =
      remainingUnreservedBuffs > 0 && willApplicantEnterAiEvaluation(item);
    if (itemWillUseBuff) {
      remainingUnreservedBuffs -= 1;
    }

    const expectedKey = buildPrefetchKey(item, itemWillUseBuff);

    // Cache Invalidation otomatis jika status prioritas / giftAction / buff berubah
    if (
      item.prefetchStatus &&
      item.prefetchStatus !== 'idle' &&
      item.prefetchCacheKey !== expectedKey
    ) {
      invalidateApplicantPrefetch(item);
    }

    if (!item.prefetchStatus) {
      item.prefetchStatus = 'idle';
    }

    if (item.prefetchStatus !== 'idle') {
      continue;
    }

    if (inFlightPrefetchCount >= maxBackgroundSlots) {
      break;
    }

    startBackgroundPrefetchTask(
      item,
      expectedKey,
      projectedPatience,
      itemWillUseBuff
    );
  }
}

// Safety heartbeat ringan di background agar worker selalu self-healing tanpa membebani CPU
const prefetchHeartbeatTicker = setInterval(() => {
  if (state.queue.length > 0) {
    pumpApplicantPrefetch();
  }
}, 3000);
prefetchHeartbeatTicker.unref?.();

function clearChaosSafetyTimer(): void {
  if (chaosSafetyTimer) {
    clearTimeout(chaosSafetyTimer);
    chaosSafetyTimer = null;
  }
}

function pickAntiRepeatChaosEvent(): ChaosEventType {
  const candidates = CHAOS_EVENT_OPTIONS.filter(
    (opt) => opt !== lastChaosEventType
  );
  const pool = candidates.length > 0 ? candidates : CHAOS_EVENT_OPTIONS;
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? 'DISCO_PULANG';
  lastChaosEventType = chosen;
  return chosen;
}

function startChaosEvent(
  chaosType: ChaosEventType,
  source: 'like_target' | 'manual' = 'like_target'
): void {
  if (
    isProcessingTurn ||
    isHrdBreakActive ||
    isChaosActive ||
    activeTurnToken !== null ||
    activeBreakToken !== null ||
    activeChaosToken !== null ||
    connectedClientAudioMap.size === 0
  ) {
    state.pendingChaosEvent = chaosType;
    state.chaosQueued = true;
    emitState();
    return;
  }

  const chaosId = randomUUID();
  isChaosActive = true;
  activeChaosToken = chaosId;
  lastChaosEventType = chaosType;
  state.pendingChaosEvent = null;
  state.chaosQueued = false;

  const durationMs = CHAOS_DURATIONS_MS[chaosType];
  const likeTargetSnapshot = state.likeTarget;
  const logType = source === 'manual' ? 'control' : 'system';

  if (chaosType === 'DISCO_PULANG') {
    if (rageResetTimer) {
      clearTimeout(rageResetTimer);
      rageResetTimer = null;
    }
    state.hrdPatience = clampPatience(state.hrdPatience + 20);
    appendLog(
      logType,
      `🕺 GACHA CHAOS (${likeTargetSnapshot} LIKE): Disko Jam Pulang! Kesabaran HRD +20% (kini ${state.hrdPatience}%).`
    );
  } else if (chaosType === 'BONUS_RAIN') {
    state.kindHrdBuffRemaining = 1;
    buffReservedByTurnId = null;
    // Key prefetch berubah otomatis (buff=1) sehingga pelamar terdepan langsung dimasak ulang memakai Buff HRD Baik!
    appendLog(
      logType,
      `💸 GACHA CHAOS (${likeTargetSnapshot} LIKE): Hujan Bonus SCBD! Buff HRD Agak Baik aktif (1 pelamar).`
    );
  } else {
    appendLog(
      logType,
      `⚡ GACHA CHAOS (${likeTargetSnapshot} LIKE): Mati Lampu & Gebrak Meja! Token listrik SCBD habis!`
    );
  }

  state.activeChaos = {
    chaosId,
    type: chaosType,
    durationMs,
    likeTargetSnapshot,
    startedAt: Date.now(),
  };

  clearChaosSafetyTimer();
  chaosSafetyTimer = setTimeout(() => {
    if (isChaosActive && activeChaosToken === chaosId) {
      appendLog(
        'system',
        'Failsafe timeout (12s) Gacha Chaos tercapai -> lanjutkan antrean pelamar.'
      );
      handleChaosFinished(chaosId);
    }
  }, CHAOS_FAILSAFE_TIMEOUT_MS);

  emitState();

  callbacks?.emitChaosPlay({
    chaosId,
    type: chaosType,
    durationMs,
    likeTargetSnapshot,
  });

  pumpApplicantPrefetch();
}

function queueOrStartChaosEvent(
  chaosType: ChaosEventType,
  source: 'like_target' | 'manual'
): void {
  state.pendingChaosEvent = chaosType;

  const stageIdle =
    !isProcessingTurn &&
    !isHrdBreakActive &&
    !isChaosActive &&
    activeTurnToken === null &&
    activeBreakToken === null &&
    activeChaosToken === null &&
    connectedClientAudioMap.size > 0;

  if (stageIdle) {
    startChaosEvent(chaosType, source);
    return;
  }

  state.chaosQueued = true;
  appendLog(
    source === 'manual' ? 'control' : 'system',
    `⚡ CHAOS SIAP MELEDAK (${chaosType})! Menunggu giliran aktif selesai tanpa memotong interview.`
  );
  emitState();
}

export function handleChaosFinished(chaosId: string): ServerGameState {
  if (!isChaosActive || !activeChaosToken || activeChaosToken !== chaosId) {
    return getState();
  }

  clearChaosSafetyTimer();
  isChaosActive = false;
  activeChaosToken = null;
  state.activeChaos = null;
  state.chaosQueued = state.pendingChaosEvent !== null;
  emitState();

  if (state.pendingChaosEvent) {
    startChaosEvent(state.pendingChaosEvent);
    return getState();
  }

  if (manualBreakRequested || Date.now() >= nextScheduledBreakAtMs) {
    void maybeStartHrdBreak(manualBreakRequested ? 'manual' : 'scheduled');
    return getState();
  }

  if (dispatchNextPendingSpillAib()) {
    return getState();
  }

  if (dispatchNextPendingBouquet()) {
    return getState();
  }

  void maybeStartNextTurn();
  return getState();
}

export function handleIncomingLikes(
  deltaLikes: number,
  origin: EventOrigin = 'live'
): ServerGameState {
  const safeDelta = Math.max(0, Math.floor(Number(deltaLikes) || 0));
  if (safeDelta <= 0) {
    return getState();
  }

  state.likeProgress += safeDelta;

  if (state.likeProgress >= state.likeTarget) {
    // Maksimal 1 event chaos yang mengantre dalam satu waktu agar tidak spam beruntun saat like meledak
    if (state.pendingChaosEvent === null && !isChaosActive) {
      const overflow = state.likeProgress - state.likeTarget;
      state.likeProgress = Math.min(overflow, state.likeTarget - 1);
      const chosen = pickAntiRepeatChaosEvent();
      queueOrStartChaosEvent(chosen, origin === 'simulator' ? 'manual' : 'like_target');
      return getState();
    }
    state.likeProgress = Math.min(state.likeProgress, state.likeTarget - 1);
  }

  if (origin === 'simulator') {
    appendLog(
      'control',
      `❤️ +${safeDelta} Like diterima -> Progress ${state.likeProgress} / ${state.likeTarget}.`
    );
    emitState();
  } else {
    scheduleThrottledEngagementSync();
  }

  return getState();
}

export function handleSetLikeTarget(rawTarget: number): ServerGameState {
  const numeric = Math.round(Number(rawTarget));
  if (!Number.isFinite(numeric)) {
    return getState();
  }
  const clamped = Math.max(MIN_LIKE_TARGET, Math.min(MAX_LIKE_TARGET, numeric));
  state.likeTarget = clamped;

  appendLog('control', `🎯 Target Gacha Chaos diubah ke ${clamped} Like.`);

  if (state.likeProgress >= state.likeTarget) {
    if (state.pendingChaosEvent === null && !isChaosActive) {
      const overflow = state.likeProgress - state.likeTarget;
      state.likeProgress = Math.min(overflow, state.likeTarget - 1);
      const chosen = pickAntiRepeatChaosEvent();
      queueOrStartChaosEvent(chosen, 'like_target');
      return getState();
    }
    state.likeProgress = Math.min(state.likeProgress, state.likeTarget - 1);
  }

  emitState();
  return getState();
}

export function handleTriggerChaos(chaosType: ChaosEventType): ServerGameState {
  if (!CHAOS_EVENT_OPTIONS.includes(chaosType)) {
    return getState();
  }
  lastChaosEventType = chaosType;
  queueOrStartChaosEvent(chaosType, 'manual');
  return getState();
}

function recordFollowerInMemory(userKey: string): void {
  if (followerUsersSet.has(userKey)) {
    followerUsersSet.delete(userKey);
  }
  followerUsersSet.add(userKey);
  while (followerUsersSet.size > MAX_FOLLOWER_SET_SIZE) {
    const oldest = followerUsersSet.values().next().value;
    if (oldest === undefined) break;
    followerUsersSet.delete(oldest);
  }
  state.followerCount = followerUsersSet.size;
}

function pruneFollowNotifyDedupMap(nowMs: number): void {
  if (recentFollowNotifiedAt.size < 256) return;
  for (const [key, ts] of recentFollowNotifiedAt.entries()) {
    if (nowMs - ts >= FOLLOW_NOTIFY_COOLDOWN_MS) {
      recentFollowNotifiedAt.delete(key);
    }
  }
}

export function handleIncomingFollow(
  payload: SimFollowPayload,
  origin: EventOrigin = 'live'
): ServerGameState {
  const now = Date.now();
  const rawUsername = (payload?.username ?? '').trim();
  const username = sanitizeUsername(
    rawUsername || `anak_scbd_${Math.floor(100 + Math.random() * 900)}`
  );
  const userKey = username.toLowerCase();
  const incomingAvatar = payload?.profilePictureUrl ?? payload?.avatarUrl;

  if (isProfaneOrUnsafe(rawUsername || username, '')) {
    return getState();
  }

  if (sanitizeAvatarUrl(incomingAvatar)) {
    userAvatars.set(userKey, sanitizeAvatarUrl(incomingAvatar)!);
  }

  // Simpan username follower ke Set memori server (batas aman 2.000 entri)
  recordFollowerInMemory(userKey);

  // Jika user ini sudah punya komentar reguler menunggu di antrean, langsung upgrade badge & prioritasnya
  let upgradedExistingQueue = false;
  for (const item of state.queue) {
    if (item.username.toLowerCase() === userKey && !item.isFollower) {
      item.isFollower = true;
      if (item.source === 'comment' && item.priority < FOLLOWER_COMMENT_PRIORITY) {
        item.priority = FOLLOWER_COMMENT_PRIORITY;
        upgradedExistingQueue = true;
      }
    }
  }
  if (upgradedExistingQueue) {
    sortQueueInPlace();
    pumpApplicantPrefetch();
  }
  if (
    state.currentApplicant &&
    state.currentApplicant.username.toLowerCase() === userKey
  ) {
    state.currentApplicant.isFollower = true;
  }
  if (state.activeTurn && state.activeTurn.username.toLowerCase() === userKey) {
    state.activeTurn = { ...state.activeTurn, isFollower: true };
  }

  // Deduplikasi 5 menit agar 1 user yang spam follow/unfollow tidak memicu notifikasi Lanyard/3D berulang
  pruneFollowNotifyDedupMap(now);
  const lastNotifiedAt = recentFollowNotifiedAt.get(userKey) ?? 0;
  if (lastNotifiedAt > 0 && now - lastNotifiedAt < FOLLOW_NOTIFY_COOLDOWN_MS) {
    if (origin === 'simulator') {
      appendLog(
        'control',
        `🪪 @${username} sudah tercatat sebagai Follower aktif (cooldown anti-spam 5 menit).`
      );
      emitState();
    } else if (upgradedExistingQueue) {
      scheduleThrottledEngagementSync();
    }
    return getState();
  }
  recentFollowNotifiedAt.set(userKey, now);

  const id = randomUUID();
  const gender = resolveApplicantGender(username);
  const appearanceSeed = createAppearanceSeed(id);
  const shirtColor = pickShirtColor(appearanceSeed);
  const profilePictureUrl = resolveUserProfilePicture(
    username,
    shirtColor,
    incomingAvatar
  );

  const followerSlot: FollowerNpcSlot = {
    id,
    username,
    shirtColor,
    gender,
    appearanceSeed,
    profilePictureUrl,
    followedAt: now,
  };

  // Maksimal 6 karakter Follower 3D aktif bersamaan (recycle FIFO jika ada follower ke-7 dst)
  const withoutSameUser = state.followerNpcs.filter(
    (npc) => npc.username.toLowerCase() !== userKey
  );
  withoutSameUser.push(followerSlot);
  while (withoutSameUser.length > MAX_FOLLOWER_3D_SLOTS) {
    withoutSameUser.shift();
  }
  state.followerNpcs = withoutSameUser;

  callbacks?.emitFollowNew({
    id,
    username,
    shirtColor,
    gender,
    appearanceSeed,
    profilePictureUrl,
    timestamp: now,
  });

  if (origin === 'simulator') {
    appendLog(
      'control',
      `🪪 FOLLOWER BARU: @${username} resmi jadi Anak Baru SCBD (Lanyard + Roaming 3D aktif)!`
    );
    emitState();
  } else {
    scheduleThrottledEngagementSync();
  }

  return getState();
}

function clearBreakSafetyTimer(): void {
  if (breakSafetyTimer) {
    clearTimeout(breakSafetyTimer);
    breakSafetyTimer = null;
  }
}

async function maybeStartHrdBreak(
  triggerSource: 'scheduled' | 'manual'
): Promise<void> {
  if (
    isProcessingTurn ||
    isHrdBreakActive ||
    isChaosActive ||
    activeTurnToken !== null ||
    activeBreakToken !== null ||
    activeChaosToken !== null ||
    state.pendingChaosEvent !== null ||
    connectedClientAudioMap.size === 0
  ) {
    return;
  }

  manualBreakRequested = false;
  const breakId = randomUUID();
  isHrdBreakActive = true;
  activeBreakToken = breakId;

  const departText = pickRandomBreakDepartLine();
  const returnText = pickRandomBreakReturnLine();

  state.hrdBreak = {
    breakId,
    active: true,
    chillSeconds: HRD_BREAK_CHILL_SECONDS,
    vipShortened: false,
    startedAt: Date.now(),
  };

  appendLog(
    triggerSource === 'manual' ? 'control' : 'system',
    `☕ Bu HRD pamit istirahat ke Pantry & Balkon SCBD (${HRD_BREAK_CHILL_SECONDS}s)...`
  );
  emitState();

  // Break selesai -> HRD kembali duduk -> hype ringan (bukan angry). Depart aman netral.
  const [departAudioBase64, returnAudioBase64] = await Promise.all([
    synthesizeEdgeTtsBase64(departText, 'HRD', { seed: `${breakId}-dep`, mood: 'neutral' }),
    synthesizeEdgeTtsBase64(returnText, 'HRD', { seed: `${breakId}-ret`, mood: 'hype' }),
  ]);

  // Jika dibatalkan oleh Emergency Skip / Clear Queue / disconnect saat menunggu sintesis TTS
  if (!isHrdBreakActive || activeBreakToken !== breakId) {
    return;
  }

  clearBreakSafetyTimer();
  breakSafetyTimer = setTimeout(() => {
    if (isHrdBreakActive && activeBreakToken === breakId) {
      appendLog(
        'system',
        'Failsafe timeout (60s) istirahat HRD tercapai -> lanjutkan antrean pelamar.'
      );
      handleHrdBreakFinished(breakId);
    }
  }, HRD_BREAK_SAFETY_TIMEOUT_MS);

  callbacks?.emitHrdBreakStart({
    breakId,
    chillSeconds: HRD_BREAK_CHILL_SECONDS,
    departText,
    departAudioBase64,
    returnText,
    returnAudioBase64,
  });

  // Prefetch top-3 antrean selagi HRD rehat agar begitu duduk langsung siap
  pumpApplicantPrefetch();
}

export function handleTriggerHrdBreak(): ServerGameState {
  if (isHrdBreakActive || activeBreakToken !== null) {
    appendLog('control', '☕ Bu HRD sudah sedang berada dalam mode istirahat.');
    emitState();
    return getState();
  }

  manualBreakRequested = true;
  if (
    isProcessingTurn ||
    activeTurnToken !== null ||
    isChaosActive ||
    activeChaosToken !== null
  ) {
    const activeUser =
      state.activeTurn?.username ??
      state.currentApplicant?.username ??
      (isChaosActive ? 'Gacha Chaos' : 'pelamar');
    appendLog(
      'control',
      `☕ Istirahat HRD dijadwalkan tepat setelah giliran ${activeUser.startsWith('Gacha') ? activeUser : `@${activeUser}`} selesai.`
    );
    emitState();
    return getState();
  }

  void maybeStartHrdBreak('manual');
  return getState();
}

export function handleHrdBreakFinished(breakId: string): ServerGameState {
  if (!isHrdBreakActive || !activeBreakToken || activeBreakToken !== breakId) {
    return getState();
  }

  clearBreakSafetyTimer();
  isHrdBreakActive = false;
  activeBreakToken = null;
  manualBreakRequested = false;
  state.hrdBreak = null;
  nextScheduledBreakAtMs = Date.now() + HRD_BREAK_INTERVAL_MS;

  appendLog('system', '⚡ Bu HRD selesai rehat & kembali duduk siap me-roasting antrean!');
  emitState();

  if (state.pendingChaosEvent) {
    startChaosEvent(state.pendingChaosEvent);
    return getState();
  }

  if (dispatchNextPendingSpillAib()) {
    return getState();
  }

  if (dispatchNextPendingBouquet()) {
    return getState();
  }

  void maybeStartNextTurn();
  return getState();
}

function finalizeTurnAndAdvance(turnId: string): void {
  if (!isProcessingTurn || !activeTurnToken || activeTurnToken !== turnId) {
    return;
  }
  if (buffReservedByTurnId === turnId) {
    buffReservedByTurnId = null;
    state.kindHrdBuffRemaining = Math.max(0, state.kindHrdBuffRemaining - 1);
  }
  clearActiveTurnTimers();
  currentTurn = null;
  activeTurnToken = null;
  isProcessingTurn = false;
  state.activeTurn = null;
  state.currentApplicant = null;
  state.lastFxEvent = null;
  emitState();

  // Pastikan dapur prefetch tetap terisi setiap kali satu pelamar selesai diproses
  pumpApplicantPrefetch();

  // Eksekusi Gacha Chaos 1000 Like tepat setelah turn:completed diterima & sebelum pelamar berikutnya masuk!
  if (state.pendingChaosEvent) {
    startChaosEvent(state.pendingChaosEvent);
    return;
  }

  // Jadwal istirahat HANYA dipicu tepat setelah ACK turn:completed diterima (tidak pernah memotong giliran)
  if (manualBreakRequested || Date.now() >= nextScheduledBreakAtMs) {
    void maybeStartHrdBreak(manualBreakRequested ? 'manual' : 'scheduled');
    return;
  }

  if (dispatchNextPendingSpillAib()) {
    return;
  }

  if (dispatchNextPendingBouquet()) {
    return;
  }

  void maybeStartNextTurn();
}

async function maybeStartNextTurn(): Promise<void> {
  if (
    isStageBusy() ||
    state.pendingChaosEvent !== null ||
    state.pendingSpillAibs.length > 0 ||
    bouquetQueue.length > 0 ||
    state.queue.length === 0 ||
    connectedClientAudioMap.size === 0
  ) {
    return;
  }

  const nextItem = state.queue.shift();
  if (!nextItem) {
    return;
  }

  const turnId = randomUUID();
  isProcessingTurn = true;
  activeTurnToken = turnId;

  const isChaosGift =
    nextItem.giftAction === 'SPILL_AIB' || nextItem.giftAction === 'PHK_MASSAL';
  const useKindBuff =
    state.kindHrdBuffRemaining > 0 &&
    buffReservedByTurnId === null &&
    willApplicantEnterAiEvaluation(nextItem);
  if (useKindBuff) {
    buffReservedByTurnId = turnId;
  }

  const expectedCacheKey = buildPrefetchKey(nextItem, useKindBuff);
  const itemPrefetchStatus = nextItem.prefetchStatus ?? 'idle';
  const hasMatchingCacheKey = nextItem.prefetchCacheKey === expectedCacheKey;
  const readyDecision =
    itemPrefetchStatus === 'ready' &&
    hasMatchingCacheKey &&
    nextItem.prefetchedDecision
      ? nextItem.prefetchedDecision
      : null;
  const readyAudio =
    readyDecision && nextItem.prefetchedAudio ? nextItem.prefetchedAudio : null;
  const inFlightPromise =
    itemPrefetchStatus === 'pending' &&
    hasMatchingCacheKey &&
    nextItem.prefetchPromise
      ? nextItem.prefetchPromise
      : null;

  // Segera bersihkan seluruh referensi buffer/promise dari objek pelamar yang sudah naik panggung
  // agar memori langsung bebas (anti memory-leak) dan aman bila di-unshift ulang saat browser F5.
  clearApplicantPrefetchData(nextItem);

  // Karena 1 item baru saja bergeser keluar dari state.queue, segera dorong worker
  // untuk mengisi slot top-3 antrean berikutnya di belakang layar!
  const needsFreshStagePrep = !readyDecision && !inFlightPromise;
  if (needsFreshStagePrep) {
    activeStageLlmPrepCount += 1;
  }
  pumpApplicantPrefetch();

  // Jangan munculkan pelamar di kursi selama masih PREPARING (menunggu LLM/TTS)
  // agar WALKING_IN selalu berjalan mulus dan terkunci 100% berurutan saat turn:play dikirim.
  state.currentApplicant = null;

  let bundle: PrefetchedTurnBundle;

  try {
    if (readyDecision) {
      // KONSUMSI INSTAN (0ms DELAY): Hasil LLM + Audio Edge-TTS sudah matang dari background worker!
      bundle = {
        cacheKey: expectedCacheKey,
        decision: readyDecision,
        audio: readyAudio ?? {
          applicantAudioBase64: null,
          hrdAudioBase64: null,
        },
      };
    } else {
      // Status masih 'pending' atau 'idle'/'failed' -> tampilkan fase PREPARING singkat di panel
      state.activeTurn = {
        turnId,
        phase: 'PREPARING',
        username: nextItem.username,
        shirtColor: nextItem.shirtColor,
        gender: nextItem.gender,
        appearanceSeed: nextItem.appearanceSeed,
        profilePictureUrl: nextItem.profilePictureUrl,
        isRoseSkip: nextItem.isRoseSkip,
        isFollower: nextItem.isFollower,
        hasKindHrdBuff: useKindBuff,
        applicantText: nextItem.comment,
        hrdText: 'HRD sedang membaca CV...',
        jobTitle: 'Menilai Kandidat...',
        giftAction: nextItem.giftAction,
      };
      emitState();

      if (inFlightPromise) {
        // Status 'pending': tunggu prefetchPromise yang sedang jalan (TANPA request duplikat!)
        try {
          bundle = await inFlightPromise;
        } catch {
          bundle = await prepareTurnDataForApplicant(
            nextItem,
            state.hrdPatience,
            useKindBuff
          ).catch(() =>
            buildEmergencyGalakFallbackBundle(
              nextItem,
              expectedCacheKey,
              useKindBuff
            )
          );
        }
      } else {
        // Status 'idle' / 'failed': jalankan pemanggilan normal dengan jaminan fallback galak aman
        bundle = await prepareTurnDataForApplicant(
          nextItem,
          state.hrdPatience,
          useKindBuff
        ).catch(() =>
          buildEmergencyGalakFallbackBundle(
            nextItem,
            expectedCacheKey,
            useKindBuff
          )
        );
      }
    }
  } finally {
    if (needsFreshStagePrep) {
      activeStageLlmPrepCount = Math.max(0, activeStageLlmPrepCount - 1);
      pumpApplicantPrefetch();
    }
  }

  // Jika turn di-skip / di-clear / semua tab tertutup saat menunggu persiapan, batalkan dengan bersih
  if (!isProcessingTurn || activeTurnToken !== turnId) {
    return;
  }

  const { decision, audio } = bundle;

  if (decision.bypassLogMessage) {
    appendLog('system', decision.bypassLogMessage);
  }

  const turnCtx: InternalTurnContext = {
    turnId,
    item: nextItem,
    outcome: decision.outcome,
    jobTitle: decision.jobTitle,
    hrdReply: decision.hrdReply,
    patienceDelta: decision.patienceDelta,
    aiSource: decision.aiSource,
    usedKindHrdBuff: useKindBuff,
    outcomeCommitted: false,
    safetyTimer: null,
  };

  // Failsafe panjang 60 detik HANYA jika tab browser crash/freeze sebelum sempat mengirim turn:completed
  turnCtx.safetyTimer = setTimeout(() => {
    if (!isProcessingTurn || activeTurnToken !== turnId) {
      return;
    }
    if (!turnCtx.outcomeCommitted) {
      applyTurnOutcomeState(turnCtx);
    }
    appendLog(
      'system',
      `Failsafe timeout (60s) tercapai untuk @${nextItem.username} -> lanjut antrean berikutnya.`
    );
    finalizeTurnAndAdvance(turnId);
  }, TURN_FAILSAFE_TIMEOUT_MS);

  const stageApplicant = isChaosGift
    ? null
    : sanitizeApplicantForBroadcast(nextItem);
  currentTurn = turnCtx;
  state.currentApplicant = stageApplicant;
  state.activeTurn = {
    turnId,
    phase: 'SPEAKING',
    username: nextItem.username,
    shirtColor: nextItem.shirtColor,
    gender: nextItem.gender,
    appearanceSeed: nextItem.appearanceSeed,
    profilePictureUrl: nextItem.profilePictureUrl,
    isRoseSkip: nextItem.isRoseSkip,
    isFollower: nextItem.isFollower,
    hasKindHrdBuff: useKindBuff,
    applicantText: decision.applicantSpokenText,
    hrdText: decision.hrdReply,
    jobTitle: decision.jobTitle,
    outcome: decision.outcome,
    aiSource: decision.aiSource,
    giftAction: nextItem.giftAction,
  };

  emitState();

  callbacks?.emitTurnPlay({
    turnId,
    applicant: stageApplicant,
    username: nextItem.username,
    shirtColor: nextItem.shirtColor,
    gender: nextItem.gender,
    appearanceSeed: nextItem.appearanceSeed,
    profilePictureUrl: nextItem.profilePictureUrl,
    isRoseSkip: nextItem.isRoseSkip,
    isFollower: nextItem.isFollower,
    hasKindHrdBuff: useKindBuff,
    applicantText: decision.applicantSpokenText,
    applicantAudioBase64: audio.applicantAudioBase64,
    hrdText: decision.hrdReply,
    hrdAudioBase64: audio.hrdAudioBase64,
    outcome: decision.outcome,
    jobTitle: decision.jobTitle,
    aiSource: decision.aiSource,
  });

  // Pastikan background worker terus memasak top-3 antrean berikutnya selagi panggung berjalan!
  pumpApplicantPrefetch();
}

export function handleTurnTriggerOutcome(turnId: string): ServerGameState {
  if (
    isProcessingTurn &&
    currentTurn &&
    currentTurn.turnId === turnId &&
    !currentTurn.outcomeCommitted
  ) {
    // Jangan pasang timer pendek yang memotong animasi client!
    // Server tetap terkunci menunggu sinyal ACK `turn:completed` dari client (dijaga failsafe 60s).
    applyTurnOutcomeState(currentTurn);
  }
  return getState();
}

export function handleTurnFinished(turnId: string): ServerGameState {
  if (isProcessingTurn && currentTurn && currentTurn.turnId === turnId) {
    if (!currentTurn.outcomeCommitted) {
      applyTurnOutcomeState(currentTurn);
    }
    finalizeTurnAndAdvance(turnId);
  }
  return getState();
}

/**
 * Bersihkan komentar reguler gratis (non-gift, non-VIP Mawar) yang sudah mengantre > 60 detik
 * ketika antrean reguler penuh (>= 15 item).
 */
function evictStaleRegularQueueItems(nowMs: number): number {
  let evicted = 0;
  state.queue = state.queue.filter((item) => {
    const isFreeRegular = item.source === 'comment' && !item.isRoseSkip;
    if (isFreeRegular && nowMs - item.joinedAt > REGULAR_QUEUE_STALE_MS) {
      clearApplicantPrefetchData(item);
      evicted += 1;
      return false;
    }
    return true;
  });
  return evicted;
}

export function handleSimComment(
  payload: SimCommentPayload,
  _origin: EventOrigin = 'simulator'
): ServerGameState {
  const now = Date.now();
  const rawUsername = (payload?.username ?? '').trim();
  const rawComment = (payload?.comment ?? '').trim();
  const username = sanitizeUsername(rawUsername);
  const userKey = username.toLowerCase();
  const incomingAvatar = payload?.profilePictureUrl ?? payload?.avatarUrl;

  if (sanitizeAvatarUrl(incomingAvatar)) {
    userAvatars.set(userKey, sanitizeAvatarUrl(incomingAvatar)!);
  }

  if (!rawComment) {
    return getState();
  }

  // 1. Pre-Filter Anti-Ban (Kata Kasar / SARA / Pelecehan / Judol) -> Silent Drop!
  if (isProfaneOrUnsafe(rawUsername || username, rawComment)) {
    return getState();
  }

  // 2. Spam & Duplicate Auto-Skip (karakter berulang > 5x, tanpa huruf/emoji spam, duplikat 30 detik)
  const spamCheck = checkSpamOrDuplicateComment(rawComment, now);
  if (spamCheck.isSpam) {
    state.skippedSpamCount += 1;
    scheduleThrottledSpamStatSync();
    return getState();
  }

  // 3. User Cooldown (12s) & Maksimal 1 Komentar Aktif per Username di Antrean
  const hasActiveQueuedComment = state.queue.some(
    (item) =>
      item.username.toLowerCase() === userKey && item.source === 'comment'
  );
  const lastAcceptedAt = lastAcceptedCommentAtByUser.get(userKey) ?? 0;
  const isOnUserCooldown =
    lastAcceptedAt > 0 && now - lastAcceptedAt < USER_COMMENT_COOLDOWN_MS;

  if (hasActiveQueuedComment || isOnUserCooldown) {
    state.skippedSpamCount += 1;
    scheduleThrottledSpamStatSync();
    return getState();
  }

  // 4. Queue Overflow Auto-Skip (Maksimal 15 komentar reguler gratis; skip yang > 60s atau skip baru)
  let regularCount = state.queue.filter(
    (item) => item.source === 'comment' && !item.isRoseSkip
  ).length;

  if (regularCount >= MAX_REGULAR_COMMENT_QUEUE) {
    const evictedStale = evictStaleRegularQueueItems(now);
    if (evictedStale > 0) {
      state.skippedSpamCount += evictedStale;
      regularCount = state.queue.filter(
        (item) => item.source === 'comment' && !item.isRoseSkip
      ).length;
    }

    if (regularCount >= MAX_REGULAR_COMMENT_QUEUE) {
      state.skippedSpamCount += 1;
      scheduleThrottledSpamStatSync();
      return getState();
    }
  }

  // Komentar lolos seluruh filter -> catat dedup 30s & cooldown 12s user
  const cleanNaturalComment = spamCheck.cleanedComment.slice(0, 180);
  recordAcceptedCommentForDedup(cleanNaturalComment, now);
  lastAcceptedCommentAtByUser.set(userKey, now);

  const id = randomUUID();
  const gender = resolveApplicantGender(username, cleanNaturalComment);
  const appearanceSeed = createAppearanceSeed(id);
  const shirtColor = pickShirtColor(appearanceSeed);
  const profilePictureUrl = resolveUserProfilePicture(
    username,
    shirtColor,
    incomingAvatar
  );

  const isFollower = followerUsersSet.has(userKey);
  const applicant: ApplicantItem = {
    id,
    username,
    comment: cleanNaturalComment,
    shirtColor,
    gender,
    appearanceSeed,
    profilePictureUrl,
    isFollower,
    source: 'comment',
    priority: isFollower ? FOLLOWER_COMMENT_PRIORITY : 0,
    joinedAt: now,
    prefetchStatus: 'idle',
  };

  insertSortedByPriority(applicant);
  const rank = state.queue.findIndex((q) => q.id === applicant.id) + 1;
  appendLog(
    'comment',
    `@${username}${isFollower ? ' ⭐' : ''} masuk antrean (#${rank}): "${applicant.comment}"`
  );
  emitState();

  void maybeStartNextTurn();
  pumpApplicantPrefetch();
  return getState();
}

export async function handleSimGift(
  payload: SimGiftPayload,
  origin: EventOrigin = 'simulator'
): Promise<ServerGameState> {
  const now = Date.now();
  const rawUsername = (payload?.username ?? '').trim();
  const username = sanitizeUsername(rawUsername);
  const userKey = username.toLowerCase();
  const customComment = (payload?.comment ?? '').trim();
  const incomingAvatar = payload?.profilePictureUrl ?? payload?.avatarUrl;

  if (sanitizeAvatarUrl(incomingAvatar)) {
    userAvatars.set(userKey, sanitizeAvatarUrl(incomingAvatar)!);
  }

  // Pre-Filter Anti-Ban pada username & komentar gift -> Silent Drop jika mengandung SARA/kasar
  if (isProfaneOrUnsafe(rawUsername || username, customComment)) {
    return getState();
  }

  // Semua gift (baik dari Live maupun Simulator) melewati mapper exact-name + coin fallback
  const { rule, resolvedCoins } = resolveGiftAction({
    giftName: payload?.giftName,
    coins: payload?.coins,
  });

  // Anti-spam cooldown 6 detik khusus SPILL_AIB (gift "TikTok" 1 koin)
  if (rule.action === 'SPILL_AIB') {
    const elapsedMs = now - lastSpillAibAcceptedAtMs;
    if (lastSpillAibAcceptedAtMs > 0 && elapsedMs < SPILL_AIB_COOLDOWN_MS) {
      const remainSec = ((SPILL_AIB_COOLDOWN_MS - elapsedMs) / 1000).toFixed(1);
      console.info(
        `[GIFT-COOLDOWN] SPILL_AIB dari @${username} diabaikan (${remainSec}s tersisa).`
      );
      if (origin === 'simulator') {
        appendLog(
          'control',
          `COOLDOWN 6s: Spill Aib dari @${username} ditahan (${remainSec}s tersisa).`
        );
        emitState();
      }
      return getState();
    }
    lastSpillAibAcceptedAtMs = now;
  }

  // Anti-spam cooldown khusus BOUQUET_SALTING (gift "Buket")
  if (rule.action === 'BOUQUET_SALTING') {
    const elapsedMs = now - lastBouquetSaltingAcceptedAtMs;
    if (lastBouquetSaltingAcceptedAtMs > 0 && elapsedMs < BOUQUET_SALTING_COOLDOWN_MS) {
      const remainSec = ((BOUQUET_SALTING_COOLDOWN_MS - elapsedMs) / 1000).toFixed(1);
      console.info(
        `[GIFT-COOLDOWN] BOUQUET_SALTING dari @${username} diabaikan (${remainSec}s tersisa).`
      );
      if (origin === 'simulator') {
        appendLog(
          'control',
          `COOLDOWN 8s: Buket dari @${username} ditahan (${remainSec}s tersisa).`
        );
        emitState();
      }
      return getState();
    }
    lastBouquetSaltingAcceptedAtMs = now;
  }

  const nextTotal = (gifterTotals.get(userKey) ?? 0) + resolvedCoins;
  gifterTotals.set(userKey, nextTotal);

  // ========================================================================
  // GIFT MAWAR (Rose / Mawar) = SKIP ANTREAN (VIP Fast-Track, Priority 250)
  // ========================================================================
  if (rule.action === 'MAWAR') {
    const existingIdx = state.queue.findIndex(
      (q) => q.username.toLowerCase() === userKey && q.priority < rule.priority
    );

    if (existingIdx !== -1) {
      // KASUS 1: Pengirim Mawar SUDAH punya komentar di antrean -> angkat ke posisi terdepan!
      const promoted = state.queue[existingIdx];
      promoted.priority = rule.priority; // 250
      promoted.isRoseSkip = true;
      if (followerUsersSet.has(userKey)) {
        promoted.isFollower = true;
      }
      promoted.giftId = 'rose';
      promoted.giftAction = 'MAWAR';
      promoted.giftLabel = 'VIP MAWAR';
      promoted.coins = (promoted.coins ?? 0) + resolvedCoins;
      if (sanitizeAvatarUrl(incomingAvatar)) {
        promoted.profilePictureUrl = sanitizeAvatarUrl(incomingAvatar);
      }

      // Invalidate cache prefetch lama karena status & prioritas naik jadi VIP MAWAR
      invalidateApplicantPrefetch(promoted);

      sortQueueInPlace();
      const rank = state.queue.findIndex((q) => q.id === promoted.id) + 1;
      appendLog(
        'gift',
        `VIP MAWAR: Komentar @${username} langsung naik ke antrean #${rank} (Skip Antrean)!`
      );
      emitState();

      void maybeStartNextTurn();
      pumpApplicantPrefetch();
      return getState();
    }

    // KASUS 2: Pengirim Mawar BELUM ada di antrean -> buat item baru VIP MAWAR di posisi terdepan reguler
    const id = randomUUID();
    const gender = resolveApplicantGender(username, customComment);
    const appearanceSeed = createAppearanceSeed(id);
    const shirtColor = pickShirtColor(appearanceSeed);
    const profilePictureUrl = resolveUserProfilePicture(
      username,
      shirtColor,
      incomingAvatar
    );

    const vipApplicant: ApplicantItem = {
      id,
      username,
      comment: customComment
        ? customComment.slice(0, 180)
        : defaultGiftComment('MAWAR'),
      shirtColor,
      gender,
      appearanceSeed,
      profilePictureUrl,
      isRoseSkip: true,
      isFollower: followerUsersSet.has(userKey),
      source: 'gift',
      giftId: 'rose',
      giftAction: 'MAWAR',
      giftLabel: 'VIP MAWAR',
      coins: resolvedCoins,
      priority: rule.priority, // 250
      joinedAt: now,
      prefetchStatus: 'idle',
    };

    insertSortedByPriority(vipApplicant);
    const rank = state.queue.findIndex((q) => q.id === vipApplicant.id) + 1;
    appendLog(
      'gift',
      `VIP MAWAR: @${username} masuk jalur cepat Skip Antrean di posisi #${rank}!`
    );
    emitState();

    void maybeStartNextTurn();
    pumpApplicantPrefetch();
    return getState();
  }

  // ========================================================================
  // GIFT SPILL_AIB (TikTok / Tes Spill Aib) -> ANTREAN FIFO + ACK ARSITEKTUR
  // Jika panggung sibuk: masukkan ke pendingSpillAibs tanpa memicu FX banner.
  // Jika panggung kosong: jalankan spill_aib penuh & kunci sampai ACK.
  // ========================================================================
  if (rule.action === 'SPILL_AIB') {
    return enqueueSpillAibGift(username, customComment, incomingAvatar);
  }

  // ========================================================================
  // GIFT BOUQUET_SALTING (Buket / Bouquet) -> QUEUE + ACK ARSITEKTUR (mirror SPILL_AIB)
  // Overlay visual non-blocking: kemunculan bouquet di atas HRD dengan salting shy,
  // TTS jawaban, dan sequencer client-side (3D choreografi + ACK bouquet:completed).
  // ========================================================================
  if (rule.action === 'BOUQUET_SALTING') {
    return await enqueueBouquetGift(username, origin);
  }

  // Gift lainnya (ORDAL, PHK_MASSAL, KOPI, REGULER, atau SPILL_AIB saat panggung idle)
  const id = randomUUID();
  const gender = resolveApplicantGender(username, customComment);
  const appearanceSeed = createAppearanceSeed(id);
  const shirtColor = pickShirtColor(appearanceSeed);
  const profilePictureUrl = resolveUserProfilePicture(
    username,
    shirtColor,
    incomingAvatar
  );

  const applicant: ApplicantItem = {
    id,
    username,
    comment: customComment
      ? customComment.slice(0, 180)
      : defaultGiftComment(rule.action),
    shirtColor,
    gender,
    appearanceSeed,
    profilePictureUrl,
    isFollower: followerUsersSet.has(userKey),
    source: 'gift',
    giftAction: rule.action,
    giftLabel: rule.label,
    coins: resolvedCoins,
    priority: rule.priority,
    joinedAt: now,
    prefetchStatus: 'idle',
  };

  insertSortedByPriority(applicant);
  const rank = state.queue.findIndex((q) => q.id === applicant.id) + 1;
  appendLog(
    'gift',
    `@${username} kirim ${rule.label} (Prioritas ${rule.priority}) -> posisi antrean #${rank}!`
  );

  // VIP Interrupt: Jika saat HRD sedang rehat masuk gift Sultan (PHK_MASSAL / ORDAL),
  // persingkat HANYA sisa waktu nongkrong di balkon menjadi maks 2 detik agar HRD segera balik!
  if (
    isHrdBreakActive &&
    activeBreakToken !== null &&
    state.hrdBreak?.active &&
    (rule.action === 'PHK_MASSAL' || rule.action === 'ORDAL')
  ) {
    state.hrdBreak = {
      ...state.hrdBreak,
      vipShortened: true,
      vipTriggeredBy: username,
    };
    appendLog(
      'gift',
      `🚨 VIP INTERRUPT! @${username} kirim ${rule.label} — Bu HRD dipanggil balik dari balkon!`
    );
    callbacks?.emitHrdBreakShorten({
      breakId: activeBreakToken,
      remainingSeconds: HRD_BREAK_VIP_SHORTEN_SECONDS,
      triggeredBy: username,
      giftAction: rule.action,
    });
  }

  emitState();

  void maybeStartNextTurn();
  pumpApplicantPrefetch();
  return getState();
}

// ========================================================================
// SPILL_AIB QUEUE + LOCK + ACK ARCHITECTURE
// ========================================================================
interface InternalSpillContext {
  spillId: string;
  senderUsername: string;
  victimUsername: string;
  isKarmaSelfEject: boolean;
  aibHeadline: string;
  victimActor: EjectedActorSnapshot;
  pickedCubicleIndex: number | null;
  ejectCommitted: boolean;
}

let currentSpillContext: InternalSpillContext | null = null;

function clearSpillSafetyTimer(): void {
  if (spillSafetyTimer) {
    clearTimeout(spillSafetyTimer);
    spillSafetyTimer = null;
  }
}

function syncSpillQueueMeta(): void {
  state.spillQueued = state.pendingSpillAibs.length > 0;
  state.pendingSpillCount = state.pendingSpillAibs.length;
  state.pendingSpillSender = state.pendingSpillAibs[0]?.senderUsername ?? null;
}

function enqueueSpillAibGift(
  senderUsername: string,
  customComment: string,
  incomingAvatar?: string
): ServerGameState {
  const now = Date.now();
  const id = randomUUID();
  const userKey = senderUsername.toLowerCase();
  const gender = resolveApplicantGender(senderUsername, customComment);
  const appearanceSeed = createAppearanceSeed(id);
  const shirtColor = pickShirtColor(appearanceSeed);
  const profilePictureUrl = resolveUserProfilePicture(
    senderUsername,
    shirtColor,
    incomingAvatar
  );

  const item: PendingSpillAibItem = {
    id,
    senderUsername,
    shirtColor,
    gender,
    appearanceSeed,
    profilePictureUrl,
    timestamp: now,
  };

  if (isStageBusy() || connectedClientAudioMap.size === 0) {
    state.pendingSpillAibs.push(item);
    syncSpillQueueMeta();
    appendLog(
      'gift',
      `SPILL AIB oleh @${senderUsername} masuk antrean FIFO (#${state.pendingSpillAibs.length}) menunggu panggung kosong.`
    );
    callbacks?.emitSpillQueued({
      id: item.id,
      senderUsername: item.senderUsername,
      timestamp: item.timestamp,
    });
    emitState();
    return getState();
  }

  void startSpillAib(item);
  return getState();
}

function dispatchNextPendingSpillAib(): boolean {
  if (
    isStageBusy() ||
    connectedClientAudioMap.size === 0 ||
    state.pendingSpillAibs.length === 0
  ) {
    return false;
  }

  const next = state.pendingSpillAibs.shift();
  if (!next) {
    return false;
  }
  syncSpillQueueMeta();
  void startSpillAib(next);
  return true;
}

async function startSpillAib(item: PendingSpillAibItem): Promise<void> {
  if (isStageBusy() || connectedClientAudioMap.size === 0) {
    state.pendingSpillAibs.unshift(item);
    syncSpillQueueMeta();
    emitState();
    return;
  }

  const spillId = item.id;
  isSpillAibActive = true;
  activeSpillToken = spillId;

  const now = Date.now();
  const settledOccupiedIndices = state.cubicleEmployees
    .map((slot, index) =>
      slot && now - slot.hiredAt >= WALK_TO_CUBICLE_BUFFER_MS ? index : -1
    )
    .filter((index) => index !== -1);
  const allOccupiedIndices = state.cubicleEmployees
    .map((slot, index) => (slot ? index : -1))
    .filter((index) => index !== -1);
  const candidateIndices =
    settledOccupiedIndices.length > 0
      ? settledOccupiedIndices
      : allOccupiedIndices;

  let isKarmaSelfEject = false;
  let pickedCubicleIndex: number | null = null;
  let victimUsername = item.senderUsername;
  let victimActor: EjectedActorSnapshot = {
    id: item.id,
    username: item.senderUsername,
    shirtColor: item.shirtColor,
    gender: item.gender,
    appearanceSeed: item.appearanceSeed,
    profilePictureUrl: item.profilePictureUrl,
    role: 'applicant',
  };

  if (candidateIndices.length > 0) {
    const pickedIdx =
      candidateIndices[Math.floor(Math.random() * candidateIndices.length)];
    const victim = state.cubicleEmployees[pickedIdx];
    if (victim) {
      pickedCubicleIndex = pickedIdx;
      victimUsername = victim.username;
      victimActor = {
        id: victim.id,
        username: victim.username,
        shirtColor: victim.shirtColor,
        gender: victim.gender,
        appearanceSeed: victim.appearanceSeed,
        profilePictureUrl: victim.profilePictureUrl,
        role: 'cubicle',
        slotIndex: pickedIdx,
      };
    } else {
      isKarmaSelfEject = true;
    }
  } else {
    isKarmaSelfEject = true;
  }

  const template = pickAntiRepeatSpillAibTemplate();
  const { displayText: hrdText, ttsText } = buildSpillAibIntercomNarration({
    isKarmaSelfEject,
    senderUsername: item.senderUsername,
    victimUsername,
    template,
  });
  const aibHeadline = template.headlineText;

  let hrdAudioBase64: string | null = null;
  try {
    hrdAudioBase64 = await synthesizeEdgeTtsBase64(ttsText, 'ANNOUNCER', {});
  } catch (err) {
    console.warn('[SPILL_AIB] Edge-TTS interkom gagal, lanjut tanpa audio:', err);
    hrdAudioBase64 = null;
  }

  // Pastikan tidak di-abort oleh Clear Queue / Disconnect saat sedang sintesis TTS
  if (!isSpillAibActive || activeSpillToken !== spillId) {
    return;
  }

  // Pastikan korban kubikel masih berada di kursinya setelah await TTS; jika kosong, fallback Karma Cepu
  if (!isKarmaSelfEject && pickedCubicleIndex !== null) {
    const latestSlot = state.cubicleEmployees[pickedCubicleIndex];
    if (!latestSlot || latestSlot.id !== victimActor.id) {
      pickedCubicleIndex = null;
      isKarmaSelfEject = true;
      victimUsername = item.senderUsername;
      victimActor = {
        id: item.id,
        username: item.senderUsername,
        shirtColor: item.shirtColor,
        gender: item.gender,
        appearanceSeed: item.appearanceSeed,
        profilePictureUrl: item.profilePictureUrl,
        role: 'applicant',
      };
    }
  }

  currentSpillContext = {
    spillId,
    senderUsername: item.senderUsername,
    victimUsername,
    isKarmaSelfEject,
    aibHeadline,
    victimActor,
    pickedCubicleIndex,
    ejectCommitted: false,
  };

  state.activeSpill = {
    spillId,
    senderUsername: item.senderUsername,
    victimUsername,
    isKarmaSelfEject,
    aibHeadline,
    hrdText,
    victimActor,
    startedAt: Date.now(),
  };

  emitState();
  callbacks?.emitSpillPlay({
    spillId,
    senderUsername: item.senderUsername,
    victimUsername,
    isKarmaSelfEject,
    aibHeadline,
    hrdText,
    hrdAudioBase64,
    victimActor,
  });

  // Dapur prefetch tetap memasak top-3 antrean pelamar selagi animasi Spill Aib berjalan di panggung
  pumpApplicantPrefetch();

  clearSpillSafetyTimer();
  spillSafetyTimer = setTimeout(() => {
    if (isSpillAibActive && activeSpillToken === spillId) {
      console.warn(
        `[SPILL_AIB] Safety timeout ${SPILL_AIB_SAFETY_TIMEOUT_MS}ms - forcing ACK & cleanup for ${spillId}`
      );
      handleSpillAibFinished(spillId);
    }
  }, SPILL_AIB_SAFETY_TIMEOUT_MS);
}

function commitSpillAibEject(ctx: InternalSpillContext): void {
  if (ctx.ejectCommitted) return;
  ctx.ejectCommitted = true;

  if (
    !ctx.isKarmaSelfEject &&
    ctx.pickedCubicleIndex !== null &&
    state.cubicleEmployees[ctx.pickedCubicleIndex]?.id === ctx.victimActor.id
  ) {
    state.cubicleEmployees[ctx.pickedCubicleIndex] = null;
  }

  state.hrdPatience = clampPatience(
    state.hrdPatience + GIFT_ACTION_CONFIG.SPILL_AIB.patienceDelta
  );
  if (state.hrdPatience <= 0) {
    state.hrdPatience = 0;
    schedulePatienceReset();
  }

  setFxEvent({
    type: 'spill_aib',
    triggeredBy: ctx.senderUsername,
    ejectedActors: [ctx.victimActor],
    isKarmaSelfEject: ctx.isKarmaSelfEject,
  });

  appendLog(
    'gift',
    ctx.isKarmaSelfEject
      ? `KARMA CEPU! @${ctx.senderUsername} spill aib pas kantor kosong — dirinya sendiri terpental!`
      : `SPILL AIB oleh @${ctx.senderUsername}! @${ctx.victimUsername} ketahuan: "${ctx.aibHeadline}"`
  );
}

export function handleSpillTriggerEject(spillId: string): ServerGameState {
  if (
    isSpillAibActive &&
    activeSpillToken === spillId &&
    currentSpillContext &&
    currentSpillContext.spillId === spillId &&
    !currentSpillContext.ejectCommitted
  ) {
    commitSpillAibEject(currentSpillContext);
    emitState();
  }
  return getState();
}

export function handleSpillAibFinished(spillId: string): ServerGameState {
  if (!isSpillAibActive || !activeSpillToken || activeSpillToken !== spillId) {
    return getState();
  }

  if (
    currentSpillContext &&
    currentSpillContext.spillId === spillId &&
    !currentSpillContext.ejectCommitted
  ) {
    commitSpillAibEject(currentSpillContext);
  }

  clearSpillSafetyTimer();
  currentSpillContext = null;
  isSpillAibActive = false;
  activeSpillToken = null;
  state.activeSpill = null;
  if (state.lastFxEvent?.type === 'spill_aib') {
    state.lastFxEvent = null;
  }
  syncSpillQueueMeta();
  emitState();

  if (state.pendingChaosEvent) {
    startChaosEvent(state.pendingChaosEvent);
    return getState();
  }

  if (manualBreakRequested || Date.now() >= nextScheduledBreakAtMs) {
    void maybeStartHrdBreak(manualBreakRequested ? 'manual' : 'scheduled');
    return getState();
  }

  if (dispatchNextPendingSpillAib()) {
    return getState();
  }

  if (dispatchNextPendingBouquet()) {
    return getState();
  }

  void maybeStartNextTurn();
  return getState();
}

// ========================================================================
// BOUQUET_SALTING QUEUE + ACK ARCHITECTURE (mirror SPILL_AIB)
// ========================================================================
const BOUQUET_SHY_TEXTS = [
  'Aduh {sender}, makasih banyak ya buket bunganya... aku jadi salting nih. Mulai sekarang kamu resmi jadi Komisaris Utama di kantor ini ya!',
  'Ya ampun {sender}, manis banget sih ngasih aku buket bunga... makasih banyak ya, kursi Komisaris Utama langsung aku kasih buat kamu!',
  'Ih {sender}, bunganya cantik banget sampai bikin pipiku merah... makasih banyak ya, selamat jadi Komisaris Utama baru kesayangan Bu HRD!',
  'Eh {sender}, aku gak nyangka dikasih buket semanis ini... makasih banyak ya, mulai detik ini kamu resmi jadi Komisaris Utama aku!',
  'Duh {sender}, lembut banget sih perhatiannya... makasih banyak ya buket bunganya, papan Komisaris Utama langsung aku ganti nama kamu!',
];

function pickRandomShyText(sender: string): string {
  const idx = Math.floor(Math.random() * BOUQUET_SHY_TEXTS.length);
  return BOUQUET_SHY_TEXTS[idx].replace('{sender}', sender);
}

function buildAnnouncementText(sender: string): string {
  return `Pengumuman! ${sender} baru saja mengirimkan buket ke Bu HRD!`;
}

async function synthesizeBouquetAnnouncement(text: string): Promise<string | null> {
  try {
    return await synthesizeEdgeTtsBase64(text, 'ANNOUNCER', {});
  } catch (e) {
    console.warn('[BOUQUET] Edge-TTS announcement gagal, fallback neutral:', e);
    try {
      return await synthesizeEdgeTtsBase64(text, 'ANNOUNCER', {});
    } catch (e2) {
      console.error('[BOUQUET] Edge-TTS announcement fallback gagal:', e2);
      return null;
    }
  }
}

async function synthesizeBouquetReply(text: string): Promise<string | null> {
  try {
    return await synthesizeEdgeTtsBase64(text, 'HRD', { mood: 'shy' });
  } catch (e) {
    console.warn('[BOUQUET] Edge-TTS shy gagal, fallback default:', e);
    try {
      return await synthesizeEdgeTtsBase64(text, 'HRD', { mood: 'neutral' });
    } catch (e2) {
      console.error('[BOUQUET] Edge-TTS reply fallback gagal:', e2);
      return null;
    }
  }
}

async function synthesizeBouquetTtsPair(sender: string): Promise<{
  announcementText: string;
  announcementAudioBase64: string | null;
  replyText: string;
  replyAudioBase64: string | null;
}> {
  const replyText = pickRandomShyText(sender);
  const announcementText = buildAnnouncementText(sender);
  const [announcementAudioBase64, replyAudioBase64] = await Promise.all([
    synthesizeBouquetAnnouncement(announcementText),
    synthesizeBouquetReply(replyText),
  ]);
  return { announcementText, announcementAudioBase64, replyText, replyAudioBase64 };
}

function startBouquetItem(item: BouquetQueueItem): void {
  activeBouquet = item;
  item.patienceAfter = clampPatience(
    state.hrdPatience + GIFT_ACTION_CONFIG.BOUQUET_SALTING.patienceDelta
  );
  state.hrdPatience = item.patienceAfter;

  // Promosikan pengirim buket menjadi Komisaris Utama baru di papan belakang Bu HRD
  const senderKey = item.sender.toLowerCase();
  const totalCoins = gifterTotals.get(senderKey) ?? 100;
  const commSeed = createAppearanceSeed(item.id);
  const commShirt = pickShirtColor(commSeed);
  state.commissioner = {
    username: item.sender,
    displayName: item.sender,
    avatarUrl: resolveUserProfilePicture(
      item.sender,
      commShirt,
      userAvatars.get(senderKey)
    ),
    totalCoins,
    badgeLabel: 'KOMISARIS UTAMA • SULTAN BUKET',
  };

  callbacks?.emitBouquetPlay({
    id: item.id,
    sender: item.sender,
    replyText: item.replyText,
    announcementText: item.announcementText,
    announcementAudioBase64: item.announcementAudioBase64,
    replyAudioBase64: item.replyAudioBase64,
    patienceAfter: item.patienceAfter,
  });

  // Dapur prefetch tetap memasak top-3 antrean pelamar selagi animasi Buket Bunga berjalan di panggung
  pumpApplicantPrefetch();

  const existingTimeout = (globalThis as any).__bouquetAckTimeout;
  if (existingTimeout) clearTimeout(existingTimeout);

  const timeoutHandle = setTimeout(() => {
    if (activeBouquet && activeBouquet.id === item.id) {
      console.warn('[BOUQUET] Safety timeout 16s - forcing ACK & cleanup');
      activeBouquet = null;
      state.hrdPatience = clampPatience(state.hrdPatience + 5);
      emitState();
      if (!isStageBusy()) {
        if (state.pendingChaosEvent) {
          startChaosEvent(state.pendingChaosEvent);
        } else if (!dispatchNextPendingSpillAib() && !dispatchNextPendingBouquet()) {
          void maybeStartNextTurn();
        }
      }
    }
  }, 16000);

  (globalThis as any).__bouquetAckTimeout = timeoutHandle;
}

function dispatchNextPendingBouquet(): boolean {
  if (
    isStageBusy() ||
    connectedClientAudioMap.size === 0 ||
    bouquetQueue.length === 0
  ) {
    return false;
  }
  const next = bouquetQueue.shift();
  if (!next) {
    return false;
  }
  startBouquetItem(next);
  appendLog('gift', `BOUQUET antrean lanjut: @${next.sender} -> salting shy dimulai!`);
  emitState();
  return true;
}

async function enqueueBouquetGift(sender: string, origin: EventOrigin): Promise<ServerGameState> {
  const now = Date.now();
  const { announcementText, announcementAudioBase64, replyText, replyAudioBase64 } =
    await synthesizeBouquetTtsPair(sender);
  const item: BouquetQueueItem = {
    id: randomUUID(),
    sender,
    timestamp: now,
    replyText,
    announcementText,
    announcementAudioBase64,
    replyAudioBase64,
    patienceAfter: 0,
  };

  if (isStageBusy()) {
    // Queue it
    bouquetQueue.push(item);
    const queueCount = bouquetQueue.length;

    state.hrdPatience = clampPatience(
      state.hrdPatience + GIFT_ACTION_CONFIG.BOUQUET_SALTING.patienceDelta
    );

    appendLog(
      'gift',
      `BOUQUET antrean dari @${sender} (posisi #${queueCount}). Sabar HRD +25% -> ${state.hrdPatience}%`
    );

    item.patienceAfter = state.hrdPatience;

    callbacks?.emitBouquetQueued({
      id: item.id,
      sender: item.sender,
      queueCount,
    });

    emitState();
    return getState();
  }

  // Stage idle -> play immediately (lock turn)
  startBouquetItem(item);
  appendLog(
    'gift',
    `BOUQUET dari @${sender} -> Bu HRD salting & mengangkat @${sender} jadi Komisaris Utama!`
  );
  emitState();
  return getState();
}

export function handleBouquetAck(ackPayload: BouquetAckPayload): ServerGameState {
  if (activeBouquet && activeBouquet.id === ackPayload.id) {
    const timeoutHandle = (globalThis as any).__bouquetAckTimeout;
    if (timeoutHandle) clearTimeout(timeoutHandle);

    activeBouquet = null;
    appendLog('gift', `BOUQUET ACK diterima @${ackPayload.id} -> bersih, HRD sabar ${state.hrdPatience}%`);
    emitState();

    if (state.pendingChaosEvent) {
      startChaosEvent(state.pendingChaosEvent);
      return getState();
    }

    if (dispatchNextPendingSpillAib()) {
      return getState();
    }

    if (dispatchNextPendingBouquet()) {
      return getState();
    }

    void maybeStartNextTurn();
  }
  return getState();
}

// Tombol Test Manual Instan tetap berfungsi saat panggung idle untuk uji cepat efek 3D & SFX
export function handleSimOutcome(payload: SimOutcomePayload): ServerGameState {
  if (isStageBusy()) {
    appendLog(
      'control',
      'Tunggu giliran/rehat aktif selesai (atau klik Emergency Skip) sebelum menjalankan Test Outcome manual.'
    );
    emitState();
    return getState();
  }
  const outcome = payload?.outcome;
  const username = sanitizeUsername(
    payload?.username || state.currentApplicant?.username
  );
  const subjectId = randomUUID();
  const gender =
    state.currentApplicant?.gender ?? resolveApplicantGender(username);
  const appearanceSeed =
    state.currentApplicant?.appearanceSeed ?? createAppearanceSeed(subjectId);
  const shirtColor =
    state.currentApplicant?.shirtColor ?? pickShirtColor(appearanceSeed);
  const profilePictureUrl =
    state.currentApplicant?.profilePictureUrl ??
    resolveUserProfilePicture(username, shirtColor);

  if (isRejectOutcome(outcome)) {
    const meta = REJECT_FX_META[outcome];
    setFxEvent({
      type: meta.fxType,
      actor: {
        id: subjectId,
        username,
        shirtColor,
        gender,
        appearanceSeed,
        profilePictureUrl,
        role: 'applicant',
      },
    });
    appendLog('control', `TEST ${outcome}: @${username} ${meta.logSuffix}`);
  } else if (outcome === 'HIRED') {
    const { slotIndex, employee } = assignCubicleSlot({
      username,
      shirtColor,
      gender,
      appearanceSeed,
      profilePictureUrl,
      jobTitle: 'Staf Korporat SCBD',
      id: subjectId,
    });
    setFxEvent({
      type: 'hired',
      actor: {
        id: employee.id,
        username: employee.username,
        shirtColor: employee.shirtColor,
        gender: employee.gender,
        appearanceSeed: employee.appearanceSeed,
        profilePictureUrl: employee.profilePictureUrl,
        role: 'cubicle',
        slotIndex,
      },
    });
    appendLog(
      'control',
      `TEST HIRED: @${employee.username} duduk di Kubikel #${slotIndex + 1}.`
    );
  } else if (outcome === 'MAGANG_UNPAID') {
    const { slotIndex, employee } = assignInternSlot({
      username,
      shirtColor,
      gender,
      appearanceSeed,
      profilePictureUrl,
      jobTitle: 'Magang Sapu SCBD',
      id: subjectId,
    });
    setFxEvent({
      type: 'magang_unpaid',
      actor: {
        id: employee.id,
        username: employee.username,
        shirtColor: employee.shirtColor,
        gender: employee.gender,
        appearanceSeed: employee.appearanceSeed,
        profilePictureUrl: employee.profilePictureUrl,
        role: 'intern',
        slotIndex,
      },
    });
    appendLog(
      'control',
      `TEST MAGANG_UNPAID: @${employee.username} menyapu di Pojok Magang #${slotIndex + 1}.`
    );
  }

  emitState();
  return getState();
}

export function handleTriggerHrdRage(): ServerGameState {
  if (isStageBusy()) {
    appendLog(
      'control',
      'Tunggu giliran/rehat aktif selesai (atau klik Emergency Skip) sebelum menjalankan Test HRD Ngamuk.'
    );
    emitState();
    return getState();
  }
  state.hrdPatience = 0;
  checkAndTriggerHrdRage(true);
  emitState();
  return getState();
}

export function handleControlSkip(): ServerGameState {
  if (isSpillAibActive || activeSpillToken !== null) {
    clearSpillSafetyTimer();
    currentSpillContext = null;
    isSpillAibActive = false;
    activeSpillToken = null;
    state.activeSpill = null;
    if (state.lastFxEvent?.type === 'spill_aib') {
      state.lastFxEvent = null;
    }
    syncSpillQueueMeta();
    appendLog('control', 'Emergency Skip: Spill Aib aktif dilewati.');
    emitState();
    if (state.pendingChaosEvent) {
      startChaosEvent(state.pendingChaosEvent);
    } else if (!dispatchNextPendingSpillAib() && !dispatchNextPendingBouquet()) {
      void maybeStartNextTurn();
    }
    return getState();
  }

  if (isChaosActive || activeChaosToken !== null) {
    clearChaosSafetyTimer();
    isChaosActive = false;
    activeChaosToken = null;
    state.activeChaos = null;
    state.chaosQueued = state.pendingChaosEvent !== null;
    callbacks?.emitChaosAbort('Emergency Skip');
    appendLog('control', 'Emergency Skip: Event Gacha Chaos dilewati.');
    emitState();
    if (state.pendingChaosEvent) {
      startChaosEvent(state.pendingChaosEvent);
    } else if (!dispatchNextPendingSpillAib() && !dispatchNextPendingBouquet()) {
      void maybeStartNextTurn();
    }
    return getState();
  }

  if (isHrdBreakActive || activeBreakToken !== null) {
    clearBreakSafetyTimer();
    isHrdBreakActive = false;
    activeBreakToken = null;
    manualBreakRequested = false;
    state.hrdBreak = null;
    nextScheduledBreakAtMs = Date.now() + HRD_BREAK_INTERVAL_MS;
    callbacks?.emitHrdBreakAbort('Emergency Skip');
    appendLog(
      'control',
      'Emergency Skip: Mode istirahat HRD dibatalkan, Bu HRD langsung kembali ke meja.'
    );
    emitState();
    if (state.pendingChaosEvent) {
      startChaosEvent(state.pendingChaosEvent);
    } else if (!dispatchNextPendingSpillAib() && !dispatchNextPendingBouquet()) {
      void maybeStartNextTurn();
    }
    return getState();
  }

  const skippedUser =
    state.activeTurn?.username ?? state.currentApplicant?.username ?? null;

  if (buffReservedByTurnId && buffReservedByTurnId === activeTurnToken) {
    buffReservedByTurnId = null;
    state.kindHrdBuffRemaining = Math.max(0, state.kindHrdBuffRemaining - 1);
  }

  clearActiveTurnTimers();
  currentTurn = null;
  activeTurnToken = null;
  isProcessingTurn = false;
  state.activeTurn = null;
  state.currentApplicant = null;
  state.lastFxEvent = null;

  callbacks?.emitTurnAbort('Emergency Skip');

  if (skippedUser) {
    appendLog('control', `Emergency Skip: @${skippedUser} dilewati.`);
  } else {
    appendLog('control', 'Emergency Skip ditekan.');
  }

  emitState();
  pumpApplicantPrefetch();
  if (state.pendingChaosEvent) {
    startChaosEvent(state.pendingChaosEvent);
  } else if (!dispatchNextPendingSpillAib() && !dispatchNextPendingBouquet()) {
    void maybeStartNextTurn();
  }
  return getState();
}

export function handleControlClear(): ServerGameState {
  const clearedCount = state.queue.length + (state.activeTurn ? 1 : 0);

  clearActiveTurnTimers();
  clearBreakSafetyTimer();
  clearChaosSafetyTimer();
  clearSpillSafetyTimer();
  const hadBreak = isHrdBreakActive || activeBreakToken !== null;
  const hadChaos = isChaosActive || activeChaosToken !== null;
  buffReservedByTurnId = null;
  currentTurn = null;
  activeTurnToken = null;
  isProcessingTurn = false;
  activeBreakToken = null;
  isHrdBreakActive = false;
  activeChaosToken = null;
  isChaosActive = false;
  activeSpillToken = null;
  isSpillAibActive = false;
  currentSpillContext = null;
  manualBreakRequested = false;
  nextScheduledBreakAtMs = Date.now() + HRD_BREAK_INTERVAL_MS;
  lastSpillAibAcceptedAtMs = 0;
  lastAcceptedCommentAtByUser.clear();
  resetSpamDedupHistory();
  clearAllApplicantPrefetches();
  state.activeTurn = null;
  state.hrdBreak = null;
  state.activeChaos = null;
  state.pendingChaosEvent = null;
  state.chaosQueued = false;
  state.pendingSpillAibs = [];
  state.activeSpill = null;
  syncSpillQueueMeta();
  state.currentApplicant = null;
  state.lastFxEvent = null;
  state.queue = [];

  callbacks?.emitTurnAbort('Clear Queue');
  if (hadBreak) {
    callbacks?.emitHrdBreakAbort('Clear Queue');
  }
  if (hadChaos) {
    callbacks?.emitChaosAbort('Clear Queue');
  }
  appendLog(
    'control',
    `Clear Queue: ${clearedCount} item dihapus dari antrean.`
  );
  emitState();
  return getState();
}

export function handleSetInputMode(mode: InputMode): ServerGameState {
  if (
    mode !== 'SIMULATOR' &&
    mode !== 'TIKFINITY_WS' &&
    mode !== 'DIRECT_TIKTOK'
  ) {
    return getState();
  }
  state.inputMode = mode;
  if (mode === 'SIMULATOR') {
    void tiktokConnector.disconnectAll('SIMULATOR');
  } else if (state.connectorStatus.mode !== mode) {
    void tiktokConnector.disconnectAll(
      mode,
      mode === 'TIKFINITY_WS'
        ? 'Siap dihubungkan ke TikFinity WebSocket (ws://localhost:21213).'
        : 'Masukkan @username TikTok yang sedang LIVE lalu klik Connect.'
    );
  }
  appendLog('system', `Input mode diubah ke ${mode}.`);
  emitState();
  return getState();
}
