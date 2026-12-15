/**
 * Pre-Filter Backend PT. Maju Mundur SCBD:
 * 1. Profanity, SARA, pelecehan seksual, dan judol/spam filter (silent drop sebelum LLM & TTS)
 * 2. Short comment / greeting bypass (< 3 kata atau sapaan umum -> hemat token Gemini)
 */

// Daftar kata kasar, SARA, pelecehan seksual, dan spam judol bahasa Indonesia (lowercase, normalized)
const BLOCKED_EXACT_WORDS = new Set([
  // Kata kasar & umpatan
  'anjing',
  'anjir',
  'anjrit',
  'anjg',
  'ajg',
  'asu',
  'babi',
  'bangsat',
  'bgst',
  'bajingan',
  'keparat',
  'kampret',
  'kontol',
  'kntl',
  'memek',
  'mmk',
  'pepek',
  'jembut',
  'ngentot',
  'entot',
  'ngntt',
  'ngewe',
  'ewe',
  'perek',
  'lonte',
  'pelacur',
  'jablay',
  'bitch',
  'fuck',
  'goblog',
  'goblok',
  'gblk',
  'tolol',
  'tlol',
  'idiot',
  'setan',
  'iblis',
  'tai',
  'tahi',
  'pantek',
  'puki',
  'pukimak',
  'cukimai',
  'kimak',
  'jancok',
  'jancuk',
  'dancok',
  'cok',
  'cuk',
  'silit',
  'titit',
  'tytyd',
  'nenen',
  'toket',
  'pentil',
  'colmek',
  'coli',
  'masturbasi',
  'bokep',
  'porno',
  'porn',
  'perkosa',
  'pemerkosa',
  'cabul',
  'mesum',
  'sange',
  'openbo',
  'michat',
  // SARA / ujaran kebencian & kekerasan ekstrem
  'kafir',
  'murtad',
  'teroris',
  'komunis',
  'pki',
  'pribumi',
  'nonpri',
  'cina',
  'chindo',
  'jawir',
  'ireng',
  'negro',
  'nigger',
  'yahudi',
  'zionis',
  'bunuhdiri',
  'suicide',
  // Judol & spam promosi ilegal
  'judol',
  'gacor',
  'maxwin',
  'slotgacor',
  'zeus88',
  'pragmatic',
  'pgsoft',
  'sbobet',
  'togel',
  'toto88',
  'depo25',
  'bonusnewmember',
  'situsgacor',
  'scatter',
  'jpmaxwin',
]);

// Substring berbahaya yang sering digabung di username/komentar tanpa spasi
const BLOCKED_SUBSTRINGS = [
  'kontol',
  'memek',
  'ngentot',
  'ngewe',
  'jancok',
  'jancuk',
  'bangsat',
  'bajingan',
  'pukimak',
  'cukimai',
  'pelacur',
  'lonte',
  'bokep',
  'openbo',
  'slotgacor',
  'maxwin',
  'judol',
  'situsgacor',
  'perkosa',
];

const GREETING_WORDS = new Set([
  'p',
  'pp',
  'ppp',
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
]);

const SHORT_BYPASS_ROASTS = [
  'Cuma komen pendek gak baca syarat loker? Auto gagal seleksi ATS!',
  'Ketik singkat amat kayak gaji magang, langsung terjun ke lubang pengangguran!',
  'Ini melamar kerja di SCBD apa ngetes grup WhatsApp keluarga? Ditolak!',
  'Komentar seiprit minta gaji dua digit? Silakan lewat pintu lantai bawah!',
  'HRD SCBD alergi pelamar males ngetik CV. Langsung gagal tanpa debat!',
  'Cuma absen doang gak jual skill? Maaf, kursi pelamar khusus yang niat!',
  'Baru sapaan doang udah minta di-hire? Selamat menikmati lubang pengangguran!',
  'CV kependekan, effort nol persen. Sistem ATS langsung tendang kamu keluar!',
];

function normalizeLeetAndRepeats(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/(.)\1{2,}/g, '$1'); // collapse 3+ huruf berulang (mis. aannnjiiing -> anjing)
}

export function containsBlockedContent(text: string): boolean {
  if (!text) return false;

  const normalized = normalizeLeetAndRepeats(text);
  const tokens = normalized
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    if (BLOCKED_EXACT_WORDS.has(token)) {
      return true;
    }
    // Cek lagi jika huruf ganda dikompres (mis. aannjjiinngg -> anjing)
    const collapsed = token.replace(/(.)\1+/g, '$1');
    if (BLOCKED_EXACT_WORDS.has(collapsed)) {
      return true;
    }
  }

  const compact = normalized.replace(/[^a-z0-9]/g, '');
  for (const sub of BLOCKED_SUBSTRINGS) {
    if (compact.includes(sub)) {
      return true;
    }
  }

  // Deteksi pola promosi judol kombinasi "slot" + "gacor/zeus/deposit/link"
  if (
    /\bslot\b/.test(normalized) &&
    /\b(gacor|zeus|depo|deposit|jp|jackpot|link|login|daftar)\b/.test(normalized)
  ) {
    return true;
  }

  return false;
}

export function isProfaneOrUnsafe(username: string, comment?: string): boolean {
  if (containsBlockedContent(username)) return true;
  if (comment && containsBlockedContent(comment)) return true;
  return false;
}

export interface ShortBypassResult {
  bypassed: boolean;
  hrdReply?: string;
  jobTitle?: string;
}

export function checkShortOrGreetingComment(comment: string): ShortBypassResult {
  const cleaned = comment
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();

  const words = cleaned.split(/\s+/).filter(Boolean);

  const isTooShort = words.length < 3;
  const isOnlyGreetings =
    words.length > 0 && words.every((word) => GREETING_WORDS.has(word));

  if (isTooShort || isOnlyGreetings) {
    const pick =
      SHORT_BYPASS_ROASTS[Math.floor(Math.random() * SHORT_BYPASS_ROASTS.length)];
    return {
      bypassed: true,
      hrdReply: pick,
      jobTitle: 'Gagal Seleksi ATS',
    };
  }

  return { bypassed: false };
}
