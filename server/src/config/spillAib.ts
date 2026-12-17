export interface SpillAibTemplate {
  id: string;
  /** Frasa pendek (5 kata) untuk kalimat TTS HRD <= 14 kata di Skenario A & B */
  spokenClause: string;
  /** Teks headline gosip tebal untuk kartu Breaking News Lambe SCBD */
  headlineText: string;
}

/**
 * 18 Template Cerita Aib Kantor SCBD (Aman TikTok Live, gaya santai lo/gua, anti-repeat).
 * Panjang `spokenClause` dijaga ketat 5 kata agar:
 * - Skenario A: "Woy ada cepu! Si ${victim} ${spokenClause} Keluar sana!" = 12 kata (<= 14 kata)
 * - Skenario B: "Kantor masih sepi malah cepu! Eh lo sendiri ${spokenClause} Minggir!" = 14 kata (<= 14 kata)
 */
export const SPILL_AIB_TEMPLATES: readonly SpillAibTemplate[] = [
  {
    id: 'blok_m_tipes',
    spokenClause: 'izin tipes padahal nongkrong Blok-M!',
    headlineText: 'Izin sakit tipes ke HRD, padahal keciduk nongkrong ngopi di Blok M!',
  },
  {
    id: 'kopi_pantry',
    spokenClause: 'nyelipin belasan kopi pantry kantor!',
    headlineText: 'Ketahuan nyelipin 15 sachet kopi susu pantry ke dalam totebag pribadi!',
  },
  {
    id: 'tidur_musala',
    spokenClause: 'ketiduran di musala pas lembur!',
    headlineText: 'Ngaku lembur kejar deadline, ternyata ngorok pulas di pojok musala!',
  },
  {
    id: 'wifi_push_rank',
    spokenClause: 'pakai WiFi kantor push rank!',
    headlineText: 'Bikin WiFi satu lantai lemot gara-gara push rank di jam meeting!',
  },
  {
    id: 'zoom_drakor',
    spokenClause: 'pura-pura Zoom padahal nonton drakor!',
    headlineText: 'Pasang muka serius depan laptop, padahal lagi maraton drakor pakai headset!',
  },
  {
    id: 'charger_finance',
    spokenClause: 'nyolong charger milik anak Finance!',
    headlineText: 'Diam-diam nyabut dan ngakuin charger tipe-C punya staf meja Finance!',
  },
  {
    id: 'puding_bos',
    spokenClause: 'makan puding bos di kulkas!',
    headlineText: 'Nekat nyendok puding mahal punya Bu HRD yang udah dikasih nama di kulkas!',
  },
  {
    id: 'absen_kabur',
    spokenClause: 'absen pagi terus kabur ngopi!',
    headlineText: 'Tap kartu absen jam 8 teng, terus ngilang dua jam nongkrong di lobby!',
  },
  {
    id: 'tisu_kantor',
    spokenClause: 'bawa pulang tisu gulung kantor!',
    headlineText: 'Rutin masukin stok tisu pantry kantor ke tas buat persediaan kosan!',
  },
  {
    id: 'print_skripsi',
    spokenClause: 'cetak ratusan lembar pakai printer!',
    headlineText: 'Habisin tinta printer warna kantor buat nge-print berkas luar kantor!',
  },
  {
    id: 'tidur_parkiran',
    spokenClause: 'ngaku klien padahal tidur parkiran!',
    headlineText: 'Izin visit klien penting di Sudirman, padahal rebahan adem di parkiran!',
  },
  {
    id: 'camilan_rapat',
    spokenClause: 'nimbun camilan rapat di laci!',
    headlineText: 'Borong habis kotak snack ruang meeting buat ditimbun di laci kubikel!',
  },
  {
    id: 'buka_loker_lain',
    spokenClause: 'lamar kantor sebelah pakai laptop!',
    headlineText: 'Ketahuan buka portal loker perusahaan pesaing pakai komputer kantor SCBD!',
  },
  {
    id: 'cas_powerbank',
    spokenClause: 'numpang cas lima powerbank seharian!',
    headlineText: 'Bawa lima powerbank jumbo dari rumah cuma buat numpang listrik kantor!',
  },
  {
    id: 'gibah_bonus',
    spokenClause: 'gibahin Bu HRD di grup!',
    headlineText: 'Salah kirim stiker julid gibahin Bu HRD langsung ke grup pengumuman resmi!',
  },
  {
    id: 'lembur_fiktif',
    spokenClause: 'klaim lembur padahal main game!',
    headlineText: 'Rajin klaim uang makan lembur malam, padahal mabar seru di pantry!',
  },
  {
    id: 'galon_kosong',
    spokenClause: 'habisin galon pantry gak ganti!',
    headlineText: 'Selalu pura-pura gak lihat pas air galon dispenser pantry habis tetes terakhir!',
  },
  {
    id: 'konser_cuti',
    spokenClause: 'izin mules demi nonton konser!',
    headlineText: 'Pamit izin sakit perut mendadak, sorenya masuk story lagi loncat nonton konser!',
  },
] as const;

const recentAibHistory: string[] = [];
const MAX_AIB_HISTORY = 8;

export function pickAntiRepeatSpillAibTemplate(): SpillAibTemplate {
  const candidates = SPILL_AIB_TEMPLATES.filter(
    (tpl) => !recentAibHistory.includes(tpl.id)
  );
  const pool = candidates.length > 0 ? candidates : SPILL_AIB_TEMPLATES;
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? SPILL_AIB_TEMPLATES[0];

  recentAibHistory.push(chosen.id);
  while (recentAibHistory.length > MAX_AIB_HISTORY) {
    recentAibHistory.shift();
  }
  return chosen;
}

/**
 * Ambil 1 kata panggilan bersih dari username agar pengucapan TTS Bu HRD natural
 * dan panjang kalimat tetap terkunci <= 14 kata.
 */
export function formatSpokenShortName(username: string): string {
  const cleaned = username
    .replace(/^@+/, '')
    .replace(/[_.-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim();
  const firstToken = cleaned.split(/\s+/).filter(Boolean)[0];
  if (firstToken && firstToken.length >= 2) {
    return firstToken.slice(0, 16);
  }
  return username.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'staf';
}

export function buildSpillAibIntercomNarration(params: {
  isKarmaSelfEject: boolean;
  senderUsername: string;
  victimUsername: string;
  template: SpillAibTemplate;
}): { displayText: string; ttsText: string } {
  const cleanSender = params.senderUsername.replace(/^@+/, '');
  const cleanVictim = params.victimUsername.replace(/^@+/, '');
  const spokenSender = formatSpokenShortName(cleanSender);
  const spokenVictim = formatSpokenShortName(cleanVictim);

  if (params.isKarmaSelfEject) {
    return {
      displayText: `Perhatian, ada gift Spill Aib dari @${cleanSender} pas kantor sepi, ternyata @${cleanSender} sendiri ${params.template.spokenClause}`,
      ttsText: `Perhatian, ada gift Spill Aib dari ${spokenSender} pas kantor sepi, ternyata ${spokenSender} sendiri ${params.template.spokenClause}`,
    };
  }

  return {
    displayText: `Perhatian, ada gift Spill Aib dari @${cleanSender}, katanya @${cleanVictim} ${params.template.spokenClause}`,
    ttsText: `Perhatian, ada gift Spill Aib dari ${spokenSender}, katanya ${spokenVictim} ${params.template.spokenClause}`,
  };
}

export function buildSpillAibAnnouncement(params: {
  isKarmaSelfEject: boolean;
  senderUsername?: string;
  victimUsername: string;
  template: SpillAibTemplate;
}): string {
  return buildSpillAibIntercomNarration({
    isKarmaSelfEject: params.isKarmaSelfEject,
    senderUsername: params.senderUsername ?? 'penonton',
    victimUsername: params.victimUsername,
    template: params.template,
  }).displayText;
}
