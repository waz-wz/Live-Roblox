import { useEffect, useRef, useState } from 'react';
import { playSfx } from '../audio/sfxEngine';
import { useGameStore } from '../store/gameStore';
import type { ChaosEventType, LanyardToastItem, StageFxType } from '../types/game';

interface StampConfig {
  id: string;
  label: string;
  sublabel: string;
  borderClass: string;
  bgClass: string;
  textClass: string;
}

function getStampForFx(fxType: StageFxType): StampConfig | null {
  switch (fxType) {
    case 'hired':
      return {
        id: '',
        label: 'HIRED!',
        sublabel: 'RESMI JADI BUDAK KORPORAT SCBD',
        borderClass: 'border-emerald-400',
        bgClass: 'bg-emerald-950/90',
        textClass: 'text-emerald-300',
      };
    case 'rejected_trapdoor':
      return {
        id: '',
        label: 'GAGAL ATS',
        sublabel: 'TERJUN KE LUBANG PENGANGGURAN!',
        borderClass: 'border-rose-500',
        bgClass: 'bg-rose-950/90',
        textClass: 'text-rose-300',
      };
    case 'rejected_eject':
      return {
        id: '',
        label: 'GAGAL ATS',
        sublabel: 'TERPENTAL KELUAR ATAP SCBD!',
        borderClass: 'border-rose-500',
        bgClass: 'bg-rose-950/90',
        textClass: 'text-rose-300',
      };
    case 'rejected_giant_fist':
      return {
        id: '',
        label: 'DITOLAK!',
        sublabel: 'KENA TINJU RAKSASA HRD SCBD!',
        borderClass: 'border-rose-500',
        bgClass: 'bg-rose-950/90',
        textClass: 'text-rose-300',
      };
    case 'rejected_cv_crush':
      return {
        id: '',
        label: 'DITOLAK!',
        sublabel: 'DIGEPREK STEMPEL RAKSASA HRD!',
        borderClass: 'border-rose-500',
        bgClass: 'bg-rose-950/90',
        textClass: 'text-rose-300',
      };
    case 'rejected_crane_hook':
      return {
        id: '',
        label: 'GAGAL ATS',
        sublabel: 'DIANGKUT PAKSA CRANE PROYEK!',
        borderClass: 'border-rose-500',
        bgClass: 'bg-rose-950/90',
        textClass: 'text-rose-300',
      };
    case 'rejected_tornado_spin':
      return {
        id: '',
        label: 'GAGAL ATS',
        sublabel: 'TERSAPU ANGIN TORNADO SCBD!',
        borderClass: 'border-rose-500',
        bgClass: 'bg-rose-950/90',
        textClass: 'text-rose-300',
      };
    case 'rejected_ufo_abduct':
      return {
        id: '',
        label: 'GAGAL ATS',
        sublabel: 'DITARIK UFO KELUAR ORBIT!',
        borderClass: 'border-rose-500',
        bgClass: 'bg-rose-950/90',
        textClass: 'text-rose-300',
      };
    case 'rejected_bowling_strike':
      return {
        id: '',
        label: 'GAGAL ATS',
        sublabel: 'STRIKE KELUAR SCBD!',
        borderClass: 'border-rose-500',
        bgClass: 'bg-rose-950/90',
        textClass: 'text-rose-300',
      };
    case 'magang_unpaid':
      return {
        id: '',
        label: 'MAGANG UNPAID',
        sublabel: 'SELAMAT MENYAPU TANPA GAJI!',
        borderClass: 'border-amber-400',
        bgClass: 'bg-amber-950/90',
        textClass: 'text-amber-300',
      };
    case 'ordal':
      return {
        id: '',
        label: 'JALUR ORDAL',
        sublabel: 'TITIPAN KOMISARIS • AUTO LOLOS!',
        borderClass: 'border-yellow-300',
        bgClass: 'bg-yellow-950/90',
        textClass: 'text-yellow-200',
      };
    case 'spill_aib':
      return {
        id: '',
        label: 'SPILL AIB!',
        sublabel: '1 STAF KUBIKEL KENA SP3 INSTAN!',
        borderClass: 'border-orange-400',
        bgClass: 'bg-orange-950/90',
        textClass: 'text-orange-200',
      };
    case 'phk_massal':
      return {
        id: '',
        label: 'PHK MASSAL!',
        sublabel: 'KOMISARIS UTAMA BARU MENGAMUK!',
        borderClass: 'border-red-400',
        bgClass: 'bg-red-950/95',
        textClass: 'text-red-200',
      };
    case 'hrd_rage':
      return {
        id: '',
        label: 'HRD NGAMUK!',
        sublabel: 'KESABARAN 0% • KANTOR BERGETAR!',
        borderClass: 'border-red-500',
        bgClass: 'bg-red-950/95',
        textClass: 'text-red-200',
      };
    default:
      return null;
  }
}

interface GiftLegendMeta {
  id: string;
  iconSrc: string;
  alt: string;
  label: string;
  borderClass: string;
  labelClass: string;
}

const GIFT_LEGEND_ITEMS: GiftLegendMeta[] = [
  {
    id: 'buket',
    iconSrc: '/gifts/buket.png',
    alt: 'Buket',
    label: 'Salting',
    borderClass: 'border-pink-300/60',
    labelClass: 'text-pink-200',
  },
  {
    id: 'mawar',
    iconSrc: '/gifts/mawar.png',
    alt: 'Mawar',
    label: 'Skip',
    borderClass: 'border-emerald-400/55',
    labelClass: 'text-emerald-200',
  },
  {
    id: 'jari-hati',
    iconSrc: '/gifts/jari-hati.png',
    alt: 'Jari Hati',
    label: 'Ordal',
    borderClass: 'border-amber-400/60',
    labelClass: 'text-yellow-200',
  },
  {
    id: 'tiktok',
    iconSrc: '/gifts/tiktok.png',
    alt: 'TikTok',
    label: 'Spill Aib',
    borderClass: 'border-cyan-400/60',
    labelClass: 'text-cyan-200',
  },
  {
    id: 'donat',
    iconSrc: '/gifts/donat.png',
    alt: 'Donat',
    label: 'PHK',
    borderClass: 'border-rose-400/60',
    labelClass: 'text-rose-200',
  },
];

const AVATAR_FALLBACK_COLORS = [
  'from-sky-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-fuchsia-500 to-pink-600',
  'from-violet-500 to-indigo-600',
  'from-rose-500 to-red-600',
];

function extractInitials(username: string): string {
  const clean = username.replace(/^@+/, '').trim();
  if (!clean) return 'SC';
  const parts = clean.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function pickAvatarGradient(username: string): string {
  let h = 2166136261;
  for (let i = 0; i < username.length; i += 1) {
    h ^= username.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return AVATAR_FALLBACK_COLORS[(h >>> 0) % AVATAR_FALLBACK_COLORS.length];
}

function ViewerAvatar({
  username,
  profilePictureUrl,
  sizeClass,
}: {
  username: string;
  profilePictureUrl?: string;
  sizeClass: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const cleanUrl = (profilePictureUrl ?? '').trim();
  const showImage = cleanUrl.length > 0 && failedUrl !== cleanUrl;

  if (showImage) {
    return (
      <img
        src={cleanUrl}
        alt={`@${username}`}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(cleanUrl)}
        className={`${sizeClass} shrink-0 rounded-full object-cover ring-2 ring-sky-300/90 shadow-md`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${pickAvatarGradient(
        username
      )} font-black tracking-tight text-white ring-2 ring-white/80 shadow-md`}
    >
      {extractInitials(username)}
    </div>
  );
}

function getChaosBannerMeta(
  type: ChaosEventType,
  likeTargetSnapshot: number
): {
  text: string;
  borderClass: string;
  bgClass: string;
  textClass: string;
} {
  const targetNum = likeTargetSnapshot > 0 ? likeTargetSnapshot : 1000;
  switch (type) {
    case 'DISCO_PULANG':
      return {
        text: '🕺 SOLIDARITAS TIM PENUH! DISKO JAM PULANG — KESABARAN HRD +20%',
        borderClass: 'border-fuchsia-400',
        bgClass: 'bg-gradient-to-r from-fuchsia-950/95 via-purple-950/95 to-cyan-950/95',
        textClass: 'text-fuchsia-200',
      };
    case 'BONUS_RAIN':
      return {
        text: '💸 SOLIDARITAS TIM PENUH! HUJAN BONUS — BUFF HRD AGAK BAIK AKTIF (1 PELAMAR)!',
        borderClass: 'border-amber-300',
        bgClass: 'bg-gradient-to-r from-emerald-950/95 via-amber-950/95 to-emerald-950/95',
        textClass: 'text-yellow-200',
      };
    case 'BLACKOUT_SLAM':
      return {
        text: '⚡ WOY BELUM BAYAR TOKEN LISTRIK SCBD!',
        borderClass: 'border-red-400',
        bgClass: 'bg-gradient-to-r from-zinc-950/95 via-red-950/95 to-zinc-950/95',
        textClass: 'text-amber-200',
      };
  }
}

export function LiveOverlay() {
  const hrdPatience = useGameStore((s) => s.hrdPatience);
  const queueLength = useGameStore((s) => s.queue.length);
  const currentApplicant = useGameStore((s) => s.currentApplicant);
  const preOutcomeZoom = useGameStore((s) => s.preOutcomeZoom);
  const activeTurn = useGameStore((s) => s.activeTurn);
  const hrdBreak = useGameStore((s) => s.hrdBreak);
  const hrdBreakVisual = useGameStore((s) => s.hrdBreakVisual);
  const dialogueBanner = useGameStore((s) => s.dialogueBanner);
  const lastFxEvent = useGameStore((s) => s.lastFxEvent);
  const likeProgress = useGameStore((s) => s.likeProgress);
  const likeTarget = useGameStore((s) => s.likeTarget);
  const chaosQueued = useGameStore((s) => s.chaosQueued);
  const activeChaos = useGameStore((s) => s.activeChaos);
  const chaosVisual = useGameStore((s) => s.chaosVisual);
  const kindHrdBuffRemaining = useGameStore((s) => s.kindHrdBuffRemaining);
  const lanyardQueueLength = useGameStore((s) => s.lanyardQueue.length);
  const shiftLanyardQueue = useGameStore((s) => s.shiftLanyardQueue);
  const spillQueued = useGameStore((s) => s.spillQueued);
  const pendingSpillCount = useGameStore((s) => s.pendingSpillCount);
  const pendingSpillSender = useGameStore((s) => s.pendingSpillSender);
  const activeSpill = useGameStore((s) => s.activeSpill);
  const bouquetQueuedToast = useGameStore((s) => s.bouquetQueuedToast);
  const setBouquetQueuedToast = useGameStore((s) => s.setBouquetQueuedToast);

  const [activeStamp, setActiveStamp] = useState<StampConfig | null>(null);
  const [activeLanyard, setActiveLanyard] = useState<LanyardToastItem | null>(null);
  const [spillToastVisible, setSpillToastVisible] = useState(false);
  const [bouquetToastSender, setBouquetToastSender] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const lastFxIdRef = useRef<string | null>(null);
  const stampTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lanyardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spillToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bouquetToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!spillQueued || spillToastTimerRef.current) {
      return;
    }
    setSpillToastVisible(true);
    spillToastTimerRef.current = setTimeout(() => {
      spillToastTimerRef.current = null;
      setSpillToastVisible(false);
    }, 3500);
  }, [spillQueued]);

  // Bouquet toast when queued - auto dismiss after 3s without touching 3D bouquetVisual/camera
  useEffect(() => {
    if (!bouquetQueuedToast) {
      return;
    }
    setBouquetToastSender(bouquetQueuedToast.sender);
    if (bouquetToastTimerRef.current) {
      clearTimeout(bouquetToastTimerRef.current);
    }
    bouquetToastTimerRef.current = setTimeout(() => {
      bouquetToastTimerRef.current = null;
      setBouquetToastSender(null);
      setBouquetQueuedToast(null);
    }, 3000);
  }, [bouquetQueuedToast, setBouquetQueuedToast]);

  const isBreakMode = Boolean(hrdBreak?.active || hrdBreakVisual);

  useEffect(() => {
    if (!isBreakMode) return;
    setNowTick(Date.now());
    const id = setInterval(() => {
      setNowTick(Date.now());
    }, 400);
    return () => clearInterval(id);
  }, [isBreakMode]);

  // Timer stempel disimpan di ref agar event tanpa stempel tidak membatalkan
  // timer stempel yang sedang tampil, dan otomatis bersih saat queue di-clear.
  useEffect(() => {
    if (!lastFxEvent) {
      lastFxIdRef.current = null;
      if (stampTimerRef.current) {
        clearTimeout(stampTimerRef.current);
        stampTimerRef.current = null;
      }
      setActiveStamp(null);
      return;
    }

    if (lastFxEvent.id === lastFxIdRef.current) {
      return;
    }
    lastFxIdRef.current = lastFxEvent.id;

    // SPILL AIB tidak pernah di-render dari lastFxEvent: stempel hanya muncul
    // saat activeSpill benar-benar aktif berjalan di stage (see effect below),
    // tidak ikut muncul saat interview/outcome/HRD break lain sedang berjalan.
    if (lastFxEvent.type === 'spill_aib') {
      return;
    }

    const cfg = getStampForFx(lastFxEvent.type);
    if (!cfg) return;

    const stampId = lastFxEvent.id;
    if (stampTimerRef.current) {
      clearTimeout(stampTimerRef.current);
      stampTimerRef.current = null;
    }
    setActiveStamp({ ...cfg, id: stampId });
    stampTimerRef.current = setTimeout(() => {
      stampTimerRef.current = null;
      setActiveStamp((curr) => (curr?.id === stampId ? null : curr));
    }, 2000);
  }, [lastFxEvent]);

  // Stempel SPILL AIB! hanya muncul saat activeSpill benar-benar aktif berjalan
  // di stage — tidak pernah dari lastFxEvent (interview/outcome/HRD break lain aman).
  useEffect(() => {
    if (!activeSpill) {
      return;
    }
    const cfg = getStampForFx('spill_aib');
    if (!cfg) return;

    const stampId = `spill-${activeSpill.spillId}`;
    if (stampTimerRef.current) {
      clearTimeout(stampTimerRef.current);
      stampTimerRef.current = null;
    }
    setActiveStamp({ ...cfg, id: stampId });
    stampTimerRef.current = setTimeout(() => {
      stampTimerRef.current = null;
      setActiveStamp((curr) => (curr?.id === stampId ? null : curr));
    }, 2000);
  }, [activeSpill]);

  // Anti-Spam 2D SCBD Lanyard Card Queue (2.2s per card, ZERO TTS, Web Audio tap-card SFX only)
  useEffect(() => {
    if (activeLanyard || lanyardQueueLength === 0) {
      return;
    }
    const nextCard = shiftLanyardQueue();
    if (!nextCard) {
      return;
    }
    setActiveLanyard(nextCard);
    void playSfx('follow_lanyard', useGameStore.getState().audioUnlocked);

    if (lanyardTimerRef.current) {
      clearTimeout(lanyardTimerRef.current);
    }
    lanyardTimerRef.current = setTimeout(() => {
      lanyardTimerRef.current = null;
      setActiveLanyard(null);
    }, 2200);
  }, [activeLanyard, lanyardQueueLength, shiftLanyardQueue]);

  useEffect(() => {
    return () => {
      if (stampTimerRef.current) clearTimeout(stampTimerRef.current);
      if (lanyardTimerRef.current) clearTimeout(lanyardTimerRef.current);
      if (spillToastTimerRef.current) clearTimeout(spillToastTimerRef.current);
    };
  }, []);

  const patience = Math.max(0, Math.min(100, Math.round(hrdPatience)));
  const isDanger = patience <= 30;
  const isWarning = patience > 30 && patience <= 60;

  const bannerIsApplicant = dialogueBanner?.speaker === 'APPLICANT';
  const showApplicantCommentCard = Boolean(
    currentApplicant &&
      !isBreakMode &&
      !bannerIsApplicant &&
      activeTurn?.phase !== 'OUTCOME' &&
      !preOutcomeZoom
  );

  const breakRemainSeconds = (() => {
    if (hrdBreakVisual?.phase === 'CHILL_AT_BALCONY') {
      return Math.max(1, Math.ceil((hrdBreakVisual.chillEndsAtMs - nowTick) / 1000));
    }
    if (hrdBreakVisual?.phase === 'WALK_BACK_TO_DESK') {
      return 0;
    }
    if (hrdBreakVisual?.vipShortened || hrdBreak?.vipShortened) {
      return 2;
    }
    return hrdBreak?.chillSeconds ?? 12;
  })();
  const bannerAvatarUrl =
    dialogueBanner?.profilePictureUrl ??
    currentApplicant?.profilePictureUrl ??
    activeTurn?.profilePictureUrl;
  const bannerIsRoseSkip = Boolean(
    dialogueBanner?.isRoseSkip ||
      currentApplicant?.isRoseSkip ||
      activeTurn?.isRoseSkip
  );
  const bannerIsFollower = Boolean(
    dialogueBanner?.isFollower ||
      currentApplicant?.isFollower ||
      activeTurn?.isFollower
  );
  const cardIsFollower = Boolean(
    currentApplicant?.isFollower || activeTurn?.isFollower
  );

  const safeLikeTarget = Math.max(1, likeTarget || 1000);
  const clampedLikeProgress = Math.max(0, likeProgress);
  const likeRatio = Math.min(1, clampedLikeProgress / safeLikeTarget);
  const likePercent = chaosQueued ? 100 : Math.round(likeRatio * 100);
  const isLikeNearFull = chaosQueued || likeRatio >= 0.9;
  const showKindHrdBuff = Boolean(
    kindHrdBuffRemaining > 0 || activeTurn?.hasKindHrdBuff
  );

  const currentChaos = chaosVisual ?? activeChaos;
  const chaosBannerMeta = currentChaos
    ? getChaosBannerMeta(
        currentChaos.type,
        currentChaos.likeTargetSnapshot || safeLikeTarget
      )
    : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between overflow-hidden select-none">
      {/* TOP HEADER AREA: top-8 (+24px dari top-2) agar aman di bawah UI native TikTok Live */}
      <div className="absolute inset-x-0 top-8 flex flex-col gap-1 px-2.5">
        {/* Baris 1: Instruksi Ajakan Komen Bebas (Besar, Kontras Tinggi, Glow Tipis) +18% */}
        <div className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-400/80 bg-slate-950/90 px-2.5 py-0.5 text-center shadow-[0_0_14px_rgba(56,189,248,0.35)] backdrop-blur-md">
          <span className="shrink-0 rounded bg-amber-400 px-2 py-1 text-[12.5px] leading-none font-black tracking-tight text-zinc-950 shadow-xs">
            KOMEN BEBAS:
          </span>
          <span className="text-[13.5px] leading-none font-extrabold tracking-tight text-white">
            Tulis Posisi &amp; Gaji Impianmu!
          </span>
        </div>

        {/* Baris 2: Status HRD & Antrean +18% */}
        <div className="flex w-full items-center gap-2 rounded-lg border border-white/20 bg-slate-950/90 px-3 py-1.5 shadow-md backdrop-blur-md">
          <span
            className={`shrink-0 text-[12.5px] leading-none font-black tracking-tight uppercase ${
              isDanger ? 'text-rose-400' : 'text-zinc-100'
            }`}
          >
            Kesabaran HRD
          </span>
          <div className="h-3.5 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-900/95 ring-1 ring-white/20 shadow-[inset_0_1px_4px_rgba(0,0,0,0.85)]">
            <div
              className={`h-full rounded-full transition-all duration-300 shadow-[inset_0_1px_2px_rgba(255,255,255,0.55)] ${
                isDanger
                  ? 'bg-gradient-to-r from-red-600 via-rose-500 to-orange-400 animate-patience-danger'
                  : isWarning
                    ? 'bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-300'
                    : 'bg-gradient-to-r from-emerald-500 via-lime-400 to-emerald-300'
              }`}
              style={{ width: `${patience}%` }}
            />
          </div>
          <span className="shrink-0 font-mono text-[13.5px] leading-none font-black text-white">
            {patience}%
          </span>
          <span className="shrink-0 rounded-md border border-sky-400/60 bg-sky-500/25 px-2 py-1 font-mono text-[12.5px] leading-none font-black text-sky-100 uppercase">
            ANTRE: <span className="text-white">{queueLength}</span>
          </span>
        </div>

        {/* Baris 3: Boss Bar Solidaritas Tim */}
        <div
          className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 shadow-md backdrop-blur-md transition-colors ${
            chaosQueued
              ? 'border-amber-300/90 bg-teal-950/92 shadow-[0_0_14px_rgba(45,212,191,0.45)]'
              : 'border-teal-400/55 bg-slate-950/90'
          }`}
        >
          <span className="shrink-0 text-[13px] leading-none">🤝</span>
          <span
            className={`shrink-0 text-[11px] leading-none font-black tracking-wide uppercase ${
              chaosQueued
                ? 'animate-pulse text-amber-200'
                : 'text-teal-200'
            }`}
          >
            {chaosQueued ? '⚡ SOLIDARITAS TIM PENUH!' : 'SOLIDARITAS TIM'}
          </span>
          <div
            className={`h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-900/95 ring-1 ring-teal-300/30 ${
              isLikeNearFull ? 'animate-like-pulse' : ''
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-200 shadow-[inset_0_1px_2px_rgba(255,255,255,0.6)] ${
                chaosQueued
                  ? 'bg-gradient-to-r from-cyan-300 via-teal-300 to-amber-300'
                  : 'bg-gradient-to-r from-cyan-500 via-teal-400 to-emerald-400'
              }`}
              style={{ width: `${likePercent}%` }}
            />
          </div>
          <span className="shrink-0 font-mono text-[10.5px] leading-none font-black text-white">
            {clampedLikeProgress} / {safeLikeTarget}
          </span>
        </div>

        {/* Toast Spill Aib Antrian */}
        {spillToastVisible && pendingSpillSender && (
          <div className="mt-2.5 flex w-full items-center justify-center rounded-lg border border-orange-400/80 bg-orange-950/92 px-2.5 py-1 shadow-md backdrop-blur-md">
            <span className="text-center text-[11.5px] leading-tight font-extrabold tracking-tight text-orange-100">
              🚨 LAPORAN CEPU MASUK DARI @{(pendingSpillSender ?? '').replace(/^@+/, '')} — SIAP BONGKAR AIB!
            </span>
          </div>
        )}

        {/* Toast Buket Salting */}
        {bouquetToastSender && (
          <div className="mt-2.5 flex w-full items-center justify-center rounded-lg border border-pink-300/80 bg-zinc-950/94 px-2.5 py-1 shadow-md backdrop-blur-md animate-pulse">
            <span className="text-center text-[11.5px] leading-tight font-extrabold tracking-tight text-pink-100">
              💐 @{bouquetToastSender.replace(/^@+/, '')} KIRIM BUKET! BU HRD MULAI SALTING...
            </span>
          </div>
        )}



        {/* Kartu Breaking News Spill Aib */}
        {activeSpill && (
          <div className="mt-2.5 flex w-full items-center justify-center">
            <div
              key={activeSpill.spillId}
              className="w-full overflow-hidden rounded-lg border-2 border-red-400 bg-zinc-950/94 shadow-[0_8px_24px_rgba(0,0,0,0.85),0_0_16px_rgba(239,68,68,0.45)] backdrop-blur-md"
            >
              <div className="flex items-center justify-center bg-red-600 px-2.5 py-1 animate-pulse">
                <span className="text-center text-[12px] leading-none font-black tracking-wide text-white uppercase">
                  🚨 BREAKING NEWS: LAMBE SCBD
                </span>
              </div>
              <div className="px-2.5 py-1.5 text-center">
                <p className="text-[10.5px] leading-tight font-extrabold text-zinc-300">
                  {activeSpill.isKarmaSelfEject
                    ? `KARMA CEPU: @${activeSpill.senderUsername}`
                    : `Cepu: @${activeSpill.senderUsername} • Korban: @${activeSpill.victimUsername}`}
                </p>
                <p className="mt-0.5 text-[12px] leading-snug font-black text-white">
                  {activeSpill.aibHeadline}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Baris 4: 4 Pill Gift PNG Asli TikTok */}
        <div className="grid w-full grid-cols-4 gap-1.5">
          {GIFT_LEGEND_ITEMS.map((item) => (
            <div
              key={item.id}
              className={`flex items-center justify-center gap-1 rounded-lg border bg-slate-950/90 px-1 py-0.5 shadow-sm backdrop-blur-md ${item.borderClass}`}
            >
              <img
                src={item.iconSrc}
                alt={item.alt}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="h-6 w-6 shrink-0 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
              />
              <span
                className={`text-[10.5px] leading-none font-extrabold tracking-tight whitespace-nowrap ${item.labelClass}`}
              >
                {item.label}
              </span>
            </div>
          ))}
        </div>

        {/* Badge Kecil ✨ BUFF HRD BAIK (Aktif untuk 1 Pelamar Berikutnya setelah Hujan Bonus) */}
        {showKindHrdBuff && (
          <div className="mt-0.5 flex justify-start">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/90 bg-gradient-to-r from-emerald-900/95 via-amber-900/95 to-emerald-900/95 px-2.5 py-0.5 text-[10px] leading-none font-black tracking-wide text-yellow-200 uppercase shadow-[0_4px_12px_rgba(250,204,21,0.35)]">
              <span>✨ BUFF HRD BAIK</span>
            </span>
          </div>
        )}
      </div>

      {/* BANNER TENGAH ATAS SEMENTARA — GACHA CHAOS 1000 LIKE */}
      {chaosBannerMeta && currentChaos && (
        <div className="pointer-events-none absolute inset-x-3 top-[22.5%] z-20 flex justify-center">
          <div
            key={currentChaos.chaosId}
            className={`animate-chaos-banner rounded-xl border-2 px-3 py-2 text-center shadow-[0_10px_28px_rgba(0,0,0,0.85),0_0_18px_rgba(250,204,21,0.32)] backdrop-blur-md ${chaosBannerMeta.borderClass} ${chaosBannerMeta.bgClass}`}
          >
            <p
              className={`text-outline-tiktok text-[12.5px] leading-snug font-black tracking-wide uppercase ${chaosBannerMeta.textClass}`}
            >
              {chaosBannerMeta.text}
            </p>
          </div>
        </div>
      )}

      {/* ANIMASI 2D KARTU LANYARD KARYAWAN SCBD (POJOK KANAN ATAS — ANTI-SPAM 2.2s, BEBAS WAJAH HRD & KARTU KIRI) */}
      {activeLanyard && (
        <div
          key={activeLanyard.id}
          className="animate-lanyard-drop pointer-events-none absolute top-[21.5%] right-2.5 z-15 flex w-[154px] flex-col items-center"
        >
          {/* Tali Lanyard Biru-Emas + Klip Besi ID Card */}
          <div className="relative flex h-5 w-full justify-center">
            <div className="h-6 w-1.5 -translate-x-2 rotate-[-16deg] rounded-full bg-gradient-to-b from-blue-500 to-amber-400 shadow-xs" />
            <div className="h-6 w-1.5 translate-x-2 rotate-[16deg] rounded-full bg-gradient-to-b from-blue-500 to-amber-400 shadow-xs" />
            <div className="absolute bottom-0 h-2 w-5 rounded-xs border border-amber-200/80 bg-zinc-300 shadow-xs" />
          </div>

          {/* Fisik Kartu ID Karyawan SCBD */}
          <div className="w-full overflow-hidden rounded-xl border-2 border-amber-300/90 bg-slate-950/94 shadow-[0_10px_24px_rgba(0,0,0,0.82),0_0_14px_rgba(59,130,246,0.35)] backdrop-blur-md">
            <div className="flex items-center justify-between bg-gradient-to-r from-blue-700 via-sky-600 to-amber-500 px-2 py-0.5">
              <span className="text-[8px] leading-tight font-black tracking-wider text-white uppercase">
                🪪 ID CARD SCBD
              </span>
              <span className="h-1.5 w-4 rounded-full bg-slate-950/70" />
            </div>

            {activeLanyard.kind === 'single' ? (
              <div className="flex items-center gap-2 px-2 py-2">
                <ViewerAvatar
                  username={activeLanyard.username}
                  profilePictureUrl={activeLanyard.profilePictureUrl}
                  sizeClass="h-8 w-8 text-[11px]"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[10.5px] leading-tight font-black text-white">
                    @{activeLanyard.username}
                  </div>
                  <span className="mt-0.5 inline-block rounded bg-gradient-to-r from-amber-400 to-yellow-300 px-1.5 py-0.5 text-[8px] leading-none font-black tracking-tight text-zinc-950 uppercase shadow-xs">
                    RESMI ANAK SCBD
                  </span>
                </div>
              </div>
            ) : (
              <div className="px-2.5 py-2 text-center">
                <div className="text-[11px] leading-tight font-black text-amber-300">
                  +{activeLanyard.extraCount} Anak Baru SCBD Resmi Gabung!
                </div>
                <div className="mt-0.5 truncate text-[8.5px] font-bold text-sky-200">
                  Termasuk @{activeLanyard.latestUsername}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* KARTU KOMEN PELAMAR TUNGGAL — SAMPING KIRI PELAMAR (AMAN DI ATAS ZONA 28% & SUBTITLE) */}
      {showApplicantCommentCard && currentApplicant && (
        <div className="pointer-events-none absolute bottom-[43%] left-2.5 z-10 w-[40%] max-w-[185px]">
          <div className="relative rounded-xl border border-sky-400/75 bg-slate-950/90 px-2.5 py-2 shadow-[0_6px_22px_rgba(0,0,0,0.8),0_0_12px_rgba(56,189,248,0.28)] backdrop-blur-md">
            {/* Ekor speech bubble kecil mengarah ke kanan menuju pelamar */}
            <div className="absolute top-1/2 -right-2 h-0 w-0 -translate-y-1/2 border-y-[6px] border-l-[8px] border-y-transparent border-l-sky-400/80" />
            <div className="flex items-center gap-1.5">
              <ViewerAvatar
                username={currentApplicant.username}
                profilePictureUrl={currentApplicant.profilePictureUrl}
                sizeClass="h-7 w-7 text-[10px]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="truncate text-[11px] leading-tight font-black text-white">
                    @{currentApplicant.username}
                  </span>
                  {cardIsFollower && (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-300/90 bg-gradient-to-r from-blue-700 to-indigo-600 px-1.5 py-px text-[8px] leading-tight font-black tracking-wide text-amber-200 uppercase shadow-xs">
                      ⭐ FOLLOWER
                    </span>
                  )}
                </div>
                {Boolean(currentApplicant.isRoseSkip || activeTurn?.isRoseSkip) && (
                  <span className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-rose-300/75 bg-gradient-to-r from-rose-600 to-pink-500 px-1.5 py-px text-[8.5px] leading-tight font-black tracking-wide text-white uppercase">
                    <img
                      src="/gifts/mawar.png"
                      alt="Mawar"
                      className="h-3 w-3 shrink-0 object-contain"
                    />
                    <span>SKIP</span>
                  </span>
                )}
              </div>
            </div>
            <p className="mt-1.5 line-clamp-4 text-[11.5px] leading-snug font-bold break-words text-sky-50">
              &ldquo;{currentApplicant.comment}&rdquo;
            </p>
          </div>
        </div>
      )}

      {/* CENTER STAMP OVERLAY (ANIMASI STEMPEL JATUH MENGHENTAK) */}
      {activeStamp && (
        <div className="absolute inset-x-0 top-[37%] flex justify-center px-4">
          <div
            key={activeStamp.id}
            className={`animate-stamp-slam rounded-xl border-4 p-1 text-center shadow-[0_14px_34px_rgba(0,0,0,0.75)] ${activeStamp.borderClass} ${activeStamp.bgClass}`}
          >
            <div className={`rounded-lg border-2 border-dashed px-4 py-2 ${activeStamp.borderClass}`}>
              <div
                className={`text-outline-tiktok text-2xl font-black tracking-widest uppercase ${activeStamp.textClass}`}
              >
                {activeStamp.label}
              </div>
              <div className="mt-0.5 text-[10px] font-extrabold tracking-wider text-white uppercase">
                {activeStamp.sublabel}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DYNAMIC TIKTOK SUBTITLE — AMAN DI ATAS ZONA KOMENTAR 28% BAWAH */}
      <div className="pointer-events-none absolute inset-x-2.5 bottom-[30%] flex items-end justify-center">
        {dialogueBanner && (
          <div
            className={`w-full rounded-2xl border-2 px-3.5 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.85)] backdrop-blur-md ${
              dialogueBanner.speaker === 'HRD'
                ? 'border-rose-400 bg-rose-950/92 ring-1 ring-rose-300/35'
                : dialogueBanner.speaker === 'SYSTEM'
                  ? 'border-amber-400 bg-zinc-950/94 ring-1 ring-amber-300/35'
                  : 'border-sky-400 bg-slate-950/92 ring-1 ring-sky-300/35'
            }`}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {bannerIsApplicant && (
                  <ViewerAvatar
                    username={dialogueBanner.username}
                    profilePictureUrl={bannerAvatarUrl}
                    sizeClass="h-8.5 w-8.5 text-[12px]"
                  />
                )}
                {bannerIsApplicant && bannerIsRoseSkip && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-300/80 bg-gradient-to-r from-rose-600 to-pink-500 px-2 py-0.5 text-[10px] leading-none font-black tracking-wide text-white uppercase shadow-sm">
                    <img
                      src="/gifts/mawar.png"
                      alt="Mawar"
                      className="h-3.5 w-3.5 shrink-0 object-contain"
                    />
                    <span>SKIP ANTREAN</span>
                  </span>
                )}
                {bannerIsApplicant && bannerIsFollower && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-amber-300/85 bg-gradient-to-r from-blue-700 to-indigo-600 px-1.5 py-0.5 text-[9.5px] leading-none font-black tracking-wide text-amber-200 uppercase shadow-sm">
                    ⭐ FOLLOWER
                  </span>
                )}
                <span
                  className={`truncate rounded-md px-2.5 py-1 text-[11.5px] leading-none font-black tracking-wider uppercase shadow-sm ${
                    dialogueBanner.speaker === 'HRD'
                      ? 'bg-rose-500 text-white'
                      : dialogueBanner.speaker === 'SYSTEM'
                        ? 'bg-amber-400 text-zinc-950'
                        : 'bg-sky-400 text-zinc-950'
                  }`}
                >
                  {dialogueBanner.speaker === 'HRD'
                    ? 'IBU HRD GALAK'
                    : dialogueBanner.speaker === 'SYSTEM'
                      ? '📢 PENGUMUMAN INTERKOM'
                      : `PELAMAR @${dialogueBanner.username}`}
                </span>
              </div>
              {dialogueBanner.jobTitle && (
                <span className="shrink-0 truncate rounded bg-yellow-400 px-2 py-0.5 text-[10.5px] leading-none font-black text-zinc-950 uppercase">
                  {dialogueBanner.jobTitle}
                </span>
              )}
            </div>
            <p
              className={`text-outline-tiktok text-center text-[17px] leading-snug font-black tracking-wide ${
                dialogueBanner.speaker === 'HRD'
                  ? 'text-yellow-200'
                  : dialogueBanner.speaker === 'SYSTEM'
                    ? 'text-amber-100'
                    : 'text-white'
              }`}
            >
              &ldquo;{dialogueBanner.text}&rdquo;
            </p>
          </div>
        )}

        {!dialogueBanner && isBreakMode && (
          <div className="w-full rounded-xl border-2 border-amber-400/90 bg-slate-950/92 px-3 py-2 text-center shadow-[0_8px_24px_rgba(0,0,0,0.85),0_0_14px_rgba(251,191,36,0.3)] ring-1 ring-amber-300/35 backdrop-blur-md">
            <p className="text-outline-tiktok text-[12.5px] leading-snug font-black tracking-tight text-amber-200 uppercase">
              ☕ BU HRD LAGI REHAT DI BALKON ({breakRemainSeconds} dtk) • KOMEN TETAP MASUK ANTREAN!
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
