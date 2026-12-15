import WebSocket from 'ws';
import {
  ControlEvent,
  TikTokLiveConnection,
  WebcastEvent,
} from 'tiktok-live-connector';
import type { ConnectorStatusState, InputMode } from '../types/game.js';

export interface IncomingLiveChat {
  username: string;
  nickname?: string;
  avatarUrl?: string;
  profilePictureUrl?: string;
  comment: string;
}

export interface IncomingLiveGift {
  username: string;
  nickname?: string;
  avatarUrl?: string;
  profilePictureUrl?: string;
  giftName: string;
  coins: number;
  repeatCount: number;
}

export interface IncomingLiveLike {
  username: string;
  deltaLikes: number;
}

export interface IncomingLiveFollow {
  username: string;
  nickname?: string;
  avatarUrl?: string;
  profilePictureUrl?: string;
}

interface ConnectorCallbacks {
  onChat: (chat: IncomingLiveChat) => void;
  onGift: (gift: IncomingLiveGift) => void;
  onLike: (like: IncomingLiveLike) => void;
  onFollow: (follow: IncomingLiveFollow) => void;
  onStatusChange: (status: ConnectorStatusState) => void;
}

interface AvatarCarrierRecord {
  avatarUrl?: string;
  profilePictureUrl?: string;
  profilePictureUrls?: string[];
  userDetails?: {
    profilePictureUrl?: string;
    profilePictureUrls?: string[];
  };
  user?: {
    uniqueId?: string;
    nickname?: string;
    avatarUrl?: string;
    profilePictureUrl?: string;
    profilePicture?: {
      url?: string[];
      urls?: string[];
      urlList?: string[];
      url_list?: string[];
    };
    avatarThumb?: {
      url?: string[];
      urls?: string[];
      urlList?: string[];
      url_list?: string[];
    };
  };
}

interface SocialAndLikeFields {
  likeCount?: number | string;
  totalLikeCount?: number | string;
  count?: number | string;
  total?: number | string;
  displayType?: string;
  label?: string;
  action?: number | string;
  followType?: number | string;
  followCount?: number | string;
  shareCount?: number | string;
  common?: {
    displayText?: {
      key?: string;
      defaultPattern?: string;
    };
  };
}

interface TikFinityPayload {
  event?: string;
  data?: AvatarCarrierRecord &
    SocialAndLikeFields & {
      uniqueId?: string;
      nickname?: string;
      comment?: string;
      giftName?: string;
      giftId?: number | string;
      diamondCount?: number;
      repeatCount?: number;
      repeatEnd?: boolean | number;
      giftType?: number;
      streakable?: boolean;
    };
}

interface GenericDirectRecord extends AvatarCarrierRecord, SocialAndLikeFields {
  uniqueId?: string;
  nickname?: string;
  comment?: string;
  giftName?: string;
  diamondCount?: number;
  repeatCount?: number;
  repeatEnd?: boolean | number;
  giftType?: number;
  streakable?: boolean;
  giftDetails?: {
    giftName?: string;
    diamondCount?: number;
    giftType?: number;
  };
}

/**
 * Ekstrak URL foto profil penonton dari berbagai variasi struktur payload
 * TikFinity WebSocket (`profilePictureUrl`, `userDetails.profilePictureUrls[0]`, dll)
 * maupun `tiktok-live-connector` (`profilePictureUrl`, `user.profilePicture.url[0]`, dll).
 */
export function extractProfilePictureUrl(
  record: AvatarCarrierRecord | undefined | null
): string | undefined {
  if (!record) return undefined;
  const candidates: Array<unknown> = [
    record.profilePictureUrl,
    record.avatarUrl,
    record.userDetails?.profilePictureUrls?.[0],
    record.userDetails?.profilePictureUrl,
    record.profilePictureUrls?.[0],
    record.user?.profilePictureUrl,
    record.user?.avatarUrl,
    record.user?.profilePicture?.url?.[0],
    record.user?.profilePicture?.urls?.[0],
    record.user?.profilePicture?.urlList?.[0],
    record.user?.profilePicture?.url_list?.[0],
    record.user?.avatarThumb?.urlList?.[0],
    record.user?.avatarThumb?.url_list?.[0],
    record.user?.avatarThumb?.url?.[0],
    record.user?.avatarThumb?.urls?.[0],
  ];

  for (const raw of candidates) {
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (
        trimmed.length > 0 &&
        (/^https?:\/\//i.test(trimmed) || /^data:image\//i.test(trimmed))
      ) {
        return trimmed;
      }
    }
  }
  return undefined;
}

/**
 * Hanya eksekusi gift streak saat `repeatEnd === true` (atau jika gift non-streakable
 * dan tidak sedang ditandai mid-streak `repeatEnd === false`), mencegah dobel trigger.
 */
function shouldProcessGiftEvent(params: {
  giftType?: number;
  repeatEnd?: boolean | number;
  streakable?: boolean;
}): boolean {
  const isStreakable = params.giftType === 1 || params.streakable === true;
  if (isStreakable) {
    return params.repeatEnd === true || params.repeatEnd === 1;
  }
  if (params.repeatEnd === false || params.repeatEnd === 0) {
    return false;
  }
  return true;
}

function parsePositiveInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const floored = Math.floor(raw);
    return floored > 0 ? floored : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const floored = Math.floor(parsed);
      return floored > 0 ? floored : null;
    }
  }
  return null;
}

/**
 * Cek apakah payload `social` merupakan aksi Follow (bukan Share).
 * Mendukung variasi payload TikFinity (`displayType`, `label`, `action`)
 * maupun `tiktok-live-connector` (`common.displayText.key`, `action === "1"`, `followType`).
 */
function isSocialFollowPayload(record: SocialAndLikeFields | undefined | null): boolean {
  if (!record) return false;
  const textHints = [
    record.displayType,
    record.label,
    record.common?.displayText?.key,
    record.common?.displayText?.defaultPattern,
  ]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .map((v) => v.toLowerCase());

  if (textHints.some((h) => h.includes('share'))) {
    return false;
  }
  if (textHints.some((h) => h.includes('follow'))) {
    return true;
  }

  // Pada proto WebcastSocialMessage: action 1 = follow, action 3 = share
  const actionStr = record.action !== undefined ? String(record.action).trim() : '';
  if (actionStr === '3') {
    return false;
  }
  if (actionStr === '1') {
    return true;
  }

  const followType = parsePositiveInt(record.followType);
  if (followType !== null && !(parsePositiveInt(record.shareCount) !== null)) {
    return true;
  }

  return false;
}

class TikTokConnectorService {
  private callbacks: ConnectorCallbacks | null = null;
  private tikfinityWs: WebSocket | null = null;
  private directConn: TikTokLiveConnection | null = null;
  private activeSessionId = 0;
  /** Baseline totalLikeCount sesi aktif untuk menghitung selisih positif secara aman jika likeCount tidak ada */
  private lastObservedTotalLikes: number | null = null;

  private status: ConnectorStatusState = {
    mode: 'SIMULATOR',
    state: 'idle',
    target: '',
    message: 'Mode Simulator lokal aktif.',
  };

  public configure(cb: ConnectorCallbacks): void {
    this.callbacks = cb;
  }

  public getStatus(): ConnectorStatusState {
    return { ...this.status };
  }

  private setStatus(next: ConnectorStatusState): void {
    this.status = next;
    this.callbacks?.onStatusChange({ ...next });
  }

  public async disconnectAll(
    nextMode: InputMode = 'SIMULATOR',
    reason = 'Koneksi live diputus.'
  ): Promise<void> {
    this.activeSessionId += 1;
    this.lastObservedTotalLikes = null;

    if (this.tikfinityWs) {
      try {
        this.tikfinityWs.removeAllListeners();
        this.tikfinityWs.terminate();
      } catch {
        // ignore close errors
      }
      this.tikfinityWs = null;
    }

    if (this.directConn) {
      try {
        this.directConn.removeAllListeners();
        await this.directConn.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.directConn = null;
    }

    this.setStatus({
      mode: nextMode,
      state: 'idle',
      target: '',
      message:
        nextMode === 'SIMULATOR' ? 'Mode Simulator lokal aktif.' : reason,
    });
  }

  public async connectTikFinity(rawUrl: string): Promise<void> {
    const url = (rawUrl || '').trim() || 'ws://localhost:21213';
    await this.disconnectAll('TIKFINITY_WS', 'Menyiapkan koneksi TikFinity...');
    const sessionId = ++this.activeSessionId;

    this.setStatus({
      mode: 'TIKFINITY_WS',
      state: 'connecting',
      target: url,
      message: `Menghubungkan ke TikFinity (${url})...`,
    });

    try {
      const ws = new WebSocket(url, { handshakeTimeout: 6000 });
      this.tikfinityWs = ws;

      ws.on('open', () => {
        if (sessionId !== this.activeSessionId) return;
        this.setStatus({
          mode: 'TIKFINITY_WS',
          state: 'connected',
          target: url,
          message: `Terhubung ke TikFinity WebSocket (${url}). Menunggu chat & gift...`,
        });
      });

      ws.on('message', (rawData) => {
        if (sessionId !== this.activeSessionId) return;
        try {
          const text = rawData.toString('utf-8');
          const parsed = JSON.parse(text) as TikFinityPayload;
          this.handleTikFinityMessage(parsed);
        } catch {
          // Abaikan frame non-JSON
        }
      });

      ws.on('error', (err) => {
        if (sessionId !== this.activeSessionId) return;
        const errCode = (err as NodeJS.ErrnoException).code;
        const detail = err.message || errCode || 'Koneksi ditolak';
        this.setStatus({
          mode: 'TIKFINITY_WS',
          state: 'error',
          target: url,
          message: `Gagal konek TikFinity (${detail}). Pastikan TikFinity terbuka & WebSocket aktif di ${url}.`,
        });
      });

      ws.on('close', () => {
        if (sessionId !== this.activeSessionId) return;
        this.tikfinityWs = null;
        if (this.status.state !== 'error') {
          this.setStatus({
            mode: 'TIKFINITY_WS',
            state: 'disconnected',
            target: url,
            message: `Koneksi TikFinity (${url}) terputus.`,
          });
        }
      });
    } catch (err) {
      if (sessionId !== this.activeSessionId) return;
      this.setStatus({
        mode: 'TIKFINITY_WS',
        state: 'error',
        target: url,
        message: `URL TikFinity tidak valid: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  /**
   * Hitung delta like yang 100% aman dari double-counting maupun ledakan `totalLikeCount` mentah:
   * 1. Utamakan `likeCount` (TikFinity / legacy connector) atau `count` (proto v3) per event,
   *    sambil menyinkronkan baseline `lastObservedTotalLikes` jika `totalLikeCount`/`total` tersedia.
   * 2. Jika `likeCount`/`count` tidak ada, gunakan selisih positif dari `totalLikeCount`/`total`
   *    terhadap `lastObservedTotalLikes` (paket pertama hanya menginisialisasi baseline +1 aman,
   *    TIDAK PERNAH menjumlahkan `totalLikeCount` mentah berulang kali!).
   */
  private computeSafeLikeDelta(record: SocialAndLikeFields): number {
    const explicitDelta =
      parsePositiveInt(record.likeCount) ?? parsePositiveInt(record.count);
    const observedTotal =
      parsePositiveInt(record.totalLikeCount) ?? parsePositiveInt(record.total);

    if (explicitDelta !== null) {
      if (observedTotal !== null) {
        this.lastObservedTotalLikes =
          this.lastObservedTotalLikes === null
            ? observedTotal
            : Math.max(this.lastObservedTotalLikes, observedTotal);
      }
      return explicitDelta;
    }

    if (observedTotal !== null) {
      if (this.lastObservedTotalLikes === null) {
        this.lastObservedTotalLikes = observedTotal;
        return 1;
      }
      if (observedTotal > this.lastObservedTotalLikes) {
        const delta = observedTotal - this.lastObservedTotalLikes;
        this.lastObservedTotalLikes = observedTotal;
        return delta;
      }
      return 0;
    }

    return 0;
  }

  private extractUsername(
    record: (AvatarCarrierRecord & { uniqueId?: string; nickname?: string }) | undefined
  ): string {
    if (!record) return '';
    return (
      record.user?.uniqueId ||
      record.uniqueId ||
      record.user?.nickname ||
      record.nickname ||
      ''
    ).trim();
  }

  private handleTikFinityMessage(payload: TikFinityPayload): void {
    const rawEvent = payload?.event;
    const data = payload?.data;
    if (!rawEvent || !data) return;

    const event = rawEvent.trim().toLowerCase();
    const username = this.extractUsername(data);

    // Event `like` tetap diproses walau beberapa bridge tidak menyertakan uniqueId
    if (event === 'like') {
      const deltaLikes = this.computeSafeLikeDelta(data);
      if (deltaLikes > 0) {
        this.callbacks?.onLike({
          username: username || 'viewer_scbd',
          deltaLikes,
        });
      }
      return;
    }

    if (!username) return;

    const profilePictureUrl = extractProfilePictureUrl(data);

    if (event === 'follow' || (event === 'social' && isSocialFollowPayload(data))) {
      this.callbacks?.onFollow({
        username,
        nickname: data.user?.nickname || data.nickname,
        avatarUrl: profilePictureUrl,
        profilePictureUrl,
      });
      return;
    }

    if (event === 'chat' && typeof data.comment === 'string' && data.comment.trim()) {
      this.callbacks?.onChat({
        username,
        nickname: data.nickname,
        avatarUrl: profilePictureUrl,
        profilePictureUrl,
        comment: data.comment.trim(),
      });
      return;
    }

    if (event === 'gift') {
      // Cegah dobel trigger saat gift streak masih berjalan!
      if (
        !shouldProcessGiftEvent({
          giftType: data.giftType,
          repeatEnd: data.repeatEnd,
          streakable: data.streakable,
        })
      ) {
        return;
      }

      const repeatCount = Math.max(1, Number(data.repeatCount) || 1);
      const diamondCount = Math.max(1, Number(data.diamondCount) || 1);
      const totalCoins = diamondCount * repeatCount;
      const giftName = (data.giftName || String(data.giftId || 'Gift')).trim();

      this.callbacks?.onGift({
        username,
        nickname: data.nickname,
        avatarUrl: profilePictureUrl,
        profilePictureUrl,
        giftName,
        coins: totalCoins,
        repeatCount,
      });
    }
  }

  public async connectDirectTikTok(rawUsername: string): Promise<void> {
    const cleanUser = (rawUsername || '').trim().replace(/^@+/, '');
    if (!cleanUser) {
      this.setStatus({
        mode: 'DIRECT_TIKTOK',
        state: 'error',
        target: '',
        message: 'Masukkan @username TikTok yang sedang LIVE terlebih dahulu.',
      });
      return;
    }

    await this.disconnectAll('DIRECT_TIKTOK', 'Menyiapkan koneksi Direct TikTok...');
    const sessionId = ++this.activeSessionId;

    this.setStatus({
      mode: 'DIRECT_TIKTOK',
      state: 'connecting',
      target: `@${cleanUser}`,
      message: `Menghubungkan langsung ke LIVE @${cleanUser}...`,
    });

    try {
      const connection = new TikTokLiveConnection(cleanUser, {
        processInitialData: false,
      });
      this.directConn = connection;

      connection.on(WebcastEvent.CHAT, (raw: unknown) => {
        if (sessionId !== this.activeSessionId) return;
        const data = raw as GenericDirectRecord;
        const username = (
          data.user?.uniqueId ||
          data.uniqueId ||
          data.user?.nickname ||
          data.nickname ||
          ''
        ).trim();
        const comment = (data.comment || '').trim();
        if (!username || !comment) return;

        const profilePictureUrl = extractProfilePictureUrl(data);

        this.callbacks?.onChat({
          username,
          nickname: data.user?.nickname || data.nickname,
          avatarUrl: profilePictureUrl,
          profilePictureUrl,
          comment,
        });
      });

      connection.on(WebcastEvent.GIFT, (raw: unknown) => {
        if (sessionId !== this.activeSessionId) return;
        const data = raw as GenericDirectRecord;
        const username = (
          data.user?.uniqueId ||
          data.uniqueId ||
          data.user?.nickname ||
          data.nickname ||
          ''
        ).trim();
        if (!username) return;

        const giftType = data.giftDetails?.giftType ?? data.giftType;
        if (
          !shouldProcessGiftEvent({
            giftType,
            repeatEnd: data.repeatEnd,
            streakable: data.streakable,
          })
        ) {
          return;
        }

        const repeatCount = Math.max(1, Number(data.repeatCount) || 1);
        const diamondCount = Math.max(
          1,
          Number(data.giftDetails?.diamondCount ?? data.diamondCount) || 1
        );
        const totalCoins = diamondCount * repeatCount;
        const giftName = (
          data.giftDetails?.giftName ||
          data.giftName ||
          'Gift'
        ).trim();
        const profilePictureUrl = extractProfilePictureUrl(data);

        this.callbacks?.onGift({
          username,
          nickname: data.user?.nickname || data.nickname,
          avatarUrl: profilePictureUrl,
          profilePictureUrl,
          giftName,
          coins: totalCoins,
          repeatCount,
        });
      });

      connection.on(WebcastEvent.LIKE, (raw: unknown) => {
        if (sessionId !== this.activeSessionId) return;
        const data = raw as GenericDirectRecord;
        const deltaLikes = this.computeSafeLikeDelta(data);
        if (deltaLikes <= 0) return;
        const username = this.extractUsername(data) || 'viewer_scbd';
        this.callbacks?.onLike({
          username,
          deltaLikes,
        });
      });

      const handleDirectFollow = (raw: unknown) => {
        if (sessionId !== this.activeSessionId) return;
        const data = raw as GenericDirectRecord;
        const username = this.extractUsername(data);
        if (!username) return;
        const profilePictureUrl = extractProfilePictureUrl(data);
        this.callbacks?.onFollow({
          username,
          nickname: data.user?.nickname || data.nickname,
          avatarUrl: profilePictureUrl,
          profilePictureUrl,
        });
      };

      connection.on(WebcastEvent.FOLLOW, (raw: unknown) => {
        handleDirectFollow(raw);
      });

      connection.on(WebcastEvent.SOCIAL, (raw: unknown) => {
        if (sessionId !== this.activeSessionId) return;
        const data = raw as GenericDirectRecord;
        if (isSocialFollowPayload(data)) {
          handleDirectFollow(raw);
        }
      });

      connection.on(ControlEvent.DISCONNECTED, () => {
        if (sessionId !== this.activeSessionId) return;
        this.setStatus({
          mode: 'DIRECT_TIKTOK',
          state: 'disconnected',
          target: `@${cleanUser}`,
          message: `Koneksi LIVE @${cleanUser} terputus.`,
        });
      });

      connection.on(ControlEvent.ERROR, (err: unknown) => {
        if (sessionId !== this.activeSessionId) return;
        const msg = err instanceof Error ? err.message : String(err);
        this.setStatus({
          mode: 'DIRECT_TIKTOK',
          state: 'error',
          target: `@${cleanUser}`,
          message: `Error Direct TikTok: ${msg}`,
        });
      });

      const state = await connection.connect();
      if (sessionId !== this.activeSessionId) {
        await connection.disconnect().catch(() => {});
        return;
      }

      this.setStatus({
        mode: 'DIRECT_TIKTOK',
        state: 'connected',
        target: `@${cleanUser}`,
        message: `Terhubung langsung ke LIVE @${cleanUser} (Room ${state.roomId}).`,
      });
    } catch (err) {
      if (sessionId !== this.activeSessionId) return;
      this.directConn = null;
      const msg = err instanceof Error ? err.message : String(err);
      this.setStatus({
        mode: 'DIRECT_TIKTOK',
        state: 'error',
        target: `@${cleanUser}`,
        message: `Gagal konek @${cleanUser}: ${msg}. Pastikan akun sedang LIVE atau gunakan TikFinity.`,
      });
    }
  }
}

export const tiktokConnector = new TikTokConnectorService();
