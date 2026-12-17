import { create } from 'zustand';
import { playSfx, unlockAudioEngine } from '../audio/sfxEngine';
import { WALK_IN_MS } from '../scene/walkPaths';
import type {
  ActiveChaosPublicState,
  ActiveSpillPublicState,
  ActiveTurnPublicState,
  ApplicantItem,
  ChaosEventType,
  CommissionerInfo,
  ConnectorStatusState,
  DialogueBannerState,
  EmployeeSlot,
  EventLogEntry,
  FollowNotificationPayload,
  FollowerNpcSlot,
  HrdBreakPublicState,
  InputMode,
  LanyardToastItem,
  ServerGameState,
  StageFxEvent,
  TurnOutcomeType,
} from '../types/game';

export type HrdBreakClientPhase =
  | 'ANNOUNCE_BREAK'
  | 'WALK_TO_PANTRY'
  | 'TAKE_DRINK'
  | 'WALK_TO_BALCONY'
  | 'CHILL_AT_BALCONY'
  | 'WALK_BACK_TO_DESK'
  | 'RETURN_ANNOUNCE';

export interface HrdBreakVisualState {
  breakId: string;
  phase: HrdBreakClientPhase;
  phaseStartedAtMs: number;
  phaseDurationMs: number;
  chillEndsAtMs: number;
  vipShortened: boolean;
}

export interface ApplicantArrivalState {
  applicantId: string;
  startedAtMs: number;
  readyAtMs: number;
}

export interface ChaosVisualState {
  chaosId: string;
  type: ChaosEventType;
  durationMs: number;
  likeTargetSnapshot: number;
  startedAtMs: number;
}

export interface BouquetVisualState {
  id: string;
  sender: string;
  replyText: string;
  audioBase64: string | null;
  phase: 'idle' | 'shock' | 'thanks' | 'kiss';
  startedAtMs: number;
  phaseStartedAtMs: number;
  patienceAfter: number;
}

const MAX_FOLLOWER_3D_SLOTS = 6;
const FOLLOW_BURST_WINDOW_MS = 2000;
const FOLLOW_BURST_THRESHOLD = 5;
let recentFollowWindowTimestamps: number[] = [];
let burstCardSeq = 0;

interface GameStoreState {
  queue: ApplicantItem[];
  currentApplicant: ApplicantItem | null;
  applicantArrival: ApplicantArrivalState | null;
  /** ID pelamar yang sudah benar-benar selesai berjalan masuk dan duduk di kursi interview */
  seatedApplicantId: string | null;
  /** Sinyal zoom-out normal (~300ms) tepat setelah TTS Bu HRD selesai sebelum animasi outcome mulai */
  preOutcomeZoom: TurnOutcomeType | null;
  /** Nonce untuk mereset paksa trapdoor, kursi, rig reject, timer FX, dan hold kamera pada CLEANUP / Skip */
  stageCleanupNonce: number;
  /** Nonce untuk mereset total seluruh aktor efek saat Clear Queue */
  hardClearNonce: number;
  /** True selama sequencer giliran atau HRD Break sedang aktif di client */
  sequencerBusy: boolean;
  activeTurn: ActiveTurnPublicState | null;
  hrdBreak: HrdBreakPublicState | null;
  hrdBreakVisual: HrdBreakVisualState | null;
  dialogueBanner: DialogueBannerState | null;
  hrdPatience: number;
  skippedSpamCount: number;
  likeProgress: number;
  likeTarget: number;
  pendingChaosEvent: ChaosEventType | null;
  chaosQueued: boolean;
  activeChaos: ActiveChaosPublicState | null;
  chaosVisual: ChaosVisualState | null;
  kindHrdBuffRemaining: number;
  followerCount: number;
  followerNpcs: FollowerNpcSlot[];
  lanyardQueue: LanyardToastItem[];
  cubicleEmployees: (EmployeeSlot | null)[];
  internEmployees: (EmployeeSlot | null)[];
  commissioner: CommissionerInfo | null;
  audioUnlocked: boolean;
  lastEventLog: EventLogEntry | null;
  eventLogs: EventLogEntry[];
  lastFxEvent: StageFxEvent | null;
  socketConnected: boolean;
  inputMode: InputMode;
  connectorStatus: ConnectorStatusState;
  panelVisible: boolean;

  /** Spill Aib / Breaking News state */
  spillQueued: boolean;
  pendingSpillCount: number;
  pendingSpillSender: string | null;
  activeSpill: ActiveSpillPublicState | null;
  /**
   * Fokus kamera 3D ke kubikel target saat sequencer spill_aib berjalan.
   * null saat tidak ada fokus khusus (kamera kembali normal).
   */
  spillCameraFocus: { cubicleIndex: number; startedAtMs: number } | null;
  setSpillQueued: (payload: { spillQueued: boolean; pendingSpillCount: number; pendingSpillSender: string | null; activeSpill: ActiveSpillPublicState | null }) => void;
  setSpillCameraFocus: (focus: { cubicleIndex: number; startedAtMs: number } | null) => void;

  /** Bouquet Salting state */
  activeBouquet: { id: string; sender: string; timestamp: number } | null;
  bouquetVisual: BouquetVisualState | null;
  bouquetQueuedToast: { id: string; sender: string } | null;
  setBouquetVisual: (visual: BouquetVisualState | null) => void;
  setBouquetPhase: (phase: BouquetVisualState['phase']) => void;
  setBouquetQueuedToast: (toast: { id: string; sender: string } | null) => void;
  resetBouquetState: () => void;

  syncFromServer: (payload: ServerGameState) => void;
  beginApplicantWalkIn: (applicant: ApplicantItem) => void;
  setDialogueBanner: (banner: DialogueBannerState | null) => void;
  setSeatedApplicantId: (applicantId: string | null) => void;
  setPreOutcomeZoom: (outcome: TurnOutcomeType | null) => void;
  setHrdBreakVisual: (visual: HrdBreakVisualState | null) => void;
  setChaosVisual: (visual: ChaosVisualState | null) => void;
  enqueueFollowEvent: (payload: FollowNotificationPayload) => void;
  shiftLanyardQueue: () => LanyardToastItem | null;
  setSequencerBusy: (busy: boolean) => void;
  bumpStageCleanup: () => void;
  bumpHardClear: () => void;
  setSocketConnected: (connected: boolean) => void;
  unlockAudio: () => Promise<void>;
  setInputMode: (mode: InputMode) => void;
  togglePanel: () => void;
  setPanelVisible: (visible: boolean) => void;
}

export const useGameStore = create<GameStoreState>((set) => ({
  queue: [],
  currentApplicant: null,
  applicantArrival: null,
  seatedApplicantId: null,
  preOutcomeZoom: null,
  stageCleanupNonce: 0,
  hardClearNonce: 0,
  sequencerBusy: false,
  activeTurn: null,
  hrdBreak: null,
  hrdBreakVisual: null,
  dialogueBanner: null,
  hrdPatience: 100,
  skippedSpamCount: 0,
  likeProgress: 0,
  likeTarget: 1000,
  pendingChaosEvent: null,
  chaosQueued: false,
  activeChaos: null,
  chaosVisual: null,
  kindHrdBuffRemaining: 0,
  followerCount: 0,
  followerNpcs: [],
  lanyardQueue: [],
  cubicleEmployees: Array.from({ length: 12 }, () => null),
  internEmployees: Array.from({ length: 2 }, () => null),
  commissioner: null,
  audioUnlocked: false,
  lastEventLog: null,
  eventLogs: [],
  lastFxEvent: null,
  socketConnected: false,
  inputMode: 'SIMULATOR',
  connectorStatus: {
    mode: 'SIMULATOR',
    state: 'idle',
    target: '',
    message: 'Mode Simulator lokal aktif.',
  },
  panelVisible: true,

  spillQueued: false,
  pendingSpillCount: 0,
  pendingSpillSender: null,
  activeSpill: null,
  spillCameraFocus: null,
  activeBouquet: null,
  bouquetVisual: null,
  bouquetQueuedToast: null,

  syncFromServer: (payload) =>
    set((prev) => {
      let nextArrival = prev.applicantArrival;
      let nextSeatedId = prev.seatedApplicantId;

      if (!payload.currentApplicant) {
        nextArrival = null;
        nextSeatedId = null;
      } else if (prev.applicantArrival?.applicantId !== payload.currentApplicant.id) {
        const now = Date.now();
        nextArrival = {
          applicantId: payload.currentApplicant.id,
          startedAtMs: now,
          readyAtMs: now + WALK_IN_MS,
        };
        if (prev.seatedApplicantId !== payload.currentApplicant.id) {
          nextSeatedId = null;
        }
      }

      const nextPreOutcome =
        !payload.activeTurn || payload.activeTurn.phase === 'OUTCOME'
          ? null
          : prev.preOutcomeZoom;

      return {
        queue: payload.queue,
        currentApplicant: payload.currentApplicant,
        applicantArrival: nextArrival,
        seatedApplicantId: nextSeatedId,
        preOutcomeZoom: nextPreOutcome,
        activeTurn: payload.activeTurn ?? null,
        hrdBreak: payload.hrdBreak ?? null,
        hrdBreakVisual: payload.hrdBreak ? prev.hrdBreakVisual : null,
        hrdPatience: payload.hrdPatience,
        skippedSpamCount: payload.skippedSpamCount ?? prev.skippedSpamCount,
        likeProgress: payload.likeProgress ?? prev.likeProgress,
        likeTarget: payload.likeTarget ?? prev.likeTarget,
        pendingChaosEvent: payload.pendingChaosEvent ?? null,
        chaosQueued: Boolean(payload.chaosQueued),
        activeChaos: payload.activeChaos ?? null,
        chaosVisual: payload.activeChaos ? prev.chaosVisual : null,
        kindHrdBuffRemaining:
          payload.kindHrdBuffRemaining ?? prev.kindHrdBuffRemaining,
        followerCount: payload.followerCount ?? prev.followerCount,
        followerNpcs: payload.followerNpcs
          ? payload.followerNpcs.slice(-MAX_FOLLOWER_3D_SLOTS)
          : prev.followerNpcs,
        cubicleEmployees: payload.cubicleEmployees,
        internEmployees: payload.internEmployees,
        commissioner: payload.commissioner,
        inputMode: payload.inputMode,
        connectorStatus: payload.connectorStatus ?? {
          mode: payload.inputMode,
          state: 'idle',
          target: '',
          message: 'Mode Simulator lokal aktif.',
        },
        lastEventLog: payload.lastEventLog,
        eventLogs: payload.eventLogs,
        lastFxEvent: payload.lastFxEvent ?? null,
        spillQueued: Boolean(payload.spillQueued),
        pendingSpillCount: payload.pendingSpillCount ?? 0,
        pendingSpillSender: payload.pendingSpillSender ?? null,
        activeSpill: payload.activeSpill ? { ...payload.activeSpill } : null,
        activeBouquet: payload.activeBouquet ? { ...payload.activeBouquet } : null,
        bouquetVisual:
          !payload.activeBouquet &&
          prev.bouquetVisual &&
          prev.bouquetVisual.phase === 'idle'
            ? null
            : prev.bouquetVisual,
      };
    }),

  beginApplicantWalkIn: (applicant) =>
    set((prev) => {
      if (
        prev.currentApplicant?.id === applicant.id &&
        prev.applicantArrival?.applicantId === applicant.id
      ) {
        return prev;
      }
      const now = Date.now();
      return {
        currentApplicant: applicant,
        applicantArrival: {
          applicantId: applicant.id,
          startedAtMs: now,
          readyAtMs: now + WALK_IN_MS,
        },
        seatedApplicantId:
          prev.seatedApplicantId === applicant.id ? applicant.id : null,
      };
    }),

  setDialogueBanner: (banner) => set({ dialogueBanner: banner }),
  setSeatedApplicantId: (applicantId) => set({ seatedApplicantId: applicantId }),
  setPreOutcomeZoom: (outcome) => set({ preOutcomeZoom: outcome }),
  setHrdBreakVisual: (visual) => set({ hrdBreakVisual: visual }),
  setChaosVisual: (visual) => set({ chaosVisual: visual }),
  enqueueFollowEvent: (payload) =>
    set((prev) => {
      const now = Date.now();
      recentFollowWindowTimestamps = recentFollowWindowTimestamps.filter(
        (ts) => now - ts <= FOLLOW_BURST_WINDOW_MS
      );
      recentFollowWindowTimestamps.push(now);

      // Update 6-slot FIFO 3D Follower NPCs secara instan tanpa menunggu throttle state:sync
      const userKey = payload.username.toLowerCase();
      const nextNpcs = prev.followerNpcs.filter(
        (npc) => npc.username.toLowerCase() !== userKey
      );
      nextNpcs.push({
        id: payload.id,
        username: payload.username,
        shirtColor: payload.shirtColor,
        gender: payload.gender,
        appearanceSeed: payload.appearanceSeed,
        profilePictureUrl: payload.profilePictureUrl,
        followedAt: payload.timestamp || now,
      });
      while (nextNpcs.length > MAX_FOLLOWER_3D_SLOTS) {
        nextNpcs.shift();
      }

      // Throttling Burst: Jika >5 orang follow bersamaan dalam 2 detik (atau antrean kartu >= 5),
      // gabungkan sisanya menjadi kartu ringkas "+N Anak Baru SCBD Resmi Gabung!"
      const isBurst =
        recentFollowWindowTimestamps.length > FOLLOW_BURST_THRESHOLD ||
        prev.lanyardQueue.length >= FOLLOW_BURST_THRESHOLD;

      const nextQueue = [...prev.lanyardQueue];
      if (isBurst) {
        const tail = nextQueue[nextQueue.length - 1];
        if (tail && tail.kind === 'burst') {
          nextQueue[nextQueue.length - 1] = {
            ...tail,
            extraCount: tail.extraCount + 1,
            latestUsername: payload.username,
            profilePictureUrl: payload.profilePictureUrl ?? tail.profilePictureUrl,
          };
        } else {
          burstCardSeq += 1;
          nextQueue.push({
            id: `burst-${now}-${burstCardSeq}`,
            kind: 'burst',
            extraCount: 1,
            latestUsername: payload.username,
            profilePictureUrl: payload.profilePictureUrl,
          });
        }
      } else {
        nextQueue.push({
          id: payload.id,
          kind: 'single',
          username: payload.username,
          shirtColor: payload.shirtColor,
          profilePictureUrl: payload.profilePictureUrl,
        });
      }

      return {
        followerNpcs: nextNpcs,
        lanyardQueue: nextQueue,
      };
    }),
  shiftLanyardQueue: () => {
    let head: LanyardToastItem | null = null;
    set((prev) => {
      if (prev.lanyardQueue.length === 0) {
        return prev;
      }
      const [first, ...rest] = prev.lanyardQueue;
      head = first ?? null;
      return { lanyardQueue: rest };
    });
    return head;
  },
  setSequencerBusy: (busy) => set({ sequencerBusy: busy }),
  bumpStageCleanup: () =>
    set((state) => ({ stageCleanupNonce: state.stageCleanupNonce + 1 })),
  bumpHardClear: () =>
    set((state) => ({
      stageCleanupNonce: state.stageCleanupNonce + 1,
      hardClearNonce: state.hardClearNonce + 1,
    })),

  setSocketConnected: (connected) => set({ socketConnected: connected }),

  unlockAudio: async () => {
    await unlockAudioEngine();
    set({ audioUnlocked: true });
    void playSfx('stamp_hired', true);
  },

  setInputMode: (mode) => set({ inputMode: mode }),
  togglePanel: () => set((state) => ({ panelVisible: !state.panelVisible })),
  setPanelVisible: (visible) => set({ panelVisible: visible }),

  setSpillQueued: (payload) =>
    set({
      spillQueued: payload.spillQueued,
      pendingSpillCount: payload.pendingSpillCount,
      pendingSpillSender: payload.pendingSpillSender,
      activeSpill: payload.activeSpill ? { ...payload.activeSpill } : null,
    }),

  setSpillCameraFocus: (focus) => set({ spillCameraFocus: focus }),

  setBouquetVisual: (visual) => set({ bouquetVisual: visual }),
  setBouquetPhase: (phase) =>
    set((state) => ({
      bouquetVisual: state.bouquetVisual ? { ...state.bouquetVisual, phase, phaseStartedAtMs: Date.now() } : null,
    })),
  setBouquetQueuedToast: (toast) => set({ bouquetQueuedToast: toast }),
  resetBouquetState: () =>
    set({
      activeBouquet: null,
      bouquetVisual: null,
    }),
}));
