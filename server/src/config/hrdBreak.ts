/**
 * Konfigurasi Jadwal & Dialog Siklus Istirahat Berkala Ibu HRD — PT. Maju Mundur SCBD
 */

/** Interval istirahat berkala Ibu HRD (default 240.000 ms = 4 menit) */
export const HRD_BREAK_INTERVAL_MS = 240_000;

/** Durasi Ibu HRD nongkrong santai / minum & nyebat di Balkon SCBD (detik) */
export const HRD_BREAK_CHILL_SECONDS = 12;

/** Sisa waktu maksimal di balkon (detik) jika masuk VIP Interrupt (PHK_MASSAL / ORDAL) */
export const HRD_BREAK_VIP_SHORTEN_SECONDS = 2;

/** Safety watchdog server (60 detik) hanya jika tab browser terputus/crash saat siklus istirahat berlangsung */
export const HRD_BREAK_SAFETY_TIMEOUT_MS = 60_000;

export const HRD_BREAK_DEPART_LINES: readonly string[] = [
  'Aduh kepala gue mau pecah ngurusin pelamar halu, bentar ya gue ambil minum sama nyebat dulu di balkon!',
  'Tensi HRD naik drastis baca CV kalian! Gue rehat ngopi sama nyebat bentar di balkon SCBD, jangan berisik!',
  'Astaga capek bener seleksi warga TikTok! Tahan dulu antreannya, gue ambil kopi terus ngadem di balkon bentar!',
  'Otak gue butuh asupan kafein SCBD nih! Gue tinggal ke pantry sama balkon bentar ya, komen aja terus!',
];

export const HRD_BREAK_RETURN_LINES: readonly string[] = [
  'Oke udah seger lagi! Lanjut, siapa lagi nih yang mau kena mental?!',
  'Kafein udah masuk, mood udah balik! Ayo pelamar berikutnya maju ke kursi panas!',
  'Rehat selesai! Balik fokus kejar KPI rekrutmen, siapa selanjutnya yang berani di-roasting?!',
];

let lastDepartIdx = -1;
let lastReturnIdx = -1;

export function pickRandomBreakDepartLine(): string {
  let idx = Math.floor(Math.random() * HRD_BREAK_DEPART_LINES.length);
  if (idx === lastDepartIdx && HRD_BREAK_DEPART_LINES.length > 1) {
    idx = (idx + 1) % HRD_BREAK_DEPART_LINES.length;
  }
  lastDepartIdx = idx;
  return HRD_BREAK_DEPART_LINES[idx];
}

export function pickRandomBreakReturnLine(): string {
  let idx = Math.floor(Math.random() * HRD_BREAK_RETURN_LINES.length);
  if (idx === lastReturnIdx && HRD_BREAK_RETURN_LINES.length > 1) {
    idx = (idx + 1) % HRD_BREAK_RETURN_LINES.length;
  }
  lastReturnIdx = idx;
  return HRD_BREAK_RETURN_LINES[idx];
}
