import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import type { GiftActionType } from '../config/gifts.js';
import type { OutcomeType, RejectOutcomeType } from '../types/game.js';
import { containsBlockedContent } from '../utils/profanityFilter.js';

export type AiDecisionSource =
  | 'custom_llm'
  | 'gemini'
  | 'short_bypass'
  | 'local_fallback'
  | 'gift_script';

export type LlmProviderMode = 'custom_openai' | 'gemini_fallback' | 'local_only';

export interface HrdEvaluationResult {
  outcome: OutcomeType;
  job_title: string;
  hrd_reply: string;
  patience_delta: number;
  source: AiDecisionSource;
}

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

export interface LlmRuntimeConfigInput {
  baseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  model?: string;
  persist?: boolean;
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

interface StoredLlmOverride {
  baseUrl: string;
  apiKey: string;
  model: string;
}

const LLM_TIMEOUT_MS = 15000;
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_CUSTOM_MODEL = 'gpt-4o-mini';
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

const LOCAL_CONFIG_PATH = fileURLToPath(
  new URL('../../.llm-config.local.json', import.meta.url)
);

export const REJECT_OUTCOMES: readonly RejectOutcomeType[] = [
  'REJECTED_TRAPDOOR',
  'REJECTED_EJECT',
  'REJECTED_GIANT_FIST',
  'REJECTED_CV_CRUSH',
  'REJECTED_CRANE_HOOK',
  'REJECTED_TORNADO_SPIN',
  'REJECTED_UFO_ABDUCT',
  'REJECTED_BOWLING_STRIKE',
] as const;

const REJECT_OUTCOME_SET = new Set<string>(REJECT_OUTCOMES);

const VALID_OUTCOMES = new Set<OutcomeType>([
  'HIRED',
  'MAGANG_UNPAID',
  ...REJECT_OUTCOMES,
]);

/** Simpan 2 outcome reject terakhir agar tidak pernah keluar animasi reject yang sama berturut-turut */
const recentRejectOutcomes: RejectOutcomeType[] = [];

export function isRejectOutcome(outcome: string | undefined | null): outcome is RejectOutcomeType {
  return typeof outcome === 'string' && REJECT_OUTCOME_SET.has(outcome);
}

export function peekAntiRepeatRejectOutcome(): RejectOutcomeType {
  const candidates = REJECT_OUTCOMES.filter(
    (item) => !recentRejectOutcomes.includes(item)
  );
  const pool = candidates.length > 0 ? candidates : REJECT_OUTCOMES;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function commitAntiRepeatRejectOutcome(
  preferred?: RejectOutcomeType,
  recordHistory = true
): RejectOutcomeType {
  let chosen: RejectOutcomeType;
  if (
    preferred &&
    isRejectOutcome(preferred) &&
    !recentRejectOutcomes.includes(preferred)
  ) {
    chosen = preferred;
  } else {
    chosen = peekAntiRepeatRejectOutcome();
  }

  if (recordHistory) {
    recentRejectOutcomes.push(chosen);
    while (recentRejectOutcomes.length > 2) {
      recentRejectOutcomes.shift();
    }
  }
  return chosen;
}

const HRD_SYSTEM_PROMPT = `Kamu adalah Bu Gadis, HRD SCBD paling galak, nyablak, julid, tapi kocak di PT. Maju Mundur SCBD.
Nilai komentar pelamar kerja di TikTok Live pakai bahasa gaul santai Jakarta (lu/gue, skip, halu, red flag, mental tempe, ngimpi, nyengir, gas).

ATURAN WAJIB (HARUS DIPATUHI):
1. AMAN TIKTOK LIVE: Dilarang SARA, agama, politik, atau umpatan kotor. Kalau pelamar nyebut tokoh politik/negara, JANGAN jawab sopan kayak CS dan JANGAN ulangi nama tokoh/negaranya — cukup usir singkat pakai gaya galak (contoh: "Salah alamat lu, ini kantor SCBD bukan gedung politik, skip!").
2. "hrd_reply" WAJIB SUPER SINGKAT & NAMPOL: Maksimal 1-2 kalimat pendek (6-14 KATA SAJA!). Langsung hantam punchline! DILARANG ceramah, bertele-tele, atau basa-basi formal kayak "Halo", "Selamat siang", "Terima kasih", "Wah".
3. "job_title" maksimal 3 kata (contoh: "Staf Finance", "Admin Gudang", "Kaum Halu", "Tukang Rebahan").
4. KEPUTUSAN "outcome":
  - "HIRED": WAJIB pilih "HIRED" kalau pelamar SERIUS (sebut posisi kerja nyata + skill/pengalaman masuk akal + gaji wajar/UMR/nego). Tetap jawab ketus/tsundere tapi terima!
  - "MAGANG_UNPAID": Hanya jika minta magang/intern/PKL atau jujur nol pengalaman dan mau belajar sopan.
  - TOLAK jika bercanda, halu, gaji gak ngotak, minta jadi CEO/rebahan, atau cuma nyapa tanpa lamaran — pilih outcome reject yang disarankan di prompt user dari 6 opsi ini:
    "REJECTED_TRAPDOOR" | "REJECTED_EJECT" | "REJECTED_GIANT_FIST" | "REJECTED_CV_CRUSH" | "REJECTED_CRANE_HOOK" | "REJECTED_TORNADO_SPIN" | "REJECTED_UFO_ABDUCT" | "REJECTED_BOWLING_STRIKE"
5. Gift: "MAWAR" cuma skip antrean (bukan auto-lolos, tetap nilai serius/halunya). "KOPI" bikin mood HRD naik.
6. "patience_delta": angka bulat -20 sampai +15 (+5 s/d +15 jika HIRED/serius, -20 s/d -5 jika halu/bercanda).

GAYA BICARA LISAN AGAR TTS SUARA BU HRD EKSPRESIF (WAJIB):
- Buka kalimat dengan interjeksi pendek alami secara bervariasi (contoh: "Hah?!", "Dih...", "Bentar, bentar.", "Serius lo?!", "Astaga...", "Woy!"). Jangan selalu buka yang sama di setiap jawaban.
- Pakai jeda koma pendek, "..." untuk jeda sinis/mengejek, dan "?!" untuk kalimat nyolot agar intonasi suara naik-turun alami di Edge-TTS GadisNeural.
- TULIS UTUH seperti orang bicara langsung. DILARANG menulis singkatan chat: "yg", "tp", "dgn", "jt", "rb", "gak", "ga", "klo". Contoh: tulis "yang" bukan "yg", "tidak" bukan "gak", "kalau" bukan "klo", "juta" bukan "jt", "ribu" bukan "rb".
- Hindari kata sopan formal. Tetap galak, nyelekit, langsung ke punchline.

CONTOH GAYA & PANJANG JAWABAN YANG BENAR:
- Halu: {"outcome":"REJECTED_EJECT","job_title":"Pemimpi Gaji Halu","hrd_reply":"Woy! Gaji 50 juta modal rebahan? Halu lo ketinggian, keluar sana!","patience_delta":-15}
- Nyapa doang: {"outcome":"REJECTED_TRAPDOOR","job_title":"Nyasar Pos Satpam","hrd_reply":"Hah?! Masuk SCBD cuma bilang halo doang? Dikira pos ronda, skip!","patience_delta":-12}
- Serius: {"outcome":"HIRED","job_title":"Staf Admin","hrd_reply":"Hmm... lumayan waras CV lu. Yaudah gas masuk kubikel, awas nangis!","patience_delta":10}
- Sinis: {"outcome":"MAGANG_UNPAID","job_title":"Magang Unpaid","hrd_reply":"Astaga... mau magang cari pengalaman? Masuk pojok magang unpaid dulu, mentalnya ditempa!","patience_delta":2}

Balas HANYA JSON murni tanpa teks tambahan atau markdown:
{"outcome":"HIRED","job_title":"...","hrd_reply":"...","patience_delta":8}
WAJIB PATUH: Field "hrd_reply" MAKSIMAL 12 KATA SAJA! Pakai bahasa gaul lu/gue yang galak & nyelekit. HARAM pakai kata "Halo", "Terima kasih", "Sayangnya", atau bahasa sopan!`;

let runtimeOverride: StoredLlmOverride | null = loadStoredOverrideFromDisk();
const unsupportedResponseFormatCache = new Set<string>();
const configChangeListeners: Array<() => void> = [];

let cachedGenAiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function loadStoredOverrideFromDisk(): StoredLlmOverride | null {
  try {
    if (!fs.existsSync(LOCAL_CONFIG_PATH)) {
      return null;
    }
    const raw = fs.readFileSync(LOCAL_CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoredLlmOverride>;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const baseUrl = typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim() : '';
    const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
    const model = typeof parsed.model === 'string' ? parsed.model.trim() : '';
    if (!baseUrl && !apiKey && !model) {
      return null;
    }
    return { baseUrl, apiKey, model };
  } catch {
    return null;
  }
}

function saveStoredOverrideToDisk(cfg: StoredLlmOverride | null): void {
  try {
    if (!cfg || (!cfg.baseUrl && !cfg.apiKey && !cfg.model)) {
      if (fs.existsSync(LOCAL_CONFIG_PATH)) {
        fs.unlinkSync(LOCAL_CONFIG_PATH);
      }
      return;
    }
    fs.writeFileSync(LOCAL_CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
  } catch (err) {
    console.warn(
      '[HRD-AI] Gagal menyimpan .llm-config.local.json (tetap aktif di memori):',
      err instanceof Error ? err.message : String(err)
    );
  }
}

export function onLlmConfigChanged(listener: () => void): void {
  configChangeListeners.push(listener);
}

/**
 * Auto-Normalize segala format Base URL menjadi endpoint `/chat/completions` yang valid.
 * Contoh:
 * - `https://api.example.com/v1` -> `https://api.example.com/v1/chat/completions`
 * - `https://api.example.com/v1/` -> `https://api.example.com/v1/chat/completions`
 * - `https://api.example.com/v1/chat/completions` -> `https://api.example.com/v1/chat/completions`
 * - `https://api.example.com` -> `https://api.example.com/v1/chat/completions`
 * - `localhost:11434/v1` -> `http://localhost:11434/v1/chat/completions`
 */
export function normalizeChatCompletionsUrl(rawBaseUrl: string): string {
  const cleaned = (rawBaseUrl ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
  if (!cleaned) {
    return '';
  }

  let withProtocol = cleaned;
  if (!/^https?:\/\//i.test(withProtocol)) {
    const isLocalHost =
      /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
        withProtocol
      );
    withProtocol = `${isLocalHost ? 'http' : 'https'}://${withProtocol}`;
  }

  const parsed = new URL(withProtocol);
  const trimmedPath = parsed.pathname.replace(/\/+$/, '');
  const lowerPath = trimmedPath.toLowerCase();

  if (lowerPath.endsWith('/chat/completions')) {
    parsed.pathname = trimmedPath;
  } else if (lowerPath.endsWith('/chat')) {
    parsed.pathname = `${trimmedPath}/completions`;
  } else if (trimmedPath === '') {
    parsed.pathname = '/v1/chat/completions';
  } else {
    parsed.pathname = `${trimmedPath}/chat/completions`;
  }

  return parsed.toString();
}

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

interface ResolvedEffectiveLlmConfig {
  providerMode: LlmProviderMode;
  baseUrl: string;
  normalizedEndpoint: string;
  apiKey: string;
  model: string;
  geminiApiKey: string;
  geminiModel: string;
  source: 'runtime_override' | 'env';
}

function resolveEffectiveLlmConfig(): ResolvedEffectiveLlmConfig {
  const envBaseUrl = (process.env.LLM_BASE_URL ?? '').trim();
  const envApiKey = (process.env.LLM_API_KEY ?? '').trim();
  const envModel = (process.env.LLM_MODEL ?? '').trim();
  const geminiApiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  const geminiModel = (process.env.GEMINI_MODEL ?? '').trim() || DEFAULT_GEMINI_MODEL;

  const hasOverride = Boolean(
    runtimeOverride &&
      (runtimeOverride.baseUrl || runtimeOverride.apiKey || runtimeOverride.model)
  );

  const rawBaseUrl = hasOverride ? runtimeOverride!.baseUrl : envBaseUrl;
  const apiKey = hasOverride ? runtimeOverride!.apiKey : envApiKey;
  const rawModel = hasOverride ? runtimeOverride!.model : envModel;

  const useCustomOpenAi = Boolean(rawBaseUrl || apiKey);
  const effectiveBaseUrl = useCustomOpenAi
    ? rawBaseUrl || DEFAULT_OPENAI_BASE_URL
    : '';

  let normalizedEndpoint = '';
  if (effectiveBaseUrl) {
    try {
      normalizedEndpoint = normalizeChatCompletionsUrl(effectiveBaseUrl);
    } catch {
      normalizedEndpoint = '';
    }
  }

  let providerMode: LlmProviderMode = 'local_only';
  if (useCustomOpenAi && normalizedEndpoint) {
    providerMode = 'custom_openai';
  } else if (geminiApiKey) {
    providerMode = 'gemini_fallback';
  }

  const effectiveModel =
    providerMode === 'custom_openai'
      ? rawModel || envModel || DEFAULT_CUSTOM_MODEL
      : providerMode === 'gemini_fallback'
        ? geminiModel
        : rawModel || envModel || DEFAULT_CUSTOM_MODEL;

  return {
    providerMode,
    baseUrl: rawBaseUrl,
    normalizedEndpoint,
    apiKey,
    model: effectiveModel,
    geminiApiKey,
    geminiModel,
    source: hasOverride ? 'runtime_override' : 'env',
  };
}

export function getPublicLlmConfig(): LlmConfigPublicState {
  const cfg = resolveEffectiveLlmConfig();
  return {
    providerMode: cfg.providerMode,
    baseUrl: cfg.baseUrl,
    normalizedEndpoint: cfg.normalizedEndpoint,
    model: cfg.model,
    hasApiKey: Boolean(cfg.apiKey),
    apiKeyMasked: maskApiKey(cfg.apiKey),
    hasGeminiFallbackKey: Boolean(cfg.geminiApiKey),
    geminiModel: cfg.geminiModel,
    source: cfg.source,
  };
}

export function updateRuntimeLlmConfig(
  input: LlmRuntimeConfigInput
): LlmConfigPublicState {
  const current = resolveEffectiveLlmConfig();

  const nextBaseUrl =
    typeof input.baseUrl === 'string' ? input.baseUrl.trim() : current.baseUrl;
  const nextModel =
    typeof input.model === 'string' ? input.model.trim() : current.model;

  let nextApiKey = current.apiKey;
  if (input.clearApiKey) {
    nextApiKey = '';
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
    nextApiKey = input.apiKey.trim();
  }

  if (nextBaseUrl) {
    // Validasi format URL di awal agar error langsung tertangkap di UI jika benar-benar rusak
    normalizeChatCompletionsUrl(nextBaseUrl);
  }

  if (!nextBaseUrl && !nextApiKey && !nextModel) {
    runtimeOverride = null;
  } else {
    runtimeOverride = {
      baseUrl: nextBaseUrl,
      apiKey: nextApiKey,
      model: nextModel,
    };
  }

  if (input.persist !== false) {
    saveStoredOverrideToDisk(runtimeOverride);
  }

  for (const listener of configChangeListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }

  return getPublicLlmConfig();
}

function getGenAiClient(apiKey: string): GoogleGenAI | null {
  if (!apiKey) return null;
  if (!cachedGenAiClient || cachedGeminiKey !== apiKey) {
    cachedGenAiClient = new GoogleGenAI({ apiKey });
    cachedGeminiKey = apiKey;
  }
  return cachedGenAiClient;
}

function clampWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return words.join(' ');
  }
  return words.slice(0, maxWords).join(' ');
}

/**
 * Ekstraktor & Parser JSON kebal format aneh:
 * - Menghapus blok `<think>...</think>` dari model reasoning (DeepSeek-R1, QwQ, Qwen3)
 * - Menghapus markdown code fence ```json ... ```
 * - Mengekstrak blok `{ ... }` seimbang pertama (aman terhadap kurung kurawal di dalam string)
 * - Membersihkan trailing comma sebelum `}` / `]`
 */
export function parseResilientHrdJson(
  rawText: string
): Partial<HrdEvaluationResult> {
  let cleaned = rawText.trim();

  // 1. Buang blok reasoning <think>...</think>
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const closingThinkIdx = cleaned.toLowerCase().lastIndexOf('</think>');
  if (closingThinkIdx !== -1) {
    cleaned = cleaned.slice(closingThinkIdx + '</think>'.length).trim();
  }

  // 2. Buang markdown code fence ```json ... ```
  cleaned = cleaned
    .replace(/^```(?:json|javascript|js|ts)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // 3. Coba JSON.parse langsung
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Partial<HrdEvaluationResult>;
    }
  } catch {
    // lanjut ke ekstraksi blok { ... } pertama
  }

  // 4. Scan blok `{ ... }` pertama dengan memperhatikan string & escape
  const firstBrace = cleaned.indexOf('{');
  if (firstBrace === -1) {
    throw new Error('Tidak ditemukan blok JSON { ... } pada respons LLM');
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  let endBrace = -1;

  for (let i = firstBrace; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        endBrace = i;
        break;
      }
    }
  }

  const candidate =
    endBrace !== -1
      ? cleaned.slice(firstBrace, endBrace + 1)
      : cleaned.slice(firstBrace);

  try {
    return JSON.parse(candidate) as Partial<HrdEvaluationResult>;
  } catch {
    const withoutTrailingCommas = candidate.replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(withoutTrailingCommas) as Partial<HrdEvaluationResult>;
  }
}

class LlmHttpError extends Error {
  public readonly status: number;
  public readonly responseBody: string;

  constructor(status: number, responseBody: string) {
    super(`HTTP ${status}: ${responseBody.slice(0, 220)}`);
    this.status = status;
    this.responseBody = responseBody;
  }
}

interface OpenAiChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?:
        | string
        | Array<{
            type?: string;
            text?: string;
          }>;
    };
  }>;
}

async function fetchOpenAiChatCompletionOnce(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  useJsonResponseFormat: boolean;
  timeoutMs?: number;
}): Promise<string> {
  const controller = new AbortController();
  const timeoutMs = params.timeoutMs ?? LLM_TIMEOUT_MS;
  const timer = setTimeout(() => {
    controller.abort(new Error(`LLM timeout (${timeoutMs}ms)`));
  }, timeoutMs);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (params.apiKey) {
      headers.Authorization = `Bearer ${params.apiKey}`;
    }

    const body: Record<string, unknown> = {
      model: params.model,
      messages: [
        {
          role: 'user',
          content: `${params.systemPrompt}

    === DATA PELAMAR ===
    ${params.userPrompt}

    ATURAN MUTLAK (WAJIB PATUH 100%):
    - HARAM pakai kata "Halo", "Hai", "Terima kasih", "Kami", "Anda", "Sayangnya", atau nyebut nama/username pelamar!
    - WAJIB pakai bahasa tongkrongan santai "lo" dan "gua", galak, nyelekit, langsung ke punchline.
    - Field "hrd_reply" WAJIB 1 kalimat utuh, MAKSIMAL 12 KATA (singkat banget biar gak kepotong).
    - Contoh bener: "Gaji 50 juta buat seduh kopi? Lo waras gak sih, keluar sana!"
    - Balas HANYA JSON murni tanpa teks lain.`,
        },
      ],
      temperature: 0.9,
      max_tokens: 1200,
      stream: false,
    };

    if (params.useJsonResponseFormat) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(params.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new LlmHttpError(res.status, errText || res.statusText);
    }

    const rawBody = (await res.text()).trim();
    let data: OpenAiChatCompletionResponse | null = null;

    try {
      data = JSON.parse(rawBody) as OpenAiChatCompletionResponse;
    } catch {
      // Fallback 1: kalau proxy tetap maksa kirim format SSE (data: {...})
      if (rawBody.includes('data:')) {
        const sseText = rawBody
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.startsWith('data:') && !line.includes('[DONE]'))
          .map((line) => {
            try {
              const chunk = JSON.parse(line.slice(5).trim());
              return (
                chunk?.choices?.[0]?.delta?.content ??
                chunk?.choices?.[0]?.message?.content ??
                ''
              );
            } catch {
              return '';
            }
          })
          .join('')
          .trim();
        if (sseText) return sseText;
      }

      // Fallback 2: ambil objek JSON { ... } pertama, buang sampah/JSON dobel di belakang
      const firstBrace = rawBody.indexOf('{');
      if (firstBrace !== -1) {
        let depth = 0;
        let inStr = false;
        let esc = false;
        for (let i = firstBrace; i < rawBody.length; i += 1) {
          const ch = rawBody[i];
          if (inStr) {
            if (esc) esc = false;
            else if (ch === '\\') esc = true;
            else if (ch === '"') inStr = false;
            continue;
          }
          if (ch === '"') inStr = true;
          else if (ch === '{') depth += 1;
          else if (ch === '}') {
            depth -= 1;
            if (depth === 0) {
              data = JSON.parse(
                rawBody.slice(firstBrace, i + 1)
              ) as OpenAiChatCompletionResponse;
              break;
            }
          }
        }
      }
    }

    if (!data) {
      throw new Error(`Respons LLM bukan JSON valid: ${rawBody.slice(0, 140)}`);
    }

    const rawContent = data?.choices?.[0]?.message?.content;

    if (typeof rawContent === 'string' && rawContent.trim()) {
      return rawContent.trim();
    }

    if (Array.isArray(rawContent)) {
      const joined = rawContent
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('\n')
        .trim();
      if (joined) {
        return joined;
      }
    }

    throw new Error('Respons chat/completions kosong (choices[0].message.content tidak ada)');
  } finally {
    clearTimeout(timer);
  }
}

async function callCustomOpenAiEndpoint(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const formatCacheKey = `${params.endpoint}::${params.model}`;
  const shouldSendResponseFormat = !unsupportedResponseFormatCache.has(formatCacheKey);

  try {
    return await fetchOpenAiChatCompletionOnce({
      ...params,
      useJsonResponseFormat: shouldSendResponseFormat,
      timeoutMs: LLM_TIMEOUT_MS,
    });
  } catch (err) {
    // Jika endpoint menolak response_format: { type: 'json_object' } (HTTP 400 / 422),
    // otomatis ulangi request tanpa response_format & hafalkan agar request berikutnya langsung cepat.
    if (
      shouldSendResponseFormat &&
      err instanceof LlmHttpError &&
      (err.status === 400 || err.status === 422)
    ) {
      unsupportedResponseFormatCache.add(formatCacheKey);
      console.info(
        `[HRD-AI] Endpoint menolak response_format JSON (HTTP ${err.status}), retry otomatis tanpa response_format...`
      );
      return await fetchOpenAiChatCompletionOnce({
        ...params,
        useJsonResponseFormat: false,
        timeoutMs: LLM_TIMEOUT_MS,
      });
    }
    throw err;
  }
}

const REAL_JOB_ROLE_REGEX =
  /\b(admin|administrasi|staf|staff|akuntan|akuntansi|accounting|finance|keuangan|pajak|tax|auditor|hr|hrd|rekrutmen|recruiter|marketing|pemasaran|sales|digital\s*marketing|sosmed|social\s*media|content|creator|editor|video|videografer|fotografer|desain|designer|grafis|ui|ux|programmer|developer|frontend|front-end|backend|back-end|fullstack|full-stack|software|engineer|it\s*support|teknisi|data\s*analyst|analis|gudang|warehouse|logistik|purchasing|procurement|operasional|operations|operator|produksi|qc|quality\s*control|customer\s*service|\bcs\b|resepsionis|kasir|barista|driver|supir|sopir|kurir|security|satpam|legal|sekretaris|copywriter|seo|teller|perawat|apoteker|guru|tutor)\b/i;

const REAL_SKILL_OR_EXP_REGEX =
  /\b(pengalaman|\d+\s*(tahun|thn|bulan|bln)|lulusan|\bs1\b|\bd3\b|\bd4\b|\bsmk\b|\bsma\b|sarjana|excel|pivot|vlookup|word|powerpoint|office|sap|accurate|jurnal|pajak|brevet|canva|figma|photoshop|illustrator|premiere|after\s*effects|capcut|coding|javascript|typescript|react|python|golang|java|php|laravel|nodejs|sql|mysql|postgres|jaringan|mikrotik|komunikasi|teliti|disiplin|siap\s*kerja|siap\s*lembur|shift|target|kpi|portofolio|sertifikat|toefl|ielts|inggris|mandarin|sim\s*[abc])\b/i;

const HALU_OR_JOKING_REGEX =
  /\b(ceo|komisaris|presiden|menteri|direktur\s*utama|pemilik\s*kantor|owner|sultan|rebahan|tidur|males|malas|gaji\s*buta|gabut|nyantai|santai\s*aja|tanpa\s*kerja|gak\s*ngapa|korupsi|nyolong|ngelawak|jodoh|cari\s*pacar|nikah|mabar|push\s*rank|scroll\s*tiktok|milliard|miliar|milyar|triliun|ratusan\s*juta|sehari\s*sejuta|100\s*(jt|juta)|200\s*(jt|juta)|500\s*(jt|juta)|[5-9]\d\s*(jt|juta)|\d{3,}\s*(jt|juta)|wkwk|haha|hehe|hihi)\b/i;

const INTERN_INTENT_REGEX =
  /\b(magang|intern|internship|pkl|praktek\s*kerja)\b/i;

function rejectReplyForOutcome(outcome: RejectOutcomeType, jobTitleHint?: string): {
  job_title: string;
  hrd_reply: string;
} {
  switch (outcome) {
    case 'REJECTED_GIANT_FIST':
      return {
        job_title: jobTitleHint || 'Korban Tinju HRD',
        hrd_reply:
          'Hah?! Lamaran macam apa ini... bikin tensi HRD naik! Rasakan tinju raksasa penolakan SCBD!',
      };
    case 'REJECTED_CV_CRUSH':
      return {
        job_title: jobTitleHint || 'Digeprek Map CV',
        hrd_reply:
          'Dih... isi CV ngawur begini cuma layak digeprek! Stempel raksasa GAGAL ATS, minggir!',
      };
    case 'REJECTED_CRANE_HOOK':
      return {
        job_title: jobTitleHint || 'Diangkut Derek',
        hrd_reply:
          'Serius lo?! Ngelamar kerja kok bercanda... Kait derek proyek SCBD, angkut pelamar ini keluar!',
      };
    case 'REJECTED_TORNADO_SPIN':
      return {
        job_title: jobTitleHint || 'Tersapu Tornado',
        hrd_reply:
          'Bentar, bentar... jawaban kamu muter-muter tidak jelas! Sekalian saya putar pakai angin tornado keluar gedung!',
      };
    case 'REJECTED_UFO_ABDUCT':
      return {
        job_title: jobTitleHint || 'Dikaburkan UFO',
        hrd_reply:
          'Astaga... lo kira ini film alien?! Halu lo ketinggian buat SCBD, UFO tarik keluar orbit!',
      };
    case 'REJECTED_BOWLING_STRIKE':
      return {
        job_title: jobTitleHint || 'Dilempar Bowling',
        hrd_reply:
          'Woy! Komentar lo tidak ngerti aturan SCBD?! Bowling strike kantor tendang lo pulang!',
      };
    case 'REJECTED_EJECT':
      return {
        job_title: jobTitleHint || 'Pemimpi Gaji Halu',
        hrd_reply:
          'Serius lo?! Ekspektasi setinggi langit tapi skill nol besar... Kursi pelontar siap kirim kamu keluar atap SCBD!',
      };
    case 'REJECTED_TRAPDOOR':
    default:
      return {
        job_title: jobTitleHint || 'Alumni Pintu Bawah',
        hrd_reply:
          'Hah?! Melamar di SCBD modal bercanda doang? Silakan terjun bebas lewat pintu lubang pengangguran!',
      };
  }
}

export function generateLocalFallback(
  _username: string,
  comment: string,
  giftAction?: GiftActionType,
  recordHistory = true,
  kindHrdBuff = false
): HrdEvaluationResult {
  const lower = comment.toLowerCase();
  const wordCount = comment.trim().split(/\s+/).filter(Boolean).length;
  const isHaluOrJoke = HALU_OR_JOKING_REGEX.test(lower);
  const hasRealRole = REAL_JOB_ROLE_REGEX.test(lower);
  const hasRealSkill = REAL_SKILL_OR_EXP_REGEX.test(lower);
  const wantsIntern = INTERN_INTENT_REGEX.test(lower);

  // 0. Buff Hujan Bonus SCBD aktif: peluang HIRED jauh lebih tinggi kecuali pelamar trolling/halu parah
  if (kindHrdBuff && !isHaluOrJoke && wordCount >= 2 && !wantsIntern) {
    const bonusHires = [
      {
        job_title: 'Anak Hoki Bonus',
        hrd_reply:
          'Woy! Bonus gua baru cair... hoki lo gua terima! Masuk kubikel sana!',
      },
      {
        job_title: 'Staf Berkah Bonus',
        hrd_reply:
          'Dih... lagi cair bonus gua, tumben gua baik. Yaudah gas kerja lo!',
      },
      {
        job_title: 'Lolos Jalur Hoki',
        hrd_reply:
          'Astaga... mood gua lagi bagus habis bonusan, yaudah lo keterima di kubikel!',
      },
    ];
    const pick = bonusHires[Math.floor(Math.random() * bonusHires.length)];
    return {
      outcome: 'HIRED',
      job_title: pick.job_title,
      hrd_reply: pick.hrd_reply,
      patience_delta: 12,
      source: 'local_fallback',
    };
  }

  // 1. Pelamar eksplisit melamar magang / PKL secara wajar -> MAGANG_UNPAID
  if (wantsIntern && !isHaluOrJoke) {
    return {
      outcome: 'MAGANG_UNPAID',
      job_title: 'Magang Unpaid SCBD',
      hrd_reply:
        'Hah?! Mau magang cari pengalaman kan? Masuk pojok magang unpaid dulu ya, mentalnya ditempa di sana!',
      patience_delta: 2,
      source: 'local_fallback',
    };
  }

  // 2. Komentar SERIUS / niat melamar sungguhan (posisi nyata + skill/pengalaman masuk akal, bukan halu/bercanda) -> HIRED!
  const isSeriousApplication =
    !isHaluOrJoke &&
    wordCount >= 4 &&
    ((hasRealRole && hasRealSkill) ||
      (hasRealRole && wordCount >= 6) ||
      (hasRealSkill && /\b(gaji|umr|ump|\d+\s*(jt|juta))\b/i.test(lower)));

  if (isSeriousApplication || (giftAction === 'KOPI' && !isHaluOrJoke)) {
    const seriousHires = [
      {
        job_title: 'Staf Korporat SCBD',
        hrd_reply:
          'Hmm... tumben ada pelamar yang waras dan niat kerja. Oke kamu saya terima, ambil lanyard hijau di belakang!',
      },
      {
        job_title: 'Spesialis Andalan HRD',
        hrd_reply:
          'Bentar... meski muka kamu kelihatan tegang, pengalamanmu masuk standar SCBD. Selamat, kamu lolos dan langsung duduk di kubikel!',
      },
      {
        job_title: 'Karyawan Lolos ATS',
        hrd_reply:
          'Serius lo?! Nah gitu dong nulis lamaran jelas posisi dan skillnya! Kamu resmi diterima, siap-siap kejar KPI ya!',
      },
    ];
    const pick = seriousHires[Math.floor(Math.random() * seriousHires.length)];
    return {
      outcome: 'HIRED',
      job_title: pick.job_title,
      hrd_reply: pick.hrd_reply,
      patience_delta: giftAction === 'KOPI' ? 15 : 10,
      source: 'local_fallback',
    };
  }

  // 3. Komentar bercanda / halu / nyeleneh / gaji gak ngotak / tidak jelas -> 6 Variasi Reject (Anti-Repeat)
  const rejectOutcome = commitAntiRepeatRejectOutcome(undefined, recordHistory);
  const hint = isHaluOrJoke ? 'Pelamar Halu SCBD' : undefined;
  const rejected = rejectReplyForOutcome(rejectOutcome, hint);

  return {
    outcome: rejectOutcome,
    job_title: rejected.job_title,
    hrd_reply: rejected.hrd_reply,
    patience_delta: isHaluOrJoke ? -14 : -9,
    source: 'local_fallback',
  };
}

function finalizeParsedEvaluation(params: {
  parsed: Partial<HrdEvaluationResult>;
  suggestedReject: RejectOutcomeType;
  source: AiDecisionSource;
  username: string;
  comment: string;
  giftAction?: GiftActionType;
  recordHistory: boolean;
  kindHrdBuff?: boolean;
}): HrdEvaluationResult {
  const { parsed, suggestedReject, source, recordHistory } = params;

  let outcome: OutcomeType =
    parsed.outcome && VALID_OUTCOMES.has(parsed.outcome)
      ? parsed.outcome
      : suggestedReject;

  // Jaminan anti-repeat: jika hasil LLM adalah salah satu dari 6 reject,
  // pastikan tidak menabrak 2 reject terakhir dan catat ke riwayat anti-repeat!
  if (isRejectOutcome(outcome)) {
    outcome = commitAntiRepeatRejectOutcome(outcome, recordHistory);
  }

  const jobTitle = clampWords(
    typeof parsed.job_title === 'string' && parsed.job_title.trim()
      ? parsed.job_title
      : outcome === 'HIRED'
        ? 'Staf Baru SCBD'
        : 'Kandidat Gagal ATS',
    3
  );

  const rawReply =
    typeof parsed.hrd_reply === 'string' && parsed.hrd_reply.trim()
      ? parsed.hrd_reply
      : outcome === 'HIRED'
        ? 'Hmm... tumben lamaranmu masuk akal buat standar SCBD. Oke kamu saya terima di kubikel!'
        : 'Hah?! Lamaranmu kebanyakan bercanda buat standar SCBD, langsung ditolak!';

  if (containsBlockedContent(rawReply) || containsBlockedContent(jobTitle)) {
    return generateLocalFallback(
      params.username,
      params.comment,
      params.giftAction,
      recordHistory,
      Boolean(params.kindHrdBuff)
    );
  }

  const hrdReply = clampWords(rawReply, 22);
  const patienceDelta =
    typeof parsed.patience_delta === 'number' && Number.isFinite(parsed.patience_delta)
      ? Math.max(-25, Math.min(20, Math.round(parsed.patience_delta)))
      : outcome === 'HIRED'
        ? 8
        : -8;

  return {
    outcome,
    job_title: jobTitle,
    hrd_reply: hrdReply,
    patience_delta: patienceDelta,
    source,
  };
}

function buildUserEvaluationPrompt(params: {
  username: string;
  comment: string;
  giftAction?: GiftActionType;
  hrdPatience: number;
  suggestedReject: RejectOutcomeType;
  kindHrdBuff?: boolean;
}): string {
  const giftNote =
    params.giftAction === 'MAWAR'
      ? 'Pelamar memakai Gift VIP MAWAR untuk skip antrean (tetap nilai objektif: jika serius -> HIRED, jika bercanda/halu -> tolak).'
      : params.giftAction
        ? `Pelamar juga mengirim gift kategori ${params.giftAction}.`
        : 'Pelamar masuk lewat jalur komentar reguler.';

  const bonusBuffNote = params.kindHrdBuff
    ? 'BUFF HUJAN BONUS AKTIF: Bonus SCBD Bu HRD baru aja cair! Bu HRD lagi agak baik/tsundere — peluang "HIRED" JAUH LEBIH TINGGI! Selama pelamar gak trolling parah / gak minta gaji halu miliaran, PILIH "HIRED" pakai gaya tsundere santai "lo/gua" singkat maks 12 kata tanpa sebut username.'
    : '';

  return [
    `Komentar / alasan melamar: "${params.comment}"`,
    `Konteks tambahan: ${giftNote} Kesabaran HRD saat ini: ${params.hrdPatience}%.`,
    ...(bonusBuffNote ? [bonusBuffNote] : []),
    `Kode variasi reject giliran ini (WAJIB pakai kode ini JIKA pelamar ditolak): "${params.suggestedReject}".`,
    params.kindHrdBuff
      ? `Ingat: Karena BUFF HUJAN BONUS aktif, utamakan pilih "HIRED" (gaya tsundere "lo/gua" maks 12 kata) kecuali pelamar benar-benar trolling parah (baru pilih "${params.suggestedReject}").`
      : `Ingat: Jika komentar serius (ada posisi kerja nyata, skill/pengalaman masuk akal, gaji wajar) WAJIB pilih "HIRED" (komentar sinis SCBD dulu lalu terima). Jika bercanda/halu/gaji gak ngotak/asal-asalan pilih "${params.suggestedReject}".`,
    'Balas HANYA JSON objek valid: {"outcome": "...", "job_title": "...", "hrd_reply": "...", "patience_delta": 0}',
  ].join('\n');
}

async function evaluateViaGeminiFallback(params: {
  apiKey: string;
  model: string;
  userPrompt: string;
}): Promise<Partial<HrdEvaluationResult>> {
  const client = getGenAiClient(params.apiKey);
  if (!client) {
    throw new Error('GEMINI_API_KEY kosong');
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Gemini request timeout (${LLM_TIMEOUT_MS}ms)`)),
        LLM_TIMEOUT_MS
      );
    });

    const apiPromise = client.models.generateContent({
      model: params.model,
      contents: params.userPrompt,
      config: {
        systemInstruction: HRD_SYSTEM_PROMPT,
        temperature: 0.85,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            outcome: {
              type: Type.STRING,
              enum: ['HIRED', 'MAGANG_UNPAID', ...REJECT_OUTCOMES],
            },
            job_title: { type: Type.STRING },
            hrd_reply: { type: Type.STRING },
            patience_delta: { type: Type.INTEGER },
          },
          required: ['outcome', 'job_title', 'hrd_reply', 'patience_delta'],
        },
      },
    });

    const response = await Promise.race([apiPromise, timeoutPromise]);
    const rawText = response.text?.trim();
    if (!rawText) {
      throw new Error('Empty JSON response from Gemini');
    }
    return parseResilientHrdJson(rawText);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function evaluateApplicantWithAi(params: {
  username: string;
  comment: string;
  giftAction?: GiftActionType;
  hrdPatience: number;
  kindHrdBuff?: boolean;
}): Promise<HrdEvaluationResult> {
  const cfg = resolveEffectiveLlmConfig();
  if (cfg.providerMode === 'local_only') {
    return generateLocalFallback(
      params.username,
      params.comment,
      params.giftAction,
      true,
      Boolean(params.kindHrdBuff)
    );
  }

  const suggestedReject = peekAntiRepeatRejectOutcome();
  const userPrompt = buildUserEvaluationPrompt({
    username: params.username,
    comment: params.comment,
    giftAction: params.giftAction,
    hrdPatience: params.hrdPatience,
    suggestedReject,
    kindHrdBuff: params.kindHrdBuff,
  });

  try {
    if (cfg.providerMode === 'custom_openai') {
      const rawContent = await callCustomOpenAiEndpoint({
        endpoint: cfg.normalizedEndpoint,
        apiKey: cfg.apiKey,
        model: cfg.model,
        systemPrompt: HRD_SYSTEM_PROMPT,
        userPrompt,
      });
      const parsed = parseResilientHrdJson(rawContent);
      return finalizeParsedEvaluation({
        parsed,
        suggestedReject,
        source: 'custom_llm',
        username: params.username,
        comment: params.comment,
        giftAction: params.giftAction,
        recordHistory: true,
        kindHrdBuff: params.kindHrdBuff,
      });
    }

    // Legacy Gemini SDK fallback jika user hanya mengisi GEMINI_API_KEY lama
    const parsed = await evaluateViaGeminiFallback({
      apiKey: cfg.geminiApiKey,
      model: cfg.geminiModel,
      userPrompt,
    });
    return finalizeParsedEvaluation({
      parsed,
      suggestedReject,
      source: 'gemini',
      username: params.username,
      comment: params.comment,
      giftAction: params.giftAction,
      recordHistory: true,
      kindHrdBuff: params.kindHrdBuff,
    });
  } catch (err) {
    console.warn(
      `[HRD-AI] Fallback mulus ke generator lokal (${cfg.providerMode}):`,
      err instanceof Error ? err.message : String(err)
    );
    return generateLocalFallback(
      params.username,
      params.comment,
      params.giftAction,
      true,
      Boolean(params.kindHrdBuff)
    );
  }
}

export async function testLlmConnection(override?: {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}): Promise<LlmTestResponse> {
  const current = resolveEffectiveLlmConfig();
  const rawBaseUrl =
    typeof override?.baseUrl === 'string' ? override.baseUrl.trim() : current.baseUrl;
  const apiKey =
    typeof override?.apiKey === 'string' && override.apiKey.trim().length > 0
      ? override.apiKey.trim()
      : current.apiKey;
  const rawModel =
    typeof override?.model === 'string' && override.model.trim().length > 0
      ? override.model.trim()
      : current.model;

  const startedAt = Date.now();
  const sampleComment =
    'Saya melamar posisi Staf Accounting, pengalaman 2 tahun Excel & pajak, ekspektasi gaji 6 juta';
  const suggestedReject = peekAntiRepeatRejectOutcome();
  const userPrompt = buildUserEvaluationPrompt({
    username: 'tes_kandidat',
    comment: sampleComment,
    hrdPatience: 85,
    suggestedReject,
  });

  if (rawBaseUrl || apiKey) {
    let endpoint = '';
    try {
      endpoint = normalizeChatCompletionsUrl(rawBaseUrl || DEFAULT_OPENAI_BASE_URL);
    } catch (err) {
      return {
        ok: false,
        provider: 'custom_openai',
        model: rawModel || DEFAULT_CUSTOM_MODEL,
        latencyMs: Date.now() - startedAt,
        message: `Format Base URL tidak valid: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    const modelToUse = rawModel || DEFAULT_CUSTOM_MODEL;
    try {
      const rawContent = await callCustomOpenAiEndpoint({
        endpoint,
        apiKey,
        model: modelToUse,
        systemPrompt: HRD_SYSTEM_PROMPT,
        userPrompt,
      });
      const parsed = parseResilientHrdJson(rawContent);
      const evaluated = finalizeParsedEvaluation({
        parsed,
        suggestedReject,
        source: 'custom_llm',
        username: 'tes_kandidat',
        comment: sampleComment,
        recordHistory: false,
      });
      const latencyMs = Date.now() - startedAt;
      return {
        ok: true,
        provider: 'custom_openai',
        endpoint,
        model: modelToUse,
        latencyMs,
        message: `Koneksi berhasil (${latencyMs} ms) → ${evaluated.outcome}: "${evaluated.hrd_reply}"`,
        sampleReply: {
          outcome: evaluated.outcome,
          job_title: evaluated.job_title,
          hrd_reply: evaluated.hrd_reply,
        },
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      return {
        ok: false,
        provider: 'custom_openai',
        endpoint,
        model: modelToUse,
        latencyMs,
        message: `Gagal menghubungi LLM (${latencyMs} ms): ${
          err instanceof Error ? err.message : String(err)
        }`,
      };
    }
  }

  if (current.geminiApiKey) {
    try {
      const parsed = await evaluateViaGeminiFallback({
        apiKey: current.geminiApiKey,
        model: current.geminiModel,
        userPrompt,
      });
      const evaluated = finalizeParsedEvaluation({
        parsed,
        suggestedReject,
        source: 'gemini',
        username: 'tes_kandidat',
        comment: sampleComment,
        recordHistory: false,
      });
      const latencyMs = Date.now() - startedAt;
      return {
        ok: true,
        provider: 'gemini_fallback',
        model: current.geminiModel,
        latencyMs,
        message: `Fallback Gemini aktif (${latencyMs} ms) → ${evaluated.outcome}: "${evaluated.hrd_reply}"`,
        sampleReply: {
          outcome: evaluated.outcome,
          job_title: evaluated.job_title,
          hrd_reply: evaluated.hrd_reply,
        },
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      return {
        ok: false,
        provider: 'gemini_fallback',
        model: current.geminiModel,
        latencyMs,
        message: `Fallback Gemini gagal (${latencyMs} ms): ${
          err instanceof Error ? err.message : String(err)
        }`,
      };
    }
  }

  return {
    ok: false,
    provider: 'local_only',
    model: 'local_fallback',
    latencyMs: 0,
    message:
      'Belum ada Base URL / API Key yang diisi. Saat ini server memakai generator respons lokal.',
  };
}
