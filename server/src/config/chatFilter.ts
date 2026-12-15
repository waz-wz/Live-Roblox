import { commitAntiRepeatRejectOutcome } from '../services/hrdAiService.js';
import type { RejectOutcomeType } from '../types/game.js';

/** Cooldown antar komentar reguler dari username yang sama (12 detik; tidak berlaku untuk Gift) */
export const USER_COMMENT_COOLDOWN_MS = 12_000;

/** Jendela waktu deteksi komentar duplikat persis (30 detik) */
export const DUPLICATE_COMMENT_WINDOW_MS = 30_000;

/** Kapasitas maksimal antrean komentar reguler / gratis */
export const MAX_REGULAR_COMMENT_QUEUE = 15;

/** Batas usia antrean komentar reguler yang otomatis di-skip saat antrean penuh (60 detik) */
export const REGULAR_QUEUE_STALE_MS = 60_000;

/**
 * Konfigurasi Filter Chat TikTok Live — PT. Maju Mundur SCBD
 * Semua komentar bersih & non-spam langsung masuk antrean 3D (tanpa syarat kata kunci wajib).
 * Komentar sangat pendek (<= 4 karakter) atau sapaan umum di-bypass dari LLM
 * menggunakan template roasting lokal + salah satu dari 6 variasi reject anti-repeat.
 */
export const CHAT_FILTER_CONFIG = {
  /** Maksimal panjang karakter komentar yang langsung di-bypass tanpa LLM */
  shortCharLimit: 4,
  /** Awalan opsional yang dibersihkan jika penonton kebetulan menulisnya */
  optionalPrefixRegex: /^\s*saya\s+mau\s+lamar\b[\s,:;.!?~\-–—"'`]*/i,
  /** Daftar kata sapaan umum (lowercase) yang otomatis di-bypass tanpa LLM */
  greetingWords: new Set([
    'p',
    'pp',
    'ppp',
    'pppp',
    'halo',
    'hallo',
    'hai',
    'hi',
    'hello',
    'tes',
    'test',
    'testing',
    'cek',
    'check',
    'hadir',
    'absen',
    'bang',
    'bg',
    'kak',
    'ka',
    'min',
    'mimin',
    'admin',
    'pak',
    'bu',
    'hrd',
    'pagi',
    'siang',
    'sore',
    'malam',
    'malem',
    'assalamualaikum',
    'asalamualaikum',
    'salam',
    'permisi',
    'ikut',
    'ikutan',
    'antre',
    'antri',
    'masuk',
    'first',
    'pertama',
    'nyimak',
    'up',
    'wkwk',
    'wkwkwk',
    'haha',
  ]),
  shortBypassJobTitle: 'Gagal Seleksi ATS',
} as const;

export type SpamSkipReason =
  | 'empty'
  | 'no_letters'
  | 'repeated_chars'
  | 'duplicate_30s';

export interface SpamFilterCheckResult {
  isSpam: boolean;
  cleanedComment: string;
  reason?: SpamSkipReason;
}

const recentAcceptedComments = new Map<string, number>();

function pruneRecentAcceptedComments(nowMs: number): void {
  for (const [textKey, timestamp] of recentAcceptedComments.entries()) {
    if (nowMs - timestamp > DUPLICATE_COMMENT_WINDOW_MS) {
      recentAcceptedComments.delete(textKey);
    }
  }
}

export function resetSpamDedupHistory(): void {
  recentAcceptedComments.clear();
}

export function normalizeChatWhitespace(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/**
 * Mengecek apakah komentar harus di-auto-skip (silent drop):
 * 1. Kosong
 * 2. Emoji/simbol/angka spam tanpa huruf sama sekali (mis. "111111", "😂😂😂", "???")
 * 3. Karakter berulang > 5x berturut-turut (mis. "pppppp", "aaaaaa", "haloooooo")
 *    atau flood 1 karakter sama >= 5x meski diberi spasi (mis. "p p p p p p")
 * 4. Teks sama persis dalam 30 detik terakhir
 */
export function checkSpamOrDuplicateComment(
  rawComment: string,
  nowMs = Date.now()
): SpamFilterCheckResult {
  const cleanedComment = normalizeChatWhitespace(rawComment);
  if (!cleanedComment) {
    return { isSpam: true, cleanedComment: '', reason: 'empty' };
  }

  // Wajib mengandung minimal 1 huruf Unicode (menolak emoji-only spam & angka berulang "111111")
  if (!/\p{L}/u.test(cleanedComment)) {
    return { isSpam: true, cleanedComment, reason: 'no_letters' };
  }

  // Karakter sama berulang > 5x berturut-turut (6+ char identik, mis. "pppppp", "aaaaaa")
  if (/(.)\1{5,}/iu.test(cleanedComment)) {
    return { isSpam: true, cleanedComment, reason: 'repeated_chars' };
  }

  // Seluruh komentar hanya berisi 1 karakter yang diulang >= 5x (termasuk jika dipisah spasi)
  const compactAlphaNum = cleanedComment
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
  if (
    compactAlphaNum.length >= 5 &&
    /^([\p{L}\p{N}])\1+$/iu.test(compactAlphaNum)
  ) {
    return { isSpam: true, cleanedComment, reason: 'repeated_chars' };
  }

  pruneRecentAcceptedComments(nowMs);
  const dedupKey = cleanedComment.toLowerCase();
  const lastSeenAt = recentAcceptedComments.get(dedupKey);
  if (
    lastSeenAt !== undefined &&
    nowMs - lastSeenAt <= DUPLICATE_COMMENT_WINDOW_MS
  ) {
    return { isSpam: true, cleanedComment, reason: 'duplicate_30s' };
  }

  return { isSpam: false, cleanedComment };
}

export function recordAcceptedCommentForDedup(
  cleanedComment: string,
  nowMs = Date.now()
): void {
  pruneRecentAcceptedComments(nowMs);
  const dedupKey = normalizeChatWhitespace(cleanedComment).toLowerCase();
  if (dedupKey) {
    recentAcceptedComments.set(dedupKey, nowMs);
  }
}

export interface ChatKeywordFilterResult {
  /** Selalu true untuk komentar bersih agar semua komentar masuk antrean 3D */
  allowed: boolean;
  /** Komentar natural yang sudah dirapikan spasinya untuk dibacakan TTS */
  cleanedComment: string;
  /** Teks lamaran yang siap dikirim ke LLM (sudah dibersihkan jika ada awalan opsional) */
  extractedPayload: string;
  /** True jika komentar <= 4 karakter / sapaan umum sehingga bypass LLM */
  bypassLlm: boolean;
  bypassOutcome?: RejectOutcomeType;
  bypassJobTitle?: string;
  bypassHrdReply?: string;
}

function pickShortBypassRoast(
  snippet: string,
  commitHistory: boolean
): {
  outcome: RejectOutcomeType;
  hrdReply: string;
} {
  const safeSnippet = snippet.slice(0, 24);
  const outcome = commitAntiRepeatRejectOutcome(undefined, commitHistory);

  switch (outcome) {
    case 'REJECTED_GIANT_FIST':
      return {
        outcome,
        hrdReply: `Masuk ruangan HRD cuma bilang '${safeSnippet}' doang?! Rasakan tinju raksasa penolakan SCBD!`,
      };
    case 'REJECTED_CV_CRUSH':
      return {
        outcome,
        hrdReply: `Komen '${safeSnippet}' tanpa posisi dan skill? Langsung saya geprek pakai stempel GAGAL ATS!`,
      };
    case 'REJECTED_CRANE_HOOK':
      return {
        outcome,
        hrdReply: `Dikira ini grup absen RT cuma ketik '${safeSnippet}'?! Kait derek, angkut dia keluar kantor!`,
      };
    case 'REJECTED_TORNADO_SPIN':
      return {
        outcome,
        hrdReply: `Ngelamar cuma nyapa '${safeSnippet}' tanpa CV? Biar angin tornado SCBD menerbangkan kamu pulang!`,
      };
    case 'REJECTED_EJECT':
      return {
        outcome,
        hrdReply: `Niat kerja apa cuma nyapa '${safeSnippet}'? Kursi pelontar siap mengirim kamu keluar gedung SCBD!`,
      };
    case 'REJECTED_TRAPDOOR':
    default:
      return {
        outcome: 'REJECTED_TRAPDOOR',
        hrdReply: `Cuma komen '${safeSnippet}' gak tulis posisi dan gaji? Auto terjun ke lubang pengangguran!`,
      };
  }
}

export function evaluateKeywordChatFilter(
  rawComment: string,
  options: { commitRejectHistory?: boolean } = {}
): ChatKeywordFilterResult {
  const commitHistory = options.commitRejectHistory ?? true;
  const cleanedComment = normalizeChatWhitespace(rawComment);
  const strippedOptionalPrefix = cleanedComment
    .replace(CHAT_FILTER_CONFIG.optionalPrefixRegex, '')
    .trim();
  const extractedPayload = strippedOptionalPrefix || cleanedComment;

  const alphaNumCleaned = cleanedComment
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  const words = alphaNumCleaned.split(/\s+/).filter(Boolean);

  const isVeryShort =
    cleanedComment.length <= CHAT_FILTER_CONFIG.shortCharLimit ||
    (strippedOptionalPrefix.length > 0 &&
      strippedOptionalPrefix.length <= CHAT_FILTER_CONFIG.shortCharLimit &&
      CHAT_FILTER_CONFIG.optionalPrefixRegex.test(cleanedComment));

  const isOnlyGreetings =
    words.length > 0 &&
    words.every((word) => CHAT_FILTER_CONFIG.greetingWords.has(word));

  const isEmptyAfterOptionalPrefix =
    CHAT_FILTER_CONFIG.optionalPrefixRegex.test(cleanedComment) &&
    strippedOptionalPrefix.replace(/[^\p{L}\p{N}]/gu, '').length < 2;

  if (isVeryShort || isOnlyGreetings || isEmptyAfterOptionalPrefix) {
    const picked = pickShortBypassRoast(cleanedComment, commitHistory);
    return {
      allowed: true,
      cleanedComment,
      extractedPayload,
      bypassLlm: true,
      bypassOutcome: picked.outcome,
      bypassJobTitle: CHAT_FILTER_CONFIG.shortBypassJobTitle,
      bypassHrdReply: picked.hrdReply,
    };
  }

  return {
    allowed: true,
    cleanedComment,
    extractedPayload,
    bypassLlm: false,
  };
}
