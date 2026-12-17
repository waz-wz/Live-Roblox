export type ApplicantGender = 'male' | 'female';

export type GiftId =
  | 'rose'
  | 'finger_heart'
  | 'tiktok'
  | 'doughnut'
  | 'mawar'
  | 'traktir_kopi'
  | 'jalur_ordal'
  | 'spill_aib'
  | 'phk_massal';

export type GiftActionType =
  | 'REGULER'
  | 'MAWAR'
  | 'KOPI'
  | 'ORDAL'
  | 'SPILL_AIB'
  | 'PHK_MASSAL'
  | 'BOUQUET_SALTING';

export type AiDecisionSource =
  | 'custom_llm'
  | 'gemini'
  | 'short_bypass'
  | 'local_fallback'
  | 'gift_script';

export type InputMode = 'SIMULATOR' | 'TIKFINITY_WS' | 'DIRECT_TIKTOK';

export type ConnectorConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export interface ConnectorStatusState {
  mode: InputMode;
  state: ConnectorConnectionState;
  target: string;
  message: string;
}

export type RejectOutcomeType =
  | 'REJECTED_TRAPDOOR'
  | 'REJECTED_EJECT'
  | 'REJECTED_GIANT_FIST'
  | 'REJECTED_CV_CRUSH'
  | 'REJECTED_CRANE_HOOK'
  | 'REJECTED_TORNADO_SPIN'
  | 'REJECTED_UFO_ABDUCT'
  | 'REJECTED_BOWLING_STRIKE';

export type OutcomeType =
  | 'HIRED'
  | 'MAGANG_UNPAID'
  | RejectOutcomeType;

export type TurnOutcomeType =
  | OutcomeType
  | 'ORDAL_HIRED'
  | 'SPILL_AIB'
  | 'PHK_MASSAL';

export type StageFxType =
  | 'rejected_trapdoor'
  | 'rejected_eject'
  | 'rejected_giant_fist'
  | 'rejected_cv_crush'
  | 'rejected_crane_hook'
  | 'rejected_tornado_spin'
  | 'rejected_ufo_abduct'
  | 'rejected_bowling_strike'
  | 'hired'
  | 'magang_unpaid'
  | 'ordal'
  | 'spill_aib'
  | 'phk_massal'
  | 'hrd_rage';

export type ChaosEventType =
  | 'DISCO_PULANG'
  | 'BONUS_RAIN'
  | 'BLACKOUT_SLAM';

export interface ActiveChaosPublicState {
  chaosId: string;
  type: ChaosEventType;
  durationMs: number;
  likeTargetSnapshot: number;
  startedAt: number;
}

export interface ChaosPlayPayload {
  chaosId: string;
  type: ChaosEventType;
  durationMs: number;
  likeTargetSnapshot: number;
}

export interface ActiveSpillPublicState {
  spillId: string;
  senderUsername: string;
  victimUsername: string;
  isKarmaSelfEject: boolean;
  aibHeadline: string;
  hrdText: string;
  victimActor: EjectedActorSnapshot;
  startedAt: number;
}

export interface SpillQueuedPayload {
  id: string;
  senderUsername: string;
  timestamp: number;
}

export interface SpillPlayPayload {
  spillId: string;
  senderUsername: string;
  victimUsername: string;
  isKarmaSelfEject: boolean;
  aibHeadline: string;
  hrdText: string;
  hrdAudioBase64: string | null;
  victimActor: EjectedActorSnapshot;
}

export interface SpillAckPayload {
  spillId: string;
}

export interface BouquetQueuedPayload {
  id: string;
  sender: string;
  queueCount: number;
}

export interface BouquetPlayPayload {
  id: string;
  sender: string;
  replyText: string;
  announcementText: string;
  announcementAudioBase64: string | null;
  replyAudioBase64: string | null;
  patienceAfter: number;
}

export interface BouquetAckPayload {
  id: string;
}

export interface FollowerNpcSlot {
  id: string;
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  followedAt: number;
}

export interface FollowNotificationPayload {
  id: string;
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  timestamp: number;
}

export type LanyardToastItem =
  | {
      id: string;
      kind: 'single';
      username: string;
      shirtColor: string;
      profilePictureUrl?: string;
    }
  | {
      id: string;
      kind: 'burst';
      extraCount: number;
      latestUsername: string;
      profilePictureUrl?: string;
    };

export interface EjectedActorSnapshot {
  id: string;
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  role: 'applicant' | 'cubicle' | 'intern';
  slotIndex?: number;
}

export interface StageFxEvent {
  id: string;
  type: StageFxType;
  /** Tipe FX asli dari server sebelum normalisasi fallback Fase 1 */
  rawType?: StageFxType;
  actor?: EjectedActorSnapshot;
  ejectedActors?: EjectedActorSnapshot[];
  triggeredBy?: string;
  /** True jika efek visual sampingan (Spill Aib saat interview berjalan) tidak boleh mengganggu kamera/audio giliran aktif */
  nonBlocking?: boolean;
  timestamp: number;
}

export interface ApplicantItem {
  id: string;
  username: string;
  comment: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  isRoseSkip?: boolean;
  isFollower?: boolean;
  source: 'comment' | 'gift';
  giftId?: GiftId;
  giftAction?: GiftActionType;
  giftLabel?: string;
  coins?: number;
  priority: number;
  joinedAt: number;
}

export interface EmployeeSlot {
  id: string;
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  jobTitle?: string;
  role: 'cubicle' | 'intern';
  hiredAt: number;
}

export interface CommissionerInfo {
  username: string;
  displayName: string;
  avatarUrl?: string;
  totalCoins: number;
  badgeLabel?: string;
}

export interface EventLogEntry {
  id: string;
  type: 'comment' | 'gift' | 'control' | 'system';
  message: string;
  timestamp: number;
}

export interface ActiveTurnPublicState {
  turnId: string;
  phase: 'PREPARING' | 'SPEAKING' | 'OUTCOME';
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  isRoseSkip?: boolean;
  isFollower?: boolean;
  hasKindHrdBuff?: boolean;
  applicantText: string;
  hrdText: string;
  jobTitle: string;
  outcome?: TurnOutcomeType;
  /** Outcome asli dari server sebelum normalisasi fallback Fase 1 */
  rawOutcome?: TurnOutcomeType;
  aiSource?: AiDecisionSource;
  giftAction?: GiftActionType;
}

export interface TurnPlayPayload {
  turnId: string;
  applicant?: ApplicantItem | null;
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  isRoseSkip?: boolean;
  isFollower?: boolean;
  hasKindHrdBuff?: boolean;
  applicantText: string;
  applicantAudioBase64: string | null;
  hrdText: string;
  hrdAudioBase64: string | null;
  outcome: TurnOutcomeType;
  jobTitle: string;
  aiSource: AiDecisionSource;
}

export interface DialogueBannerState {
  speaker: 'APPLICANT' | 'HRD' | 'SYSTEM';
  username: string;
  text: string;
  jobTitle?: string;
  profilePictureUrl?: string;
  isRoseSkip?: boolean;
  isFollower?: boolean;
  shirtColor?: string;
}

export interface HrdBreakPublicState {
  breakId: string;
  active: boolean;
  chillSeconds: number;
  vipShortened: boolean;
  vipTriggeredBy?: string;
  startedAt: number;
}

export interface HrdBreakPlayPayload {
  breakId: string;
  chillSeconds: number;
  departText: string;
  departAudioBase64: string | null;
  returnText: string;
  returnAudioBase64: string | null;
}

export interface HrdBreakShortenPayload {
  breakId: string;
  remainingSeconds: number;
  triggeredBy: string;
  giftAction: GiftActionType;
}

export interface ServerGameState {
  queue: ApplicantItem[];
  currentApplicant: ApplicantItem | null;
  activeTurn: ActiveTurnPublicState | null;
  hrdBreak?: HrdBreakPublicState | null;
  hrdPatience: number;
  skippedSpamCount?: number;
  likeProgress?: number;
  likeTarget?: number;
  pendingChaosEvent?: ChaosEventType | null;
  chaosQueued?: boolean;
  activeChaos?: ActiveChaosPublicState | null;
  spillQueued?: boolean;
  pendingSpillCount?: number;
  pendingSpillSender?: string | null;
  activeSpill?: ActiveSpillPublicState | null;
  kindHrdBuffRemaining?: number;
  followerCount?: number;
  followerNpcs?: FollowerNpcSlot[];
  cubicleEmployees: (EmployeeSlot | null)[];
  internEmployees: (EmployeeSlot | null)[];
  commissioner: CommissionerInfo | null;
  inputMode: InputMode;
  connectorStatus: ConnectorStatusState;
  lastEventLog: EventLogEntry | null;
  eventLogs: EventLogEntry[];
  lastFxEvent: StageFxEvent | null;
  bouquetQueue?: { id: string; sender: string; timestamp: number }[];
  activeBouquet?: { id: string; sender: string; timestamp: number } | null;
}

export type LlmProviderMode = 'custom_openai' | 'gemini_fallback' | 'local_only';

export interface LlmConfigPublicState {
  providerMode: LlmProviderMode;
  baseUrl: string;
  normalizedEndpoint: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  hasGeminiFallbackKey: boolean;
  geminiModel: string;
  source: 'runtime_override' | 'env';
}

export interface LlmSaveResponse {
  ok: boolean;
  message: string;
  config?: LlmConfigPublicState;
}

export interface LlmTestResponse {
  ok: boolean;
  provider: LlmProviderMode;
  endpoint?: string;
  model: string;
  latencyMs: number;
  message: string;
  sampleReply?: {
    outcome: OutcomeType;
    job_title: string;
    hrd_reply: string;
  };
}

export interface HrdVoiceTestResponse {
  ok: boolean;
  text: string;
  audioBase64: string | null;
  voiceStyle?: 'NYABLAK_GALAK' | 'BOS_KILLER';
  message?: string;
}

export interface GiftButtonMeta {
  id: GiftId;
  giftName: string;
  label: string;
  hint: string;
  tone: 'neutral' | 'positive' | 'vip' | 'chaos' | 'danger';
}

export const GIFT_BUTTONS: GiftButtonMeta[] = [
  {
    id: 'rose',
    giftName: 'Rose',
    label: 'Mawar (Skip Antrean)',
    hint: '"Rose" • VIP MAWAR (Prio 250)',
    tone: 'positive',
  },
  {
    id: 'finger_heart',
    giftName: 'Finger Heart',
    label: 'Jari Hati (Ordal)',
    hint: '"Finger Heart" • ORDAL (Prio 300)',
    tone: 'vip',
  },
  {
    id: 'tiktok',
    giftName: 'TikTok',
    label: 'TikTok (Spill Aib)',
    hint: '"TikTok" • SPILL (Prio 400 • CD 6s)',
    tone: 'chaos',
  },
  {
    id: 'doughnut',
    giftName: 'Doughnut',
    label: 'Donat (PHK Massal)',
    hint: '"Doughnut" • PHK (Prio 500)',
    tone: 'danger',
  },
];
