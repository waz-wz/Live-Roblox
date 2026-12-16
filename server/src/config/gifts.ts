export type GiftActionType =
  | 'REGULER'
  | 'MAWAR'
  | 'KOPI'
  | 'ORDAL'
  | 'SPILL_AIB'
  | 'PHK_MASSAL'
  | 'BOUQUET_SALTING';

export interface GiftActionRule {
  action: GiftActionType;
  label: string;
  /** Prioritas antrean (semakin besar semakin menyelak ke depan; komentar biasa = 0) */
  priority: number;
  /** Koin default jika payload tidak menyertakan diamondCount/coins (misal dari Simulator) */
  defaultCoins: number;
  /** Perubahan kesabaran HRD */
  patienceDelta: number;
  /** Daftar nama asli gift TikTok (lowercase, exact match `===` saja) */
  exactAliases: string[];
}

/** Batas minimal koin untuk fallback Gift Sultan -> otomatis PHK_MASSAL */
export const SULTAN_GIFT_MIN_COINS = 30;

/** Cooldown anti-spam khusus SPILL_AIB (gift TikTok 1 koin) dalam milidetik */
export const SPILL_AIB_COOLDOWN_MS = 6000;

/** Cooldown anti-spam khusus BOUQUET_SALTING (gift Buket) dalam milidetik */
export const BOUQUET_SALTING_COOLDOWN_MS = 8000;

/**
 * Konfigurasi pemetaan Gift TikTok (Bahasa Inggris & Indonesia):
 * 1. Exact Match pada `giftName.trim().toLowerCase()` terlebih dahulu:
 *    - Doughnut / Donat -> PHK_MASSAL (500)
 *    - TikTok -> SPILL_AIB (400)
 *    - Finger Heart / Jari Hati -> ORDAL (300)
 *    - Rose / Mawar -> MAWAR / VIP Fast-Track Skip Antrean (250)
 *    - Buket / Bouquet -> BOUQUET_SALTING (200)
 * 2. Jika tidak cocok exact name:
 *    - Total koin >= 30 (Corgi, Galaxy, TikTok Universe, dll) -> PHK_MASSAL (500)
 *    - Total koin < 30 -> REGULER (100)
 */
export const GIFT_ACTION_CONFIG: Record<GiftActionType, GiftActionRule> = {
  PHK_MASSAL: {
    action: 'PHK_MASSAL',
    label: 'Donat (PHK Massal)',
    priority: 500,
    defaultCoins: 30,
    patienceDelta: -40,
    exactAliases: ['doughnut', 'donut', 'donat'],
  },
  SPILL_AIB: {
    action: 'SPILL_AIB',
    label: 'TikTok (Spill Aib)',
    priority: 400,
    defaultCoins: 1,
    patienceDelta: -25,
    // WAJIB exact match 'tiktok' saja (jangan .includes agar 'tiktok universe' -> Sultan PHK_MASSAL)
    exactAliases: ['tiktok'],
  },
  ORDAL: {
    action: 'ORDAL',
    label: 'Jari Hati (Ordal)',
    priority: 300,
    defaultCoins: 5,
    patienceDelta: 10,
    exactAliases: ['finger heart', 'jari hati'],
  },
  MAWAR: {
    action: 'MAWAR',
    label: 'VIP MAWAR',
    priority: 250,
    defaultCoins: 1,
    patienceDelta: 3,
    exactAliases: ['rose', 'mawar'],
  },
  BOUQUET_SALTING: {
    action: 'BOUQUET_SALTING',
    label: 'Buket (Salting)',
    priority: 200,
    defaultCoins: 1,
    patienceDelta: 25,
    exactAliases: ['buket', 'bouquet'],
  },
  KOPI: {
    action: 'KOPI',
    label: 'Traktir Kopi',
    priority: 200,
    defaultCoins: 10,
    patienceDelta: 15,
    exactAliases: [],
  },
  REGULER: {
    action: 'REGULER',
    label: 'Gift Reguler',
    priority: 100,
    defaultCoins: 1,
    patienceDelta: 0,
    exactAliases: [],
  },
};

const EXACT_MATCH_RULES: GiftActionRule[] = [
  GIFT_ACTION_CONFIG.PHK_MASSAL,
  GIFT_ACTION_CONFIG.SPILL_AIB,
  GIFT_ACTION_CONFIG.ORDAL,
  GIFT_ACTION_CONFIG.MAWAR,
  GIFT_ACTION_CONFIG.BOUQUET_SALTING,
];

export function resolveGiftAction(input: {
  giftName?: string;
  coins?: number;
}): { rule: GiftActionRule; resolvedCoins: number } {
  const normalizedName = (input.giftName ?? '').trim().toLowerCase();
  const hasExplicitCoins =
    typeof input.coins === 'number' &&
    Number.isFinite(input.coins) &&
    input.coins > 0;

  // 0. Bouquet: keyword 'buket' / 'bouquet' (case-insensitive) — WAJIB substring
  //    agar gift seperti "Buket Bunga" / "Bouquet Love" tetap tertangkap tanpa bentrok
  //    dengan gift 'mawar' yang sudah ada (jangan pakai keyword umum 'flower').
  if (
    normalizedName.length > 0 &&
    (normalizedName.includes('buket') || normalizedName.includes('bouquet'))
  ) {
    return {
      rule: GIFT_ACTION_CONFIG.BOUQUET_SALTING,
      resolvedCoins: hasExplicitCoins ? input.coins! : GIFT_ACTION_CONFIG.BOUQUET_SALTING.defaultCoins,
    };
  }

  // 1. Wajib Exact Match (`===`) pada nama gift terlebih dahulu
  if (normalizedName.length > 0) {
    for (const rule of EXACT_MATCH_RULES) {
      if (rule.exactAliases.some((alias) => normalizedName === alias)) {
        return {
          rule,
          resolvedCoins: hasExplicitCoins ? input.coins! : rule.defaultCoins,
        };
      }
    }
  }

  // 2. Fallback berdasarkan jumlah koin:
  //    - >= 30 koin (Gift Sultan: Corgi, Galaxy, TikTok Universe, dll) -> PHK_MASSAL
  //    - < 30 koin -> REGULER
  const coins = hasExplicitCoins ? input.coins! : 1;
  if (coins >= SULTAN_GIFT_MIN_COINS) {
    return {
      rule: GIFT_ACTION_CONFIG.PHK_MASSAL,
      resolvedCoins: coins,
    };
  }

  return {
    rule: GIFT_ACTION_CONFIG.REGULER,
    resolvedCoins: coins,
  };
}
