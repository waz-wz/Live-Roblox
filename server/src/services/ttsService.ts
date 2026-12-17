import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { ApplicantGender } from '../types/game.js';

export type TtsRole = 'APPLICANT' | 'HRD' | 'ANNOUNCER';

export type HrdVoiceStyle = 'NYABLAK_GALAK' | 'BOS_KILLER';

/**
 * Preset karakter suara Ibu HRD SCBD (ubah nilai konstanta ini jika ingin ganti gaya vokal dengan cepat):
 * - 'NYABLAK_GALAK': id-ID-GadisNeural | tempo cepat & ngegas (+22%..+26%) | pitch tajam/cempreng (+28Hz..+34Hz)
 * - 'BOS_KILLER':    id-ID-GadisNeural | tempo tegas (+18%..+22%)          | pitch rendah berat (-14Hz..-18Hz)
 */
export const HRD_VOICE_STYLE: HrdVoiceStyle = 'NYABLAK_GALAK';

/** Timeout sintesis Edge-TTS dinaikkan menjadi 10 detik (10000ms) agar tahan lonjakan jaringan saat Live */
export const EDGE_TTS_TIMEOUT_MS = 10_000;

/** Jeda singkat sebelum 1x retry otomatis jika percobaan pertama timeout/disconnect */
const EDGE_TTS_RETRY_DELAY_MS = 250;
const EDGE_TTS_MAX_ATTEMPTS = 2;

export interface TtsSynthesisOptions {
  gender?: ApplicantGender;
  seed?: string;
  timeoutMs?: number;
  mood?: 'angry' | 'sarcastic' | 'neutral' | 'hype' | 'shy';
}

interface VoiceProsodyConfig {
  voice: string;
  rate: string;
  pitch: string;
}

const HRD_TEST_SAMPLE_LINES: readonly string[] = [
  'Gaji lima puluh juta modal rebahan? Lo waras gak sih, keluar sana!',
  'CV berantakan begini berani lamar di SCBD? Jangan bikin tensi gua naik ya!',
  'Masuk ruangan HRD cuma nyengir doang? Dikira ini warkop, skip langsung!',
  'Skill pas-pasan minta jabatan direktur? Ngimpi lo ketinggian, minggir!',
];

let lastTestSampleIdx = -1;

function hashSeed(raw: string): number {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatSignedHz(hz: number): string {
  const n = Math.round(hz);
  return `${n >= 0 ? '+' : ''}${n}Hz`;
}

function formatSignedPct(pct: number): string {
  const n = Math.round(pct);
  return `${n >= 0 ? '+' : ''}${n}%`;
}

export function resolveVoiceProsody(
  role: TtsRole,
  gender: ApplicantGender = 'male',
  seed = '',
  mood?: 'angry' | 'sarcastic' | 'neutral' | 'hype' | 'shy'
): VoiceProsodyConfig {
  const h = hashSeed(seed || `${Date.now()}-${Math.random()}`);

  if (role === 'ANNOUNCER') {
    // Interkom / pengumuman kantor: suara pria `id-ID-ArdiNeural`, nada datar netral
    return {
      voice: 'id-ID-ArdiNeural',
      pitch: '+0Hz',
      rate: '+0%',
    };
  }

  if (role === 'HRD') {
    // Mode khusus salting buket tetap lembut & manis, sedangkan seluruh mode Bu HRD Galak
    // (wawancara, komplain, reject, break) dipercepat ~1.25x (+25% rate) dengan pitch tajam ~+6Hz.
    if (mood) {
      switch (mood) {
        case 'shy':
          return { voice: 'id-ID-GadisNeural', pitch: '+5Hz', rate: '+4%' };
        case 'angry':
          return { voice: 'id-ID-GadisNeural', pitch: '+7Hz', rate: '+26%' };
        case 'sarcastic':
          return { voice: 'id-ID-GadisNeural', pitch: '+5Hz', rate: '+24%' };
        case 'hype':
          return { voice: 'id-ID-GadisNeural', pitch: '+6Hz', rate: '+25%' };
        case 'neutral':
        default:
          return { voice: 'id-ID-GadisNeural', pitch: '+6Hz', rate: '+25%' };
      }
    }
    if (HRD_VOICE_STYLE === 'BOS_KILLER') {
      // Preset BOS_KILLER: tempo cepat tegas (+23%..+26%), pitch rendah berat (-10Hz..-14Hz)
      const killerRate = 23 + (h % 4); // +23% .. +26%
      const killerPitch = -(10 + ((h >>> 3) % 5)); // -10Hz .. -14Hz
      return {
        voice: 'id-ID-GadisNeural',
        pitch: formatSignedHz(killerPitch),
        rate: formatSignedPct(killerRate),
      };
    }

    // Preset default NYABLAK_GALAK: tempo cepat ketus ~1.25x (+24%..+27%), pitch tajam (+6Hz..+9Hz)
    const galakRate = 24 + (h % 4); // +24% .. +27%
    const galakPitch = 6 + ((h >>> 3) % 4); // +6Hz .. +9Hz
    return {
      voice: 'id-ID-GadisNeural',
      pitch: formatSignedHz(galakPitch),
      rate: formatSignedPct(galakRate),
    };
  }

  if (gender === 'female') {
    // Female Applicant: id-ID-GadisNeural natural pitch (+6Hz..+11Hz) & tempo santai (+2%..+7%) agar kontras jelas dengan Bu HRD
    const femPitch = 6 + (h % 6); // +6Hz .. +11Hz
    const femRate = 2 + ((h >>> 4) % 6); // +2% .. +7%
    return {
      voice: 'id-ID-GadisNeural',
      pitch: formatSignedHz(femPitch),
      rate: formatSignedPct(femRate),
    };
  }

  // Male Applicant: id-ID-ArdiNeural dengan variasi per pelamar (-4Hz..+5Hz, +0%..+8%)
  const malePitch = -4 + (h % 10); // -4Hz .. +5Hz
  const maleRate = (h >>> 4) % 9; // +0% .. +8%
  return {
    voice: 'id-ID-ArdiNeural',
    pitch: formatSignedHz(malePitch),
    rate: formatSignedPct(maleRate),
  };
}

/**
 * Trik intonasi ngegas khusus teks Bu HRD sebelum dikirim ke Edge-TTS:
 * - Ubah elipsis (`...` / `…`) dan tanda titik akhir kalimat/klausa (`.`) menjadi tanda seru (`!`)
 * - Buang jeda koma berlebih (selain pemisah desimal angka seperti `1,5`) agar ritme bicara menyentak tanpa jeda lembek
 * - Pastikan ujung kalimat selalu tajam (`!` atau `?`), tidak pernah turun lembut
 */
export function shapeHrdAggressiveText(raw: string): string {
  let shaped = raw.trim();
  if (!shaped) return '';

  // Ganti elipsis dan titik koma dengan tanda seru agar tidak ada jeda menggantung
  shaped = shaped.replace(/\.{2,}|…/g, '!').replace(/;/g, '!');

  // Hapus koma non-numerik agar kalimat pendek meluncur tajam tanpa jeda napas sopan
  shaped = shaped.replace(/(?!\d),(?!\d)\s*/g, ' ');

  // Ubah titik akhir kalimat / klausa (bukan titik angka seperti 2.5) menjadi tanda seru `!`
  shaped = shaped.replace(/\.(?=\s|$)/g, '!');

  // Rapikan tanda seru beruntun & spasi
  shaped = shaped.replace(/!{2,}/g, '!').replace(/\s+/g, ' ').trim();

  if (shaped && !/[!?]["'”’)]*$/.test(shaped)) {
    shaped = `${shaped}!`;
  }

  return shaped;
}

/**
 * Normalisasi teks HANYA untuk dikirim ke Edge-TTS (JANGAN mengubah subtitle UI).
 * - Ubah singkatan chat -> bentuk utuh
 * - Ubah angka uang pendek -> terbilang natural
 * - Rapikan tanda baca ekstrem
 * - STRIP ALL emojis, pictographics, kaomoji, and symbols @ ~ * _ before TTS synthesis
 */
export function normalizeTextForTts(text: string): string {
  let t = text.trim();
  if (!t) return '';

  // Strip ALL Unicode emojis, pictographics, symbols (Emoji, Dingbats, Transport, Misc Symbols, etc.)
  t = t.replace(/[\u{1F300}-\u{1F9FF}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F000}-\u{1F02F}\u{1F0A0}-\u{1F0FF}\u{1F100}-\u{1F1FF}\u{1F200}-\u{1F2FF}\u{1F300}-\u{1F5FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{E0020}-\u{E007F}]/gu, '');

  // Strip kaomoji / ASCII emoticons: >.< ^_^ :D :P ;) :3 UwU OwO >_< T_T >.< <3 </3 etc.
  t = t.replace(/(?:^|\s)[<>]?[:;=8xX][\-oO\^]?[\)\]\(\]DdpPbB\/\|\\@\*][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\)\]\(\]DdpPbB\/\|\\@\*][\-oO\^]?[:;=8xX][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?\^[\-_]\^?[<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?T[_T][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[UuOo][wW][UuOo][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[Oo][wW][Oo][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[<>][\.][<>][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[<>][\_][<>][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\-][\_][\-][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][3][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][\)\]\(\]DdpPbB][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\;][\)\]\(\]DdpPbB][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][Pp][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][\/\\\|][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][\*][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][@][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][\^][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][\-][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][oO][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][\$][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][#][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][!][<>]?(?:\s|$)/g, ' ');
  t = t.replace(/(?:^|\s)[<>]?[\:][\?][<>]?(?:\s|$)/g, ' ');

  // Strip remaining kaomoji patterns like >.<, >_< enclosed in brackets (avoid stripping sentence periods)
  t = t.replace(/[<>][.\-_][<>]?/g, ' ');

  // Strip specific symbols: @ ~ * _
  t = t.replace(/[@~*_]/g, '');

  // Singkatan chat yang bikin TTS tersandung
  const shortMap: [RegExp, string][] = [
    [/\byg\b/gi, 'yang'],
    [/\btp\b/gi, 'tapi'],
    [/\bdgn\b/gi, 'dengan'],
    [/\bbgt\b/gi, 'banget'],
    [/\butk\b/gi, 'untuk'],
    [/\bhrs\b/gi, 'harus'],
    [/\bsm\b/gi, 'sama'],
    [/\bklo\b/gi, 'kalau'],
    [/\bgak\b/gi, 'tidak'],
    [/\bga\b/gi, 'tidak'],
    [/\bdlm\b/gi, 'dalam'],
    [/\bspy\b/gi, 'supaya'],
    [/\bdr\b/gi, 'dari'],
    [/\bkrn\b/gi, 'karena'],
    [/\bskrg\b/gi, 'sekarang'],
    [/\bbsk\b/gi, 'besok'],
    [/\bkmrn\b/gi, 'kemarin'],
    [/\blg\b/gi, 'lagi'],
    [/\btdk\b/gi, 'tidak'],
    [/\bjg\b/gi, 'juga'],
    [/\bmsh\b/gi, 'masih'],
    [/\bbkn\b/gi, 'bukan'],
  ];
  for (const [pat, repl] of shortMap) {
    t = t.replace(pat, repl);
  }

  // Angka uang pendek: 10jt -> 10 juta, 500rb -> 500 ribu, Rp -> rupiah
  t = t.replace(/\b(\d+(?:[.,]\d+)?)\s*jt\b/gi, '$1 juta');
  t = t.replace(/\b(\d+(?:[.,]\d+)?)\s*rb\b/gi, '$1 ribu');
  t = t.replace(/\bRp\s*(\d)/gi, 'rupiah $1');
  t = t.replace(/\brp\s*(\d)/gi, 'rupiah $1');

  // Rapikan tanda baca ekstrem
  t = t.replace(/!{2,}/g, '!');
  t = t.replace(/\?{2,}/g, '?!');
  t = t.replace(/\.{3,}/g, '...');
  t = t.replace(/\s+([!?.,;:])/g, '$1');
  t = t.replace(/\s+/g, ' ').trim();

  return t;
}

function escapeXmlForSsml(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .trim();
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function synthesizeEdgeTtsOnce(
  safeText: string,
  cfg: VoiceProsodyConfig,
  timeoutMs: number
): Promise<string> {
  const tts = new MsEdgeTTS({
    enableLogger: false,
    connectionTimeoutMs: Math.min(timeoutMs, 9000),
    synthesisTimeoutMs: timeoutMs,
  });

  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    const workPromise = (async (): Promise<string> => {
      await tts.setMetadata(
        cfg.voice,
        OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
      );

      // msedge-tts v2.1.1 meneruskan pitch & rate langsung ke atribut <prosody pitch="..." rate="..."> SSML
      const { audioStream } = tts.toStream(safeText, {
        rate: cfg.rate,
        pitch: cfg.pitch,
      });

      const buffer = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        let endedNormally = false;

        audioStream.on('data', (chunk: Buffer | Uint8Array) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        audioStream.once('end', () => {
          endedNormally = true;
          resolve(Buffer.concat(chunks));
        });
        audioStream.once('error', (err: Error) => {
          reject(err);
        });
        audioStream.once('close', () => {
          if (!endedNormally) {
            reject(
              new Error('Edge-TTS audio stream closed before turn.end completed')
            );
          }
        });
      });

      if (buffer.length === 0) {
        throw new Error('Edge-TTS returned empty audio buffer');
      }

      return buffer.toString('base64');
    })();

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Edge-TTS timeout after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    // Cegah unhandled rejection jika workPromise reject setelah timeoutPromise menang race
    void workPromise.catch(() => {});

    return await Promise.race([workPromise, timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

export async function synthesizeEdgeTtsBase64(
  text: string,
  role: TtsRole,
  options: TtsSynthesisOptions = {}
): Promise<string | null> {
  let preparedText: string;
  if (role === 'HRD') {
    // Normalisasi dulu (singkatan, angka, tanda baca); pertahankan jeda lembut saat mode salting ('shy')
    const normalized = normalizeTextForTts(text);
    preparedText =
      options.mood === 'shy' ? normalized : shapeHrdAggressiveText(normalized);
  } else {
    preparedText = text;
  }
  const safeText = escapeXmlForSsml(preparedText);
  if (!safeText) {
    return null;
  }

  const timeoutMs = options.timeoutMs ?? EDGE_TTS_TIMEOUT_MS;
  // Mood override: kalau mood disediakan, gunakan preset mood; kalau gagal fallback ke default HRD
  let cfg = resolveVoiceProsody(role, options.gender, options.seed, options.mood);
  const baseCfg = resolveVoiceProsody(role, options.gender, options.seed, 'neutral');
  let usedCustomMood = Boolean(options.mood);

  for (let attempt = 1; attempt <= EDGE_TTS_MAX_ATTEMPTS; attempt += 1) {
    try {
      return await synthesizeEdgeTtsOnce(safeText, cfg, timeoutMs);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      // Fallback safety: prosody custom (mood) gagal -> turun ke default neutral sebelum retry berikutnya
      if (usedCustomMood && role === 'HRD') {
        usedCustomMood = false;
        cfg = baseCfg;
        if (attempt < EDGE_TTS_MAX_ATTEMPTS) {
          console.warn(
            `[EDGE-TTS] Mood prosody gagal untuk ${role} (${cfg.voice}), fallback ke default (${baseCfg.pitch} ${baseCfg.rate}): ${reason} -> retry`
          );
          await delayMs(EDGE_TTS_RETRY_DELAY_MS);
          continue;
        }
        console.warn(
          `[EDGE-TTS] Gagal sintesis suara ${role} setelah fallback mood (${baseCfg.voice} pitch=${baseCfg.pitch} rate=${baseCfg.rate}): ${reason}`
        );
        break;
      }
      if (attempt < EDGE_TTS_MAX_ATTEMPTS) {
        console.warn(
          `[EDGE-TTS] Attempt ${attempt}/${EDGE_TTS_MAX_ATTEMPTS} gagal untuk ${role} (${cfg.voice} pitch=${cfg.pitch} rate=${cfg.rate}): ${reason} -> retry dalam ${EDGE_TTS_RETRY_DELAY_MS}ms...`
        );
        await delayMs(EDGE_TTS_RETRY_DELAY_MS);
      } else {
        console.warn(
          `[EDGE-TTS] Gagal sintesis suara ${role} setelah ${EDGE_TTS_MAX_ATTEMPTS} percobaan (${cfg.voice} pitch=${cfg.pitch} rate=${cfg.rate}): ${reason}`
        );
      }
    }
  }

  return null;
}

export async function synthesizeHrdVoiceTestSample(): Promise<{
  text: string;
  audioBase64: string | null;
  voiceStyle: HrdVoiceStyle;
}> {
  let idx = Math.floor(Math.random() * HRD_TEST_SAMPLE_LINES.length);
  if (idx === lastTestSampleIdx && HRD_TEST_SAMPLE_LINES.length > 1) {
    idx = (idx + 1) % HRD_TEST_SAMPLE_LINES.length;
  }
  lastTestSampleIdx = idx;
  const text = HRD_TEST_SAMPLE_LINES[idx];
  const audioBase64 = await synthesizeEdgeTtsBase64(text, 'HRD', {
    seed: `hrd-test-${Date.now()}-${idx}`,
  });

  return {
    text,
    audioBase64,
    voiceStyle: HRD_VOICE_STYLE,
  };
}
