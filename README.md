# Interview Kerja HRD Galak — PT. Maju Mundur SCBD

Game interaktif 3D full-stack untuk **TikTok LIVE** bergaya blocky ala Roblox yang sepenuhnya prosedural (tanpa file `.glb`/`.gltf` eksternal). Penonton TikTok Live bisa melamar kerja lewat komentar atau gift, di-roasting langsung oleh AI **Ibu HRD Galak** dengan suara **Edge-TTS Indonesia** (`id-ID-ArdiNeural` & `id-ID-GadisNeural`), lalu menerima nasib secara fisik dengan `@react-three/rapier`: **HIRED** ke kubikel belakang, **MAGANG UNPAID** pegang sapu, jatuh ke **Trapdoor PENGANGGURAN**, atau dilontarkan **Kursi Ejector**!

---

## 1. Prasyarat Sistem

Sebelum memulai, pastikan PC/laptop Anda memenuhi spesifikasi berikut:

- **Node.js**: Versi **20.x atau 22.x / 24.x** (LTS terbaru direkomendasikan) beserta `npm` versi 10+.
  - Cek di terminal/PowerShell: `node -v` dan `npm -v`.
- **Browser**: **Google Chrome** atau **Microsoft Edge** versi terbaru (mendukung WebGL 2, WebAssembly Rapier, dan Web Audio API dengan performa terbaik).
- **Software Streaming**: **TikTok LIVE Studio** (Windows) atau OBS Studio.
- **Tips Setting PC/Laptop agar FPS Stabil Saat Live:**
  1. Aktifkan **Hardware Acceleration (Akselerasi Perangkat Keras)** di pengaturan Chrome/Edge (`chrome://settings/system` → nyalakan *Use graphics acceleration when available*).
  2. Colok charger laptop & ubah Power Mode Windows ke **Best Performance**.
  3. Aplikasi ini sudah dioptimasi dengan `dpr={[1, 1.5]}` tanpa shadow map berat, namun tutup tab browser lain yang memakan RAM/GPU (YouTube/Canva/game lain) saat live.
  4. Jika menggunakan laptop dual-GPU (iGPU + NVIDIA/AMD), arahkan Chrome/Edge dan TikTok LIVE Studio untuk berjalan di GPU dedicated melalui *Windows Graphics Settings*.

---

## 2. Instalasi & Konfigurasi `.env`

### A. Install Dependencies (Monorepo)
Buka terminal/PowerShell di folder root proyek, lalu jalankan satu perintah:

```bash
npm install
```

Perintah ini otomatis menginstal seluruh dependencies di root, `/client`, dan `/server` tanpa konflik peer-dependency.

### B. Konfigurasi API Key Gemini (`server/.env`)
1. Salin file contoh `server/.env.example` menjadi `server/.env`:
   ```powershell
   Copy-Item server\.env.example server\.env
   ```
2. Ambil **Gemini API Key** (tersedia tier gratis & berbayar):
   - Buka **Google AI Studio**: https://aistudio.google.com/apikey
   - Login dengan akun Google Anda → klik **Create API Key** → salin kuncinya.
3. Buka `server/.env` dan tempel API Key Anda:
   ```env
   GEMINI_API_KEY=AIzaSyxxxxxxxxxxxxxxxxxxxx
   GEMINI_MODEL=gemini-2.5-flash
   PORT=3001
   CLIENT_ORIGIN=http://localhost:5173
   ```
   > **Catatan Mode Fallback:** Jika `GEMINI_API_KEY` belum diisi atau kuota/jaringan sedang bermasalah, server **tidak akan crash**—aplikasi otomatis memakai generator roasting SCBD lokal yang tetap lucu dan sekuensial.

### C. Kustomisasi Pemetaan Gift TikTok (`server/src/config/gifts.ts`)
Buka file `server/src/config/gifts.ts` untuk mengatur nama gift TikTok, alias, maupun batas minimal koin ke 5 aksi utama:

| Aksi | Prioritas Antrean | Default Koin | Efek di Stage 3D |
| --- | :---: | :---: | --- |
| `PHK_MASSAL` | **500 (Tertinggi)** | `200+` koin | Camera shake kuat + semua karyawan mental keluar + pengirim naik jadi **KOMISARIS UTAMA** di pigura emas dinding belakang |
| `SPILL_AIB` | **400** | `100–199` koin | 1 karyawan random di kubikel belakang terpental keluar + kesabaran HRD turun `-25%` |
| `ORDAL` | **300** | `50–99` koin | Pencahayaan kantor berubah emas dramatis, HRD mendadak ramah, pelamar langsung **AUTO-HIRED** |
| `KOPI` | **200** | `10–49` koin | Menambah kesabaran HRD `+15%` & menyelak antrean komentar gratis |
| `REGULER` | **100** | `1–9` koin (Mawar) | Menyelak antrean komentar gratis |

Anda cukup mengedit array `aliases` (huruf kecil semua, misal `'rose'`, `'doughnut'`, `'corgi'`, `'galaxy'`) atau mengubah `minCoins`/`maxCoins`.

### D. Mengganti Efek Suara (SFX) Custom
Secara bawaan, seluruh 6 SFX sudah dibuat prosedural dengan Web Audio API (langsung bunyi tanpa perlu file audio apa pun). Jika ingin menggantinya dengan file MP3 milik sendiri, cukup letakkan file MP3 di folder `client/public/sfx/` dengan nama persis berikut:
- `stamp_hired.mp3`
- `buzzer_reject.mp3`
- `eject_boing.mp3`
- `trapdoor_fall.mp3`
- `ordal_fanfare.mp3`
- `phk_siren.mp3`

---

## 3. Cara Testing Lokal dengan Simulator

1. Jalankan backend dan frontend secara bersamaan dari folder root:
   ```bash
   npm run dev
   ```
   - Backend Server aktif di `http://localhost:3001`
   - Frontend Live Stage + Operator Panel aktif di `http://localhost:5173`
2. Buka `http://localhost:5173` di Chrome/Edge.
3. Pastikan badge di pojok kanan atas Panel Operator bertuliskan **`ONLINE`** (hijau).
4. Klik tombol kuning **`AKTIFKAN AUDIO ENGINE`** sampai berubah hijau (**`AUDIO ENGINE AKTIF`**). Langkah ini wajib dilakukan sekali setiap kali membuka tab browser agar browser mengizinkan suara Edge-TTS & Web Audio SFX berbunyi.
5. Uji coba seluruh skenario di Panel Operator:
   - **Tes Bypass Komentar Pendek (Hemat Token):** Kirim komentar `"halo min"` atau `"p"` → akan muncul badge `short_bypass` (tidak memanggil API Gemini) dan pelamar langsung jatuh ke trapdoor.
   - **Tes Filter Anti-Ban:** Coba kirim komentar berisi kata kasar / judol (`slot gacor`, dll.) → akan **di-drop diam-diam** (tidak masuk antrean dan tidak pernah dibacakan TTS).
   - **Tes Interview Normal + Gift Prioritas:** Kirim komentar panjang (misal: `"Admin Excel siap kerja lembur sampai pagi"`), lalu klik cepat tombol `Mawar`, `Traktir Kopi`, `Jalur Ordal`, dan `PHK Massal` → perhatikan di **Live Queue Monitor** bahwa gift otomatis menyalip ke urutan atas dan diproses satu per satu (`TTS Pelamar → TTS HRD → Outcome 3D + SFX → Jeda 1.5 detik → Pelamar berikutnya`).
   - **Tombol Darurat:** Gunakan **`Emergency Skip`** untuk melewati pelamar yang sedang berjalan, atau **`Clear Queue`** untuk mengosongkan antrean.
6. **Mode Layar Bersih (Capture Mode):** Klik area gelap di luar kotak input, lalu tekan tombol keyboard **`H`** untuk menyembunyikan Panel Operator kanan (tekan **`H`** lagi untuk memunculkannya kembali).

---

## 4. Cara Menghubungkan ke TikTok Live (2 Metode)

Anda dapat berpindah mode kapan saja (`SIMULATOR` | `TIKFINITY_WS` | `DIRECT_TIKTOK`) langsung dari **Panel Operator** tanpa perlu restart server.

### Metode 1 (Paling Stabil & Direkomendasikan) — TikFinity WebSocket
TikFinity menangani login/session dan anti-bot TikTok dengan jauh lebih stabil untuk siaran berjam-jam.

1. Download & install aplikasi desktop **TikFinity** (https://tikfinity.zerody.one/).
2. Login ke akun TikTok Anda di dalam TikFinity dan mulai/hubungkan ke sesi LIVE Anda.
3. Di TikFinity, aktifkan fitur **WebSocket Server** lokal (secara default berjalan di `ws://localhost:21213`).
4. Kembali ke Panel Operator aplikasi ini (`http://localhost:5173`):
   - Klik mode **`TIKFINITY_WS`**.
   - Pastikan URL terisi `ws://localhost:21213` (atau sesuaikan port jika diubah di TikFinity).
   - Klik tombol **`Connect`**.
5. Tunggu hingga status berubah hijau **`connected`**. Semua chat dan gift (termasuk deduplikasi streak gift agar tidak dobel trigger saat penonton tap gift berkali-kali) otomatis masuk ke Priority Queue!

### Metode 2 — Direct Connector (`tiktok-live-connector`)
Cocok untuk testing cepat tanpa menginstal TikFinity.

1. Pastikan akun TikTok target **sedang dalam status LIVE** (On-Air).
2. Di Panel Operator, klik mode **`DIRECT_TIKTOK`**.
3. Masukkan `@username` akun TikTok yang sedang live (contoh: `@namakamu`) lalu klik **`Connect`**.
4. Jika berhasil, status berubah menjadi **`connected`** beserta Room ID.
   > **Peringatan Rate-Limit TikTok:** Koneksi langsung tanpa session/sign-key kadang bisa terkena *rate-limit* atau terputus mendadak oleh TikTok saat traffic tinggi. Jika muncul pesan error koneksi di panel, server tetap aman (tidak crash)—cukup klik **Connect** ulang atau beralih ke **Metode 1 (TikFinity)**.

---

## 5. Panduan Setup di TikTok LIVE Studio sampai Siap On-Air

### A. Setting Resolusi Canvas Vertikal (9:16)
1. Buka **TikTok LIVE Studio**.
2. Pada pengaturan orientasi/canvas, pilih **Portrait / Vertikal (9:16)** dengan resolusi **`1080 x 1920`** dan **30 FPS** atau **60 FPS** (30 FPS sudah sangat mulus dan lebih ringan untuk GPU laptop).

### B. Capture Stage 9:16: Window Capture vs Browser Source
| Metode | Kelebihan | Kekurangan | Rekomendasi |
| --- | --- | --- | --- |
| **Window Capture (Chrome/Edge)** | Performa WebGL 3D & Rapier paling mulus (akselerasi GPU penuh), mudah klik tombol **Aktifkan Audio Engine** & tekan `H` | Perlu crop sekali di awal | **DIREKOMENDASIKAN** |
| **Browser Source (Link)** | Tidak perlu membuka jendela browser terpisah | WebGL di CEF bawaan LIVE Studio sering lebih berat & perlu interact manual untuk unlock audio | Alternatif saja |

**Langkah Cepat Window Capture (Direkomendasikan):**
1. Buka `http://localhost:5173` di jendela **Chrome/Edge terpisah** (jangan digabung tab lain).
2. Klik **`AKTIFKAN AUDIO ENGINE`**, sambungkan ke TikFinity/Direct TikTok, lalu tekan tombol keyboard **`H`** agar layar hanya menampilkan Stage 9:16 bersih di tengah.
3. Di TikTok LIVE Studio, klik **Add Source** → pilih **Window Capture** → pilih jendela Chrome/Edge `HRD Galak — PT. Maju Mundur SCBD`.
4. Tahan tombol **`Alt`** sambil menarik pinggiran kiri & kanan kotak capture (crop) pas di garis tepi Stage 9:16, lalu perbesar hingga memenuhi seluruh canvas `1080 x 1920`.
5. Area subtitle di dalam Stage 9:16 sudah disisakan **safe-zone 22% di bagian bawah** agar tidak ketutupan kolom komentar dan tombol Like/Gift penonton di layar HP.

### C. Setting Audio Routing (Jernih Tanpa Echo / Bocor Mic)
1. Di TikTok LIVE Studio, tambahkan source **Application Audio Capture** (atau pilih **Sound** → tangkap audio khusus aplikasi **Google Chrome / Microsoft Edge**).
2. Jika Anda **tidak berbicara pakai mic**, **Mute** mikrofon di mixer TikTok LIVE Studio agar hanya suara Edge-TTS & SFX game yang masuk ke siaran.
3. Jika Anda ingin **ikut komentar pakai mic**, wajib gunakan **headset/earphone** agar suara HRD dari speaker tidak masuk kembali ke mikrofon (mencegah echo/gema).
4. Lakukan uji rekam 10 detik atau tes tombol Simulator sebelum menekan Go Live untuk memastikan volume suara Pelamar, HRD, dan SFX seimbang (tidak terlalu pecah/merah di audio meter).

### D. Checklist Anti-Ban & Anti-Boncos Sebelum Klik Go Live
- [ ] **Audio Engine Aktif:** Pastikan tombol di Panel Operator sudah hijau (**`AUDIO ENGINE AKTIF`**) dan terdengar bunyi *JEDUG* saat diklik.
- [ ] **Tes Profanity Filter:** Kirim 1 tes kata kasar/judol di Simulator dan pastikan langsung ter-drop diam-diam (tidak dibacakan TTS).
- [ ] **Tes Bypass Komentar Pendek:** Kirim `"halo"` di Simulator dan pastikan muncul badge `short_bypass` (menghemat token API Gemini dari spam sapaan).
- [ ] **Cek Sisa Kuota Gemini API:** Pastikan API key aktif di Google AI Studio (atau siapkan mode fallback lokal jika kuota habis—aplikasi tetap berjalan mulus).
- [ ] **Siapkan Tombol Darurat (`Emergency Skip`):** Simpan jendela Operator Panel di monitor kedua (atau tekan `H` cepat bila perlu) untuk meng-skip pelamar dengan komentar aneh/typo yang lolos filter.
- [ ] **Sembunyikan Panel Operator (`H`):** Pastikan sebelum Go Live hanya Stage 9:16 yang tertangkap di layar TikTok LIVE Studio.
