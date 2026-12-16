# 🏢 HRD Galak — PT. Maju Mundur SCBD (TikTok Live Interactive 3D)

Simulator wawancara kerja interaktif berbasis 3D (format vertikal **9:16** khusus TikTok Live / OBS). Penonton bisa melamar kerja lewat kolom komentar, di-roasting langsung oleh **Bu HRD Galak SCBD** secara *real-time* menggunakan AI + TTS, serta memicu berbagai animasi 3D dan event spesial lewat Gift TikTok.

---

## ✨ Fitur Utama

- **🎙️ AI HRD Galak & Dynamic Voice Pipeline**
  - Karakter Bu HRD khas SCBD (bahasa lisan *"lo/gua"*, ngegas, sarkas).
  - **Edge-TTS (`id-ID-GadisNeural`)** dengan *dynamic prosody* (`rate` & `pitch`) sesuai emosi (`angry`, `sarcastic`, `hype`, `shy`, `neutral`), sanitasi otomatis anti-emoji/kaomoji, serta *Web Audio EQ & Compressor* di sisi client.
- **🎬 3D Interactive Office Stage (Three.js / React Three Fiber)**
  - Ringan (prosedural 3D, *zero* `.glb`, *pooled particles*, aman dijalankan paralel bareng OBS / TikTok Live Studio).
  - **8+ Animasi Reject 3D:** Trapdoor, Eject, Giant Fist, CV Crush, Crane Hook, Tornado Spin, UFO Abduct, Bowling Strike, ditambah outcome `HIRED` & `MAGANG_UNPAID`.
- **🎁 Sistem Gift Interaktif**
  - 🌹 **Mawar (`Skip`):** Mempercepat / melewati antrean.
  - 🫰 **Jari Hati (`Ordal`):** Jalur orang dalam.
  - 🎵 **TikTok (`Spill Aib` / Lambe SCBD):** Bel interkom + pengumuman gosip kantor.
  - 🍩 **Donat (`PHK`):** Efek drama pemecatan.
  - 💐 **Buket (`Salting`):** Pengumuman interkom -> Bu HRD *blush*, lari keliling kantor, salto 360° di samping meja, pajangan buket 30 detik di meja, & isi ulang Kesabaran HRD **+25%**.
- **🎛️ Operator & Simulator Panel**
  - Panel kontrol khusus host di sebelah kanan layar untuk mengetes semua animasi, gift, *Spill Aib*, *Emergency Skip*, dan memantau antrean komentar secara *real-time*.

---

## 🛠️ Tech Stack

- **Monorepo:** npm Workspaces (`server/` & `client/`)
- **Frontend (`client/`):** React, TypeScript, Vite, Three.js (`@react-three/fiber`), Zustand, Socket.IO Client, Web Audio API
- **Backend (`server/`):** Node.js, TypeScript, Express, Socket.IO, Edge-TTS, OpenAI-compatible LLM API

---

## 🚀 Cara Instalasi & Setup Lokal

### 1. Prasyarat
- **Node.js** v18+ (disarankan v20 LTS)
- **npm** v9+

### 2. Install Dependencies
Jalankan perintah berikut di root folder proyek:
```bash
npm install
```

### 3. Konfigurasi Environment (`.env`)
Salin file template `.env.example` di dalam folder `server/` menjadi `.env`:
```bash
cp server/.env.example server/.env
```
Buka `server/.env` lalu isi API Key LLM, URL endpoint, dan konfigurasi koneksi TikTok Live kamu.
> ⚠️ **PENTING:** File `server/.env` sudah masuk `.gitignore`. Jangan pernah meng-commit atau membagikan API Key asli ke repository publik.

---

## 💻 Cara Menjalankan

### Mode Development
Jalankan server dan client (bisa dari dua terminal terpisah atau script root jika tersedia):
```bash
# Terminal 1 - Jalankan Server
npm run dev --workspace=server

# Terminal 2 - Jalankan Client
npm run dev --workspace=client
```
Buka browser ke alamat lokal Vite (biasanya `http://localhost:5173`), lalu arahkan *Window Capture* OBS / TikTok Live Studio ke area panggung vertikal 9:16.

### Verifikasi Typecheck & Build Produksi
Sebelum *push* ke GitHub atau sebelum mulai live, selalu pastikan tidak ada error TypeScript maupun build:
```bash
npm run typecheck
npm run build
```

---

## 📂 Struktur Folder Singkat

```text
├── client/                 # Aplikasi 3D Three.js, HUD LiveOverlay, & OperatorPanel
│   ├── public/gifts/       # Aset ikon PNG gift (buket, mawar, donat, jari-hati, tiktok)
│   └── src/
├── server/                 # Backend Socket.IO, AI HRD, antrean gameState, & Edge-TTS
│   ├── .env.example        # Template konfigurasi environment
│   └── src/
├── .gitignore              # Proteksi file sensitif (.env) & folder berat (node_modules, dist)
└── package.json            # Konfigurasi monorepo workspace
```