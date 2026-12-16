import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  Bot,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Coffee,
  Flame,
  Gift,
  Heart,
  Loader2,
  MessageSquarePlus,
  Radio,
  Rocket,
  Save,
  Send,
  SkipForward,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  emitConnectDirectTikTok,
  emitConnectTikFinity,
  emitControlClear,
  emitControlSkip,
  emitDisconnectConnector,
  emitHrdRage,
  emitSetInputMode,
  emitSetLikeTarget,
  emitSimComment,
  emitSimFollow,
  emitSimGift,
  emitSimLike,
  emitSimOutcome,
  emitTestHrdBreak,
  emitTestSpillAib,
  emitTestBouquet,
  emitTriggerChaos,
  fetchLlmConfig,
  requestAndPlayHrdVoiceTest,
  saveLlmConfig,
  testLlmConfig,
} from '../lib/socket';
import { useGameStore } from '../store/gameStore';
import {
  GIFT_BUTTONS,
  type GiftButtonMeta,
  type InputMode,
  type LlmConfigPublicState,
  type LlmProviderMode,
  type RejectOutcomeType,
} from '../types/game';

const INPUT_MODES: InputMode[] = ['SIMULATOR', 'TIKFINITY_WS', 'DIRECT_TIKTOK'];
const LIKE_TARGET_PRESETS = [500, 1000, 2000, 5000] as const;
const RANDOM_FOLLOWER_BASES = [
  'rina_scbd',
  'dimas_sudirman',
  'nadia_kopisusu',
  'reza_pacificplace',
  'putri_senopati',
  'bagas_mrtdukuh',
  'sintia_audit',
  'fajar_startupscbd',
];

const GIFT_ICON_BY_ID: Record<string, string> = {
  rose: '/gifts/mawar.png',
  mawar: '/gifts/mawar.png',
  finger_heart: '/gifts/jari-hati.png',
  jalur_ordal: '/gifts/jari-hati.png',
  tiktok: '/gifts/tiktok.png',
  spill_aib: '/gifts/tiktok.png',
  doughnut: '/gifts/donat.png',
  phk_massal: '/gifts/donat.png',
};

function giftButtonClass(tone: GiftButtonMeta['tone']): string {
  switch (tone) {
    case 'positive':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20';
    case 'vip':
      return 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25';
    case 'chaos':
      return 'border-orange-500/30 bg-orange-500/10 text-orange-200 hover:bg-orange-500/20';
    case 'danger':
      return 'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25';
    default:
      return 'border-zinc-700 bg-zinc-800/80 text-zinc-200 hover:bg-zinc-700/80';
  }
}

const REJECT_TEST_BUTTONS: Array<{
  outcome: RejectOutcomeType;
  label: string;
  subtitle: string;
}> = [
  { outcome: 'REJECTED_TRAPDOOR', label: 'REJECTED_TRAPDOOR', subtitle: '1. Jatuh Lubang' },
  { outcome: 'REJECTED_EJECT', label: 'REJECTED_EJECT', subtitle: '2. Pegas Roket' },
  { outcome: 'REJECTED_GIANT_FIST', label: 'REJECTED_GIANT_FIST', subtitle: '3. Tinju Raksasa' },
  { outcome: 'REJECTED_CV_CRUSH', label: 'REJECTED_CV_CRUSH', subtitle: '4. Stempel DITOLAK' },
  { outcome: 'REJECTED_CRANE_HOOK', label: 'REJECTED_CRANE_HOOK', subtitle: '5. Capit Crane' },
  { outcome: 'REJECTED_TORNADO_SPIN', label: 'REJECTED_TORNADO_SPIN', subtitle: '6. Tornado Gasing' },
  { outcome: 'REJECTED_UFO_ABDUCT', label: 'REJECTED_UFO_ABDUCT', subtitle: '7. UFO Abduksi' },
  { outcome: 'REJECTED_BOWLING_STRIKE', label: 'REJECTED_BOWLING_STRIKE', subtitle: '8. Bowling Strike' },
];

function llmProviderBadge(mode?: LlmProviderMode): {
  label: string;
  className: string;
} {
  switch (mode) {
    case 'custom_openai':
      return {
        label: 'CUSTOM AI',
        className: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/30',
      };
    case 'gemini_fallback':
      return {
        label: 'GEMINI',
        className: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/30',
      };
    case 'local_only':
    default:
      return {
        label: 'LOKAL',
        className: 'bg-zinc-800 text-zinc-400 ring-1 ring-zinc-700',
      };
  }
}

export function OperatorPanel() {
  const [username, setUsername] = useState('budi_scbd');
  const [comment, setComment] = useState('');
  const [tikfinityUrl, setTikfinityUrl] = useState('ws://localhost:21213');
  const [tiktokUsername, setTiktokUsername] = useState('');
  const [customLikeTarget, setCustomLikeTarget] = useState('1000');

  // State Konfigurasi Otak AI (lipat/kompak)
  const [aiConfigOpen, setAiConfigOpen] = useState(false);
  const [llmInfo, setLlmInfo] = useState<LlmConfigPublicState | null>(null);
  const [llmBaseUrl, setLlmBaseUrl] = useState('');
  const [llmApiKey, setLlmApiKey] = useState('');
  const [llmModel, setLlmModel] = useState('gpt-4o-mini');
  const [clearSavedKey, setClearSavedKey] = useState(false);
  const [llmSaving, setLlmSaving] = useState(false);
  const [llmTesting, setLlmTesting] = useState(false);
  const [hrdVoiceTesting, setHrdVoiceTesting] = useState(false);
  const [llmNotice, setLlmNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const llmFormTouchedRef = useRef(false);

  const socketConnected = useGameStore((s) => s.socketConnected);
  const audioUnlocked = useGameStore((s) => s.audioUnlocked);
  const inputMode = useGameStore((s) => s.inputMode);
  const connectorStatus = useGameStore((s) => s.connectorStatus);
  const hrdPatience = useGameStore((s) => s.hrdPatience);
  const skippedSpamCount = useGameStore((s) => s.skippedSpamCount);
  const likeProgress = useGameStore((s) => s.likeProgress);
  const likeTarget = useGameStore((s) => s.likeTarget);
  const chaosQueued = useGameStore((s) => s.chaosQueued);
  const activeChaos = useGameStore((s) => s.activeChaos);
  const chaosVisual = useGameStore((s) => s.chaosVisual);
  const kindHrdBuffRemaining = useGameStore((s) => s.kindHrdBuffRemaining);
  const followerCount = useGameStore((s) => s.followerCount);
  const followerNpcs = useGameStore((s) => s.followerNpcs);
  const queue = useGameStore((s) => s.queue);
  const currentApplicant = useGameStore((s) => s.currentApplicant);
  const activeTurn = useGameStore((s) => s.activeTurn);
  const hrdBreak = useGameStore((s) => s.hrdBreak);
  const hrdBreakVisual = useGameStore((s) => s.hrdBreakVisual);
  const sequencerBusy = useGameStore((s) => s.sequencerBusy);
  const cubicleEmployees = useGameStore((s) => s.cubicleEmployees);
  const internEmployees = useGameStore((s) => s.internEmployees);
  const commissioner = useGameStore((s) => s.commissioner);
  const lastEventLog = useGameStore((s) => s.lastEventLog);

  const unlockAudio = useGameStore((s) => s.unlockAudio);
  const setInputMode = useGameStore((s) => s.setInputMode);

  const filledCubicles = cubicleEmployees.filter(Boolean).length;
  const filledInterns = internEmployees.filter(Boolean).length;
  const isHrdOnBreak = Boolean(hrdBreak?.active || hrdBreakVisual);
  const isChaosRunning = Boolean(activeChaos || chaosVisual);
  const isStageBusy = Boolean(
    sequencerBusy || activeTurn || isHrdOnBreak || isChaosRunning
  );

  const handleTestHrdVoice = async () => {
    if (hrdVoiceTesting || isStageBusy) return;
    setHrdVoiceTesting(true);
    try {
      await requestAndPlayHrdVoiceTest();
    } finally {
      setHrdVoiceTesting(false);
    }
  };
  const isCooldownNotice = Boolean(
    lastEventLog?.type === 'control' &&
      lastEventLog.message.startsWith('COOLDOWN 6s:')
  );

  const handleSubmitComment = (e: FormEvent) => {
    e.preventDefault();
    const trimmedComment = comment.trim();
    if (!trimmedComment) return;
    emitSimComment(username.trim() || 'pelamar_scbd', trimmedComment);
    setComment('');
  };

  const handleGiftClick = (giftName: string) => {
    const trimmedComment = comment.trim();
    emitSimGift(
      username.trim() || 'viewer_scbd',
      giftName,
      trimmedComment || undefined
    );
    if (trimmedComment) {
      setComment('');
    }
  };

  const handleModeChange = (mode: InputMode) => {
    setInputMode(mode);
    emitSetInputMode(mode);
  };

  useEffect(() => {
    setCustomLikeTarget(String(likeTarget));
  }, [likeTarget]);

  const handleApplyCustomLikeTarget = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(customLikeTarget));
    if (!Number.isFinite(parsed) || parsed < 10) return;
    emitSetLikeTarget(parsed);
  };

  const handleSimNewFollower = () => {
    const base =
      RANDOM_FOLLOWER_BASES[
        Math.floor(Math.random() * RANDOM_FOLLOWER_BASES.length)
      ];
    const suffix = Math.floor(10 + Math.random() * 899);
    const randomUser = `${base}_${suffix}`;
    setUsername(randomUser);
    emitSimFollow(randomUser);
  };

  useEffect(() => {
    let cancelled = false;
    fetchLlmConfig()
      .then((cfg) => {
        if (cancelled) return;
        setLlmInfo(cfg);
        if (!llmFormTouchedRef.current) {
          setLlmBaseUrl(cfg.baseUrl || '');
          setLlmModel(cfg.model || 'gpt-4o-mini');
        }
      })
      .catch(() => {
        // Server mungkin belum aktif saat halaman baru dibuka
      });
    return () => {
      cancelled = true;
    };
  }, [socketConnected]);

  const handleSaveLlmConfig = async (e: FormEvent) => {
    e.preventDefault();
    setLlmSaving(true);
    setLlmNotice(null);
    try {
      const res = await saveLlmConfig({
        baseUrl: llmBaseUrl.trim(),
        apiKey: llmApiKey.trim() || undefined,
        clearApiKey: clearSavedKey && !llmApiKey.trim(),
        model: llmModel.trim(),
      });
      if (res.config) {
        setLlmInfo(res.config);
        setLlmBaseUrl(res.config.baseUrl || '');
        setLlmModel(res.config.model || 'gpt-4o-mini');
      }
      if (res.ok) {
        setLlmApiKey('');
        setClearSavedKey(false);
        llmFormTouchedRef.current = false;
      }
      setLlmNotice({ ok: res.ok, text: res.message });
    } catch (err) {
      setLlmNotice({
        ok: false,
        text: `Gagal menyimpan: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setLlmSaving(false);
    }
  };

  const handleTestLlmConnection = async () => {
    setLlmTesting(true);
    setLlmNotice(null);
    try {
      const res = await testLlmConfig({
        baseUrl: llmBaseUrl.trim(),
        apiKey: llmApiKey.trim() || undefined,
        model: llmModel.trim() || undefined,
      });
      setLlmNotice({ ok: res.ok, text: res.message });
    } catch (err) {
      setLlmNotice({
        ok: false,
        text: `Tes koneksi gagal: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setLlmTesting(false);
    }
  };

  const providerBadge = llmProviderBadge(llmInfo?.providerMode);

  return (
    <aside className="flex h-full w-[420px] min-w-[350px] max-w-[46vw] shrink-0 flex-col overflow-hidden border-l border-zinc-800 bg-zinc-950/95 text-zinc-100">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div>
          <h1 className="text-xs font-bold tracking-wider text-zinc-100 uppercase">
            Operator &amp; Simulator
          </h1>
          <p className="text-[11px] text-zinc-400">
            PT. Maju Mundur SCBD • Tekan <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">H</kbd> hide/show
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            socketConnected
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30'
          }`}
        >
          {socketConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {socketConnected ? 'ONLINE' : 'OFFLINE'}
        </span>
      </div>

      {/* Scrollable control body */}
      <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto p-4">
        {/* Audio Engine Unlock + Tombol Kompak Test Suara HRD */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void unlockAudio()}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2.5 text-[11px] font-bold tracking-wide transition ${
              audioUnlocked
                ? 'bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-amber-500 text-zinc-950 hover:bg-amber-400 shadow-lg shadow-amber-500/20'
            }`}
          >
            {audioUnlocked ? (
              <Volume2 className="h-4 w-4 shrink-0" />
            ) : (
              <VolumeX className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate">
              {audioUnlocked ? 'AUDIO AKTIF' : 'AKTIFKAN AUDIO'}
            </span>
          </button>

          <button
            type="button"
            disabled={hrdVoiceTesting || isStageBusy}
            title={
              isStageBusy
                ? 'Tunggu giliran/rehat aktif selesai sebelum mengetes suara HRD'
                : 'Tes contoh kalimat galak Bu HRD (Edge-TTS + Web Audio FX)'
            }
            onClick={() => void handleTestHrdVoice()}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-2.5 py-2.5 text-[11px] font-bold tracking-wide text-rose-200 transition hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {hrdVoiceTesting ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-rose-300" />
            ) : (
              <span aria-hidden="true">🔊</span>
            )}
            <span className="truncate">
              {hrdVoiceTesting ? 'Memutar...' : 'Test Suara HRD'}
            </span>
          </button>
        </div>

        {/* Input Mode Switcher & Live Connectors */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
              <Radio className="h-3.5 w-3.5 text-sky-400" />
              Sumber Input Live
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                connectorStatus.state === 'connected'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : connectorStatus.state === 'connecting'
                    ? 'bg-amber-500/20 text-amber-300'
                    : connectorStatus.state === 'error'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {connectorStatus.state}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {INPUT_MODES.map((mode) => {
              const active = inputMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  title={mode}
                  onClick={() => handleModeChange(mode)}
                  className={`min-w-0 rounded-md px-1.5 py-1.5 text-center text-[9.5px] leading-tight font-bold tracking-tight whitespace-nowrap transition ${
                    active
                      ? 'bg-sky-500 text-zinc-950 shadow-sm'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  {mode}
                </button>
              );
            })}
          </div>

          {inputMode === 'TIKFINITY_WS' && (
            <div className="mt-2.5 space-y-2 rounded-md border border-zinc-800 bg-zinc-950/70 p-2">
              <label className="block text-[10px] font-semibold text-zinc-400">
                TikFinity WebSocket URL (Direkomendasikan)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={tikfinityUrl}
                  onChange={(e) => setTikfinityUrl(e.target.value)}
                  placeholder="ws://localhost:21213"
                  aria-label="TikFinity URL"
                  className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100 placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
                />
                {connectorStatus.mode === 'TIKFINITY_WS' &&
                (connectorStatus.state === 'connected' ||
                  connectorStatus.state === 'connecting') ? (
                  <button
                    type="button"
                    onClick={() => emitDisconnectConnector()}
                    className="rounded bg-rose-500/20 px-2.5 py-1 text-[10px] font-bold text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
                  >
                    Putus
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => emitConnectTikFinity(tikfinityUrl)}
                    className="rounded bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    Connect
                  </button>
                )}
              </div>
              <p className="text-[10px] leading-snug text-zinc-400">
                {connectorStatus.message}
              </p>
            </div>
          )}

          {inputMode === 'DIRECT_TIKTOK' && (
            <div className="mt-2.5 space-y-2 rounded-md border border-zinc-800 bg-zinc-950/70 p-2">
              <label className="block text-[10px] font-semibold text-zinc-400">
                Username TikTok Live (Direct Connector)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={tiktokUsername}
                  onChange={(e) => setTiktokUsername(e.target.value)}
                  placeholder="@username_tiktok"
                  aria-label="TikTok Username"
                  className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100 placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
                />
                {connectorStatus.mode === 'DIRECT_TIKTOK' &&
                (connectorStatus.state === 'connected' ||
                  connectorStatus.state === 'connecting') ? (
                  <button
                    type="button"
                    onClick={() => emitDisconnectConnector()}
                    className="rounded bg-rose-500/20 px-2.5 py-1 text-[10px] font-bold text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
                  >
                    Putus
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => emitConnectDirectTikTok(tiktokUsername)}
                    className="rounded bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    Connect
                  </button>
                )}
              </div>
              <p className="text-[10px] leading-snug text-zinc-400">
                {connectorStatus.message}
              </p>
            </div>
          )}
        </section>

        {/* Konfigurasi Otak AI (Lipat / Kompak, Hot-Swap tanpa restart) */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/60">
          <button
            type="button"
            onClick={() => setAiConfigOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-3 py-2.5 text-left transition hover:bg-zinc-800/40"
          >
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-300 uppercase">
              <Bot className="h-3.5 w-3.5 text-indigo-400" />
              Konfigurasi Otak AI
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${providerBadge.className}`}
              >
                {providerBadge.label}
              </span>
              {aiConfigOpen ? (
                <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </span>
          </button>

          {aiConfigOpen && (
            <form
              onSubmit={(e) => void handleSaveLlmConfig(e)}
              className="space-y-2 border-t border-zinc-800 px-3 pt-2.5 pb-3"
            >
              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-400">
                  Base URL (OpenAI-Compatible)
                </label>
                <input
                  type="text"
                  value={llmBaseUrl}
                  onChange={(e) => {
                    llmFormTouchedRef.current = true;
                    setLlmBaseUrl(e.target.value);
                  }}
                  placeholder="https://api.openai.com/v1 atau http://localhost:11434/v1"
                  aria-label="LLM Base URL"
                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                {llmInfo?.normalizedEndpoint && (
                  <p className="mt-0.5 truncate font-mono text-[9.5px] text-zinc-500">
                    → {llmInfo.normalizedEndpoint}
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[10px] font-semibold text-zinc-400">
                    API Key
                  </label>
                  {llmInfo?.hasApiKey && (
                    <button
                      type="button"
                      onClick={() => {
                        llmFormTouchedRef.current = true;
                        setLlmApiKey('');
                        setClearSavedKey((prev) => !prev);
                      }}
                      className={`text-[9.5px] font-semibold ${
                        clearSavedKey
                          ? 'text-rose-300 underline'
                          : 'text-zinc-400 hover:text-rose-300'
                      }`}
                    >
                      {clearSavedKey
                        ? 'Akan dihapus saat Simpan (Batal)'
                        : `Tersimpan (${llmInfo.apiKeyMasked}) • Hapus?`}
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={llmApiKey}
                  onChange={(e) => {
                    llmFormTouchedRef.current = true;
                    if (e.target.value) setClearSavedKey(false);
                    setLlmApiKey(e.target.value);
                  }}
                  placeholder={
                    clearSavedKey
                      ? 'API Key lama akan dihapus saat klik Simpan'
                      : llmInfo?.hasApiKey
                        ? `Kosongkan jika tetap memakai (${llmInfo.apiKeyMasked})`
                        : 'sk-... (opsional untuk Ollama lokal)'
                  }
                  aria-label="LLM API Key"
                  autoComplete="off"
                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-semibold text-zinc-400">
                  Model
                </label>
                <input
                  type="text"
                  value={llmModel}
                  onChange={(e) => {
                    llmFormTouchedRef.current = true;
                    setLlmModel(e.target.value);
                  }}
                  placeholder="gpt-4o-mini / deepseek-chat / gemini-2.5-flash"
                  aria-label="LLM Model"
                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button
                  type="submit"
                  disabled={llmSaving || llmTesting}
                  className="inline-flex items-center justify-center gap-1.5 rounded bg-indigo-500 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-indigo-400 disabled:opacity-50"
                >
                  {llmSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Simpan
                </button>
                <button
                  type="button"
                  disabled={llmSaving || llmTesting}
                  onClick={() => void handleTestLlmConnection()}
                  className="inline-flex items-center justify-center gap-1.5 rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
                >
                  {llmTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 text-sky-400" />
                  )}
                  Tes Koneksi
                </button>
              </div>

              {llmNotice && (
                <div
                  className={`rounded border px-2 py-1.5 text-[10px] leading-snug ${
                    llmNotice.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {llmNotice.text}
                </div>
              )}
            </form>
          )}
        </section>

        {/* Form Simulator Komentar */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
          <h2 className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-300 uppercase">
            <MessageSquarePlus className="h-3.5 w-3.5 text-sky-400" />
            Simulator Komentar
          </h2>
          <form onSubmit={handleSubmitComment} className="space-y-2">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username TikTok (cth: budi_scbd)"
              aria-label="Username"
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
            />
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Mau jadi Manager santai gaji 15 juta"
              aria-label="Comment"
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-500 px-3 py-2 text-xs font-bold text-zinc-950 shadow-sm transition hover:bg-sky-400"
            >
              <Send className="h-3.5 w-3.5" />
              Kirim Komentar Lamaran
            </button>
          </form>
        </section>

        {/* 4 Tombol Cepat Simulasi Gift Asli TikTok */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
          <h2 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-300 uppercase">
            <Gift className="h-3.5 w-3.5 text-amber-400" />
            Simulasi Gift Cepat
          </h2>
          <div className="grid grid-cols-2 gap-1.5">
            {GIFT_BUTTONS.map((gift) => {
              const iconSrc = GIFT_ICON_BY_ID[gift.id];
              return (
                <button
                  key={gift.id}
                  type="button"
                  onClick={() => handleGiftClick(gift.giftName)}
                  className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-left transition ${giftButtonClass(
                    gift.tone
                  )}`}
                >
                  {iconSrc && (
                    <img
                      src={iconSrc}
                      alt={gift.label}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="h-6 w-6 shrink-0 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold">{gift.label}</div>
                    <div className="text-[10px] opacity-75">{gift.hint}</div>
                  </div>
                </button>
              );
            })}
          </div>
          {isCooldownNotice && lastEventLog && (
            <div className="mt-2 rounded border border-orange-500/40 bg-orange-500/10 px-2.5 py-1.5 text-[10px] font-medium text-orange-200">
              {lastEventLog.message}
            </div>
          )}
        </section>

        {/* Engagement (Like & Follow) — LIKE CHALLENGE 1.000 Like + Auto Anak Baru SCBD */}
        <section className="rounded-lg border border-pink-500/30 bg-zinc-900/65 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-pink-200 uppercase">
              <Heart className="h-3.5 w-3.5 text-pink-400" />
              Engagement (Like &amp; Follow)
            </h2>
            <div className="flex items-center gap-1 text-[9.5px] font-bold">
              {kindHrdBuffRemaining > 0 && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300 ring-1 ring-amber-400/40">
                  ✨ Buff ({kindHrdBuffRemaining})
                </span>
              )}
              <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-sky-300 ring-1 ring-sky-400/30">
                🪪 {followerCount} ({followerNpcs.length}/6 3D)
              </span>
            </div>
          </div>

          {/* Mini Like Progress Bar */}
          <div className="mb-2 rounded-md border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5">
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="font-bold text-pink-300">
                {chaosQueued
                  ? '⚡ CHAOS SIAP MELEDAK!'
                  : isChaosRunning
                    ? `🎉 CHAOS AKTIF: ${(chaosVisual ?? activeChaos)?.type}`
                    : '❤️ Progress LIKE CHALLENGE'}
              </span>
              <span className="font-mono font-bold text-zinc-100">
                {likeProgress} / {likeTarget}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 via-fuchsia-500 to-amber-300 transition-all duration-200"
                style={{
                  width: `${chaosQueued ? 100 : Math.min(100, Math.round((likeProgress / Math.max(1, likeTarget)) * 100))}%`,
                }}
              />
            </div>
          </div>

          {/* Preset Target Like + Custom Input */}
          <div className="mb-2 space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-semibold text-zinc-400">
                Target Like:
              </span>
              <div className="grid flex-1 grid-cols-4 gap-1">
                {LIKE_TARGET_PRESETS.map((preset) => {
                  const active = likeTarget === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => emitSetLikeTarget(preset)}
                      className={`rounded px-1.5 py-1 font-mono text-[10px] font-bold transition ${
                        active
                          ? 'bg-pink-500 text-zinc-950 shadow-xs'
                          : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleApplyCustomLikeTarget} className="flex gap-1.5">
              <input
                type="number"
                min={10}
                max={100000}
                value={customLikeTarget}
                onChange={(e) => setCustomLikeTarget(e.target.value)}
                placeholder="Custom target (mis. 750)"
                aria-label="Custom Like Target"
                className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-100 placeholder-zinc-500 focus:border-pink-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded border border-pink-500/40 bg-pink-500/15 px-2.5 py-1 text-[10px] font-bold text-pink-200 transition hover:bg-pink-500/25"
              >
                Set Target
              </button>
            </form>
          </div>

          {/* Tombol Tes Cepat Like, Chaos, & Follow */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => emitSimLike(250)}
              className="flex items-center justify-center gap-1 rounded-md border border-pink-500/45 bg-pink-500/15 px-2 py-1.5 text-[11px] font-bold text-pink-200 transition hover:bg-pink-500/25"
            >
              ❤️ +250 Like
            </button>
            <button
              type="button"
              onClick={handleSimNewFollower}
              className="flex items-center justify-center gap-1 rounded-md border border-sky-400/45 bg-sky-500/15 px-2 py-1.5 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/25"
            >
              🪪 Tes Follow Baru
            </button>
            <button
              type="button"
              onClick={() => emitTriggerChaos('DISCO_PULANG')}
              className="flex items-center justify-center gap-1 rounded-md border border-fuchsia-400/40 bg-fuchsia-500/15 px-2 py-1.5 text-[10.5px] font-bold text-fuchsia-200 transition hover:bg-fuchsia-500/25"
            >
              🕺 Tes Disko
            </button>
            <button
              type="button"
              onClick={() => emitTriggerChaos('BONUS_RAIN')}
              className="flex items-center justify-center gap-1 rounded-md border border-amber-400/45 bg-amber-500/15 px-2 py-1.5 text-[10.5px] font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              💸 Tes Hujan Bonus
            </button>
            <button
              type="button"
              onClick={() => emitTriggerChaos('BLACKOUT_SLAM')}
              className="col-span-2 flex items-center justify-center gap-1 rounded-md border border-red-400/45 bg-red-500/15 px-2 py-1.5 text-[10.5px] font-bold text-red-200 transition hover:bg-red-500/25"
            >
              ⚡ Tes Mati Lampu
            </button>
          </div>
        </section>

        {/* Test Outcome & Efek 3D (6 Variasi Reject + Hired/Magang/Rage) */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
          <h2 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-300 uppercase">
            <Zap className="h-3.5 w-3.5 text-yellow-400" />
            Test Outcome &amp; Efek 3D
          </h2>
          <div className="grid grid-cols-2 gap-1.5">
            {REJECT_TEST_BUTTONS.map((btn, idx) => (
              <button
                key={btn.outcome}
                type="button"
                disabled={isStageBusy}
                title={
                  isStageBusy
                    ? 'Tunggu giliran aktif selesai atau klik Emergency Skip'
                    : btn.outcome
                }
                onClick={() => emitSimOutcome(btn.outcome, username.trim() || undefined)}
                className={`flex flex-col rounded-md border px-2.5 py-1.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  idx % 2 === 0
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                    : 'border-orange-500/40 bg-orange-500/15 text-orange-200 hover:bg-orange-500/25'
                }`}
              >
                <span className="flex items-center gap-1 text-[10px] font-bold">
                  {idx === 1 ? (
                    <Rocket className="h-3 w-3 shrink-0 text-orange-400" />
                  ) : (
                    <Trash2 className="h-3 w-3 shrink-0 text-rose-400" />
                  )}
                  <span className="truncate">{btn.label}</span>
                </span>
                <span className="text-[9.5px] opacity-75">{btn.subtitle}</span>
              </button>
            ))}
            <button
              type="button"
              disabled={isStageBusy}
              onClick={() => emitSimOutcome('HIRED', username.trim() || undefined)}
              className="flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-2 text-left text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Briefcase className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              HIRED
            </button>
            <button
              type="button"
              disabled={isStageBusy}
              onClick={() => emitSimOutcome('MAGANG_UNPAID', username.trim() || undefined)}
              className="flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-2 text-left text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              MAGANG_UNPAID
            </button>
            <button
              type="button"
              disabled={isStageBusy}
              onClick={() => emitSimOutcome('REJECTED_UFO_ABDUCT', username.trim() || undefined)}
              className="flex items-center gap-1.5 rounded-md border border-violet-500/50 bg-violet-500/15 px-2.5 py-2 text-left text-[11px] font-bold text-violet-200 transition hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-45"
            >
              🛸 Tes Reject UFO
            </button>
            <button
              type="button"
              disabled={isStageBusy}
              onClick={() => emitSimOutcome('REJECTED_BOWLING_STRIKE', username.trim() || undefined)}
              className="flex items-center gap-1.5 rounded-md border border-cyan-500/50 bg-cyan-500/15 px-2.5 py-2 text-left text-[11px] font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-45"
            >
              🎳 Tes Reject Bowling
            </button>
            <button
              type="button"
              disabled={isStageBusy}
              onClick={() => {
                const senderBases = ['cepu_scbd', 'lambe_kantor', 'mata_mata_hrd', 'gergaji_scbd'];
                const pick = senderBases[Math.floor(Math.random() * senderBases.length)];
                const randomSender = `${pick}_${Math.floor(10 + Math.random() * 899)}`;
                emitTestSpillAib(randomSender);
              }}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-md border border-orange-500/50 bg-orange-500/15 px-2.5 py-2 text-[11px] font-bold text-orange-200 transition hover:bg-orange-500/25 disabled:cursor-not-allowed disabled:opacity-45"
            >
              🚨 Tes Spill Aib
            </button>
            <button
              type="button"
              onClick={() => emitTestBouquet()}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-md border border-pink-500/50 bg-pink-500/15 px-2.5 py-2 text-[11px] font-bold text-pink-200 transition hover:bg-pink-500/25"
            >
              💐 Tes Gift Buket
            </button>
            <button
              type="button"
              disabled={isStageBusy}
              onClick={() => emitHrdRage()}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-md border border-red-500/50 bg-red-600/20 px-2.5 py-1.5 text-[11px] font-bold text-red-200 transition hover:bg-red-600/30 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Flame className="h-3.5 w-3.5 text-red-400" />
              HRD Ngamuk (Patience 0% → Shake → Reset 100%)
            </button>
            <button
              type="button"
              onClick={() => emitTestHrdBreak()}
              disabled={isHrdOnBreak}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 px-2.5 py-2 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-55"
            >
              <Coffee className="h-3.5 w-3.5 text-amber-300" />
              <span>
                {isHrdOnBreak
                  ? `☕ HRD Sedang Istirahat (${hrdBreakVisual?.phase ?? 'AKTIF'})`
                  : '☕ Test HRD Istirahat'}
              </span>
            </button>
          </div>
        </section>

        {/* Office & HRD State Summary */}
        <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1 font-semibold text-zinc-300">
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              HRD Patience
            </span>
            <span className="font-mono font-bold text-zinc-100">{hrdPatience}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full transition-all duration-300 ${
                hrdPatience > 60
                  ? 'bg-emerald-500'
                  : hrdPatience > 30
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
              }`}
              style={{ width: `${hrdPatience}%` }}
            />
          </div>

          <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center text-[10px]">
            <div className="rounded bg-zinc-950/80 px-1.5 py-1.5">
              <div className="text-zinc-500">Cubicle</div>
              <div className="font-mono text-xs font-bold text-zinc-200">{filledCubicles}/12</div>
            </div>
            <div className="rounded bg-zinc-950/80 px-1.5 py-1.5">
              <div className="text-zinc-500">Intern</div>
              <div className="font-mono text-xs font-bold text-zinc-200">{filledInterns}/2</div>
            </div>
            <div className="rounded bg-zinc-950/80 px-1.5 py-1.5">
              <div className="text-zinc-500">Auto-Skip</div>
              <div className="font-mono text-xs font-bold text-zinc-300">{skippedSpamCount}</div>
            </div>
            <div className="rounded bg-zinc-950/80 px-1.5 py-1.5">
              <div className="text-zinc-500">Komisaris</div>
              <div className="truncate font-semibold text-amber-300">
                {commissioner ? `@${commissioner.displayName}` : '-'}
              </div>
            </div>
          </div>

          {lastEventLog && (
            <div className="mt-2 flex items-start gap-1.5 rounded bg-zinc-950/90 px-2 py-1.5 text-[10px] text-zinc-300">
              <Activity className="mt-0.5 h-3 w-3 shrink-0 text-sky-400" />
              <span className="line-clamp-2">{lastEventLog.message}</span>
            </div>
          )}
        </section>

        {/* Live Queue Monitor */}
        <section className="flex min-h-[210px] flex-1 flex-col rounded-lg border border-zinc-800 bg-zinc-900/60 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-300 uppercase">
              <Users className="h-3.5 w-3.5 text-emerald-400" />
              Live Queue Monitor ({queue.length})
            </h2>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => emitControlSkip()}
                className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25"
              >
                <SkipForward className="h-3 w-3" />
                Emergency Skip
              </button>
              <button
                type="button"
                onClick={() => emitControlClear()}
                className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-1 text-[10px] font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25"
              >
                <Trash2 className="h-3 w-3" />
                Clear Queue
              </button>
            </div>
          </div>

          {/* Current Applicant / Active Sequential Turn */}
          <div className="mb-2 rounded-md border border-sky-500/30 bg-sky-500/10 p-2">
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <span className="font-bold tracking-wider text-sky-300 uppercase">
                Sedang Diproses {activeTurn ? `• ${activeTurn.phase}` : ''}
              </span>
              <div className="flex items-center gap-1">
                {(activeTurn?.rawOutcome ?? activeTurn?.outcome) && (
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-200">
                    {activeTurn?.rawOutcome ?? activeTurn?.outcome}
                  </span>
                )}
                {activeTurn?.aiSource && (
                  <span className="rounded bg-indigo-500/25 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-200 uppercase">
                    {activeTurn.aiSource}
                  </span>
                )}
                {(currentApplicant?.giftLabel ?? activeTurn?.giftAction) && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                    {currentApplicant?.giftLabel ?? activeTurn?.giftAction}
                  </span>
                )}
              </div>
            </div>
            {activeTurn ? (
              <div className="mt-1 space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-white">@{activeTurn.username}</span>
                    {activeTurn.isFollower && (
                      <span className="rounded bg-blue-600/35 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 ring-1 ring-amber-400/40">
                        ⭐ FOLLOWER
                      </span>
                    )}
                    {activeTurn.hasKindHrdBuff && (
                      <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-bold text-yellow-200 ring-1 ring-amber-300/40">
                        ✨ BUFF BAIK
                      </span>
                    )}
                  </div>
                  {activeTurn.phase !== 'PREPARING' &&
                    activeTurn.jobTitle &&
                    activeTurn.jobTitle !== 'Menilai Kandidat...' && (
                      <span className="text-[10px] font-semibold text-emerald-300">
                        {activeTurn.jobTitle}
                      </span>
                    )}
                </div>
                <div className="text-[11px] text-zinc-300">{activeTurn.applicantText}</div>
                {activeTurn.phase !== 'PREPARING' && activeTurn.hrdText && (
                  <div className="rounded bg-zinc-950/70 px-2 py-1 text-[10px] text-rose-200">
                    <span className="font-bold text-rose-400">HRD: </span>
                    {activeTurn.hrdText}
                  </div>
                )}
              </div>
            ) : currentApplicant ? (
              <div className="mt-1">
                <div className="text-xs font-bold text-white">@{currentApplicant.username}</div>
                <div className="text-[11px] text-zinc-300">{currentApplicant.comment}</div>
              </div>
            ) : isChaosRunning ? (
              <div className="mt-1 rounded bg-fuchsia-500/15 px-2 py-1 text-[11px] text-fuchsia-200">
                🎉 Event LIKE CHALLENGE ({(chaosVisual ?? activeChaos)?.type}) sedang berlangsung — pelamar berikutnya ditahan aman sampai selesai.
              </div>
            ) : isHrdOnBreak ? (
              <div className="mt-1 rounded bg-amber-500/10 px-2 py-1 text-[11px] text-amber-200">
                ☕ Bu HRD sedang rehat ({hrdBreakVisual?.phase ?? 'MENYIAPKAN'}) — komentar baru tetap masuk antrean. Klik <span className="font-bold">Emergency Skip</span> untuk batalkan.
              </div>
            ) : (
              <div className="mt-1 text-[11px] text-zinc-400">Belum ada pelamar di kursi HRD.</div>
            )}
          </div>

          {/* Waiting Queue List */}
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {queue.length === 0 ? (
              <div className="py-4 text-center text-[11px] text-zinc-500">
                Antrean menunggu kosong.
              </div>
            ) : (
              queue.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded border border-zinc-800 bg-zinc-950/75 px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-zinc-500">#{idx + 1}</span>
                      <span className="truncate text-xs font-semibold text-zinc-100">
                        @{item.username}
                      </span>
                      {item.isFollower && (
                        <span className="shrink-0 rounded bg-blue-600/30 px-1 py-px text-[8.5px] font-bold text-amber-200 ring-1 ring-amber-400/35">
                          ⭐ FOLLOWER
                        </span>
                      )}
                      <span className="font-mono text-[9px] text-zinc-500">
                        P{item.priority}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-zinc-400">{item.comment}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                      item.source === 'gift'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {item.giftLabel ?? 'Komentar'}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </aside>
  );
}
