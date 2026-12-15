import 'dotenv/config';
import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import {
  getPublicLlmConfig,
  testLlmConnection,
  updateRuntimeLlmConfig,
  type LlmRuntimeConfigInput,
} from './services/hrdAiService.js';
import { synthesizeHrdVoiceTestSample } from './services/ttsService.js';
import { registerSocketHandlers } from './socket/registerHandlers.js';
import { handleSetLikeTarget } from './state/gameState.js';

const PORT = Number(process.env.PORT || 3001);
const LOCAL_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
];
const ENV_ORIGINS = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
// CLIENT_ORIGIN=* tetap berarti izinkan semua origin.
const CLIENT_ORIGIN: true | string[] = ENV_ORIGINS.includes('*')
  ? true
  : [...new Set([...LOCAL_ORIGINS, ...ENV_ORIGINS])];

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'hrd-galak-server',
    timestamp: Date.now(),
  });
});

app.get('/api/llm-config', (_req, res) => {
  res.json(getPublicLlmConfig());
});

app.post('/api/llm-config', (req, res) => {
  try {
    const body = (req.body ?? {}) as LlmRuntimeConfigInput;
    const config = updateRuntimeLlmConfig({
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      clearApiKey: Boolean(body.clearApiKey),
      model: typeof body.model === 'string' ? body.model : undefined,
      persist: body.persist !== false,
    });
    res.json({
      ok: true,
      message: 'Konfigurasi Otak AI berhasil disimpan dan aktif tanpa restart.',
      config,
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      message: `Konfigurasi tidak valid: ${
        err instanceof Error ? err.message : String(err)
      }`,
    });
  }
});

app.post('/api/llm-test', async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      baseUrl?: string;
      apiKey?: string;
      model?: string;
    };
    const result = await testLlmConnection({
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      model: typeof body.model === 'string' ? body.model : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({
      ok: false,
      provider: 'local_only',
      model: '',
      latencyMs: 0,
      message: `Gagal mengetes koneksi: ${
        err instanceof Error ? err.message : String(err)
      }`,
    });
  }
});

app.post('/api/like-target', (req, res) => {
  const rawTarget = (req.body ?? {}) as { target?: number };
  const nextState = handleSetLikeTarget(Number(rawTarget.target));
  res.json({
    ok: true,
    likeTarget: nextState.likeTarget,
    likeProgress: nextState.likeProgress,
  });
});

app.post('/api/tts-test-hrd', async (_req, res) => {
  try {
    const sample = await synthesizeHrdVoiceTestSample();
    res.json({
      ok: true,
      text: sample.text,
      audioBase64: sample.audioBase64,
      voiceStyle: sample.voiceStyle,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      text: 'Gaji lima puluh juta modal rebahan? Lo waras gak sih, keluar sana!',
      audioBase64: null,
      message: err instanceof Error ? err.message : String(err),
    });
  }
});

const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ['GET', 'POST'],
  },
});

registerSocketHandlers(io);

httpServer.listen(PORT, () => {
  const llm = getPublicLlmConfig();
  console.log(
    `[SERVER] HRD Galak Socket.IO server listening on http://localhost:${PORT} (AI Mode: ${llm.providerMode})`
  );
});
