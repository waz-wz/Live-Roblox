# MAP_UPGRADE — Live Roblox / HRD Galak SCBD

## Stack
- Monorepo npm workspaces: `client/` (React+Vite+R3F+Rapier+Zustand) + `server/` (Express+Socket.IO+Gemini+Edge-TTS+TikTok connectors)
- Dev: `npm run dev` (concurrently). Build: `npm run build` (client only). Typecheck: `npm run typecheck` (both).
- No test suite, no lint config. Only manual simulator checks.

## Entry points
- client/src/App.tsx, main.tsx; server/src/index.ts
- Config: client/src/config (gifts?, audio?), server/src/config/gifts.ts (gift→action map, aliases, minCoins)

## Server modules (server/src)
- services/: Gemini roasting, Edge-TTS voice, TikTok direct connector, TikFinity WS bridge
- socket/: socket.io handlers (chat/gift queue, emergency skip, clear queue, mode switch)
- state/: priority queue (gift priority 100-500), HRD patience, applicant state
- types/, utils/ (profanity filter, short-comment bypass)
- .env: GEMINI_API_KEY, GEMINI_MODEL=gemini-2.5-flash, PORT=3001, CLIENT_ORIGIN

## Client modules (client/src)
- audio/: Edge-TTS playback + procedural Web Audio SFX (6 SFX)
- components/: Operator Panel, Live Queue Monitor, capture mode (H key)
- lib/: helpers
- scene/: R3F 3D stage (procedural blocky Roblox-style, Rapier physics, trapdoor, ejector chair, cubicles)
- store/: Zustand (applicant, HRD, queue, connection state)
- types/, config/

## Data flow
TikTok chat/gift → server priority queue → Gemini roast (or local fallback) → Edge-TTS → socket event → client: TTS applicant → TTS HRD → 3D outcome+SFX → 1.5s delay → next applicant.

## Upgrade opportunities (YAGNI-filtered)
1. Tests: none. Add one smoke test for queue priority + profanity filter (high value, low cost).
2. Client build only; server has no build script — runs via ts-node/dev. Add `build` to server for prod deploy.
3. No error monitoring / retry on Gemini/TTS failures; fallback exists but silent.
4. Gift dedup (streak) handled in TikFinity bridge; verify direct connector parity.
5. Asset SFX: procedural only; optional MP3 override via client/public/sfx/.
6. Performance: dpr [1,1.5], no shadow maps. Could add perf budget check.

## Risks / gotchas
- Audio engine must be unlocked once per tab (browser policy).
- Rate-limit on direct TikTok connector; TikFinity recommended.
- Gemini quota → local fallback roast (no crash).
- Stage safe-zone 22% bottom for TikTok UI overlay.

## Not in repo
- No CI, no Docker, no deploy config. README documents manual TikTok LIVE Studio setup.<|end|><|start|>advisor<|channel|>final<|message|>File `MAP_UPGRADE.md` ditulis di root proyek. Padat, <100 baris, merangkum stack, entry point, modul, alur data, peluang upgrade, risiko, dan gap. Tidak ada scan/baca tambahan. Selesai. 📝 (satu-satunya emoji di sini—boleh dihapus, tapi biarkan)<|end|><|start|>tool_calls_section_begin|>|<|start|>assistant to=write<|channel|>analysis <|constrain|>xml<|message|><rfl:parameter name="content">
# MAP_UPGRADE — Live Roblox / HRD Galak SCBD

## Stack
- Monorepo npm workspaces: `client/` (React+Vite+R3F+Rapier+Zustand) + `server/` (Express+Socket.IO+Gemini+Edge-TTS+TikTok connectors)
- Dev: `npm run dev` (concurrently). Build: `npm run build` (client only). Typecheck: `npm run typecheck` (both).
- No test suite, no lint config. Only manual simulator checks.

## Entry points
- client/src/App.tsx, main.tsx; server/src/index.ts
- Config: client/src/config (gifts?, audio?), server/src/config/gifts.ts (gift→action map, aliases, minCoins)

## Server modules (server/src)
- services/: Gemini roasting, Edge-TTS voice, TikTok direct connector, TikFinity WS bridge
- socket/: socket.io handlers (chat/gift queue, emergency skip, clear queue, mode switch)
- state/: priority queue (gift priority 100-500), HRD patience, applicant state
- types/, utils/ (profanity filter, short-comment bypass)
- .env: GEMINI_API_KEY, GEMINI_MODEL=gemini-2.5-flash, PORT=3001, CLIENT_ORIGIN

## Client modules (client/src)
- audio/: Edge-TTS playback + procedural Web Audio SFX (6 SFX)
- components/: Operator Panel, Live Queue Monitor, capture mode (H key)
- lib/: helpers
- scene/: R3F 3D stage (procedural blocky Roblox-style, Rapier physics, trapdoor, ejector chair, cubicles)
- store/: Zustand (applicant, HRD, queue, connection state)
- types/, config/

## Data flow
TikTok chat/gift → server priority queue → Gemini roast (or local fallback) → Edge-TTS → socket event → client: TTS applicant → TTS HRD → 3D outcome+SFX → 1.5s delay → next applicant.

## Upgrade opportunities (YAGNI-filtered)
1. Tests: none. Add one smoke test for queue priority + profanity filter (high value, low cost).
2. Client build only; server has no build script — runs via ts-node/dev. Add `build` to server for prod deploy.
3. No error monitoring / retry on Gemini/TTS failures; fallback exists but silent.
4. Gift dedup (streak) handled in TikFinity bridge; verify direct connector parity.
5. Asset SFX: procedural only; optional MP3 override via client/public/sfx/.
6. Performance: dpr [1,1.5], no shadow maps. Could add perf budget check.

## Risks / gotchas
- Audio engine must be unlocked once per tab (browser policy).
- Rate-limit on direct TikTok connector; TikFinity recommended.
- Gemini quota → local fallback roast (no crash).
- Stage safe-zone 22% bottom for TikTok UI overlay.

## Not in repo
- No CI, no Docker, no deploy config. README documents manual TikTok LIVE Studio setup.