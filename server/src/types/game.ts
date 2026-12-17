import type { GiftActionType } from '../config/gifts.js';
import type { AiDecisionSource } from '../services/hrdAiService.js';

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
  | 'phk_massal'
  | 'bouquet';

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

export interface ChaosAckPayload {
  chaosId: string;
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

export interface PendingSpillAibItem {
  id: string;
  senderUsername: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  profilePictureUrl?: string;
  timestamp: number;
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
  actor?: EjectedActorSnapshot;
  ejectedActors?: EjectedActorSnapshot[];
  triggeredBy?: string;
  /** True jika efek visual sampingan (mis. Spill Aib saat interview berjalan) tidak boleh mengganggu kamera/audio giliran aktif */
  nonBlocking?: boolean;
  /** True jika Skenario B (Karma Cepu: kubikel kosong sehingga pengirim gift sendiri yang terpental dari depan panggung) */
  isKarmaSelfEject?: boolean;
  timestamp: number;
}

export type ApplicantPrefetchStatus = 'idle' | 'pending' | 'ready' | 'failed';

export interface PrefetchedDecisionData {
  outcome: TurnOutcomeType;
  jobTitle: string;
  hrdReply: string;
  patienceDelta: number;
  aiSource: AiDecisionSource;
  usedKindHrdBuff: boolean;
  applicantSpokenText: string;
  bypassLogMessage?: string;
}

export interface PrefetchedAudioData {
  applicantAudioBase64: string | null;
  hrdAudioBase64: string | null;
}

export interface PrefetchedTurnBundle {
  cacheKey: string;
  decision: PrefetchedDecisionData;
  audio: PrefetchedAudioData;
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
  prefetchStatus?: ApplicantPrefetchStatus;
  prefetchedDecision?: PrefetchedDecisionData;
  prefetchedAudio?: PrefetchedAudioData;
  prefetchPromise?: Promise<PrefetchedTurnBundle>;
  prefetchCacheKey?: string;
  prefetchToken?: string;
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
  aiSource?: AiDecisionSource;
  giftAction?: GiftActionType;
}

export interface TurnPlayPayload {
  turnId: string;
  applicant: ApplicantItem | null;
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

export interface HrdBreakAckPayload {
  breakId: string;
}

export interface ServerGameState {
  queue: ApplicantItem[];
  currentApplicant: ApplicantItem | null;
  activeTurn: ActiveTurnPublicState | null;
  hrdBreak: HrdBreakPublicState | null;
  hrdPatience: number;
  skippedSpamCount: number;
  likeProgress: number;
  likeTarget: number;
  pendingChaosEvent: ChaosEventType | null;
  chaosQueued: boolean;
  activeChaos: ActiveChaosPublicState | null;
  spillQueued: boolean;
  pendingSpillCount: number;
  pendingSpillSender: string | null;
  pendingSpillAibs: PendingSpillAibItem[];
  activeSpill: ActiveSpillPublicState | null;
  kindHrdBuffRemaining: number;
  followerCount: number;
  followerNpcs: FollowerNpcSlot[];
  cubicleEmployees: (EmployeeSlot | null)[];
  internEmployees: (EmployeeSlot | null)[];
  commissioner: CommissionerInfo | null;
  inputMode: InputMode;
  connectorStatus: ConnectorStatusState;
  lastEventLog: EventLogEntry | null;
  eventLogs: EventLogEntry[];
  lastFxEvent: StageFxEvent | null;
  bouquetQueue: { id: string; sender: string; timestamp: number }[];
  activeBouquet: { id: string; sender: string; timestamp: number } | null;
}

export interface SimCommentPayload {
  username: string;
  comment: string;
  avatarUrl?: string;
  profilePictureUrl?: string;
}

export interface SimGiftPayload {
  username: string;
  giftId?: GiftId;
  giftName?: string;
  coins?: number;
  comment?: string;
  avatarUrl?: string;
  profilePictureUrl?: string;
}

export interface ConnectTikFinityPayload {
  url: string;
}

export interface ConnectDirectTikTokPayload {
  username: string;
}

export interface SimOutcomePayload {
  outcome: OutcomeType;
  username?: string;
}

export interface SetInputModePayload {
  mode: InputMode;
}

export interface TurnAckPayload {
  turnId: string;
}

export interface ClientAudioStatusPayload {
  unlocked: boolean;
}

export interface SimLikePayload {
  count: number;
  username?: string;
}

export interface SimFollowPayload {
  username?: string;
  avatarUrl?: string;
  profilePictureUrl?: string;
}

export interface SetLikeTargetPayload {
  target: number;
}

export interface TriggerChaosPayload {
  type: ChaosEventType;
}
