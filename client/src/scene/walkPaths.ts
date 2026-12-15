import {
  APPLICANT_CHAIR_POS,
  BACK_HALL_AISLE_Z,
  CUBICLE_SEAT_OFFSET,
  CUBICLE_SLOTS,
  ENTRANCE_DOOR_POS,
  ENTRANCE_SPAWN_POS,
  GLASS_WALL_Z,
  HALL_CORRIDOR_X,
  INTERN_AISLE_Z,
  ROW_AISLE_OFFSET,
  WALKWAY_X,
  type Vec3,
} from './layoutConstants';

export type { Vec3 };

/** Total walk-in duration (ms) before applicant sits, camera switches to CLOSEUP_APPLICANT, and TTS starts. */
export const WALK_IN_MS = 1000;
/** Brisk, fluid travel time (s) from entrance portal to ejector chair (~0.95s). */
export const WALK_IN_TRAVEL_SEC = 0.94;
/** Walking speed (units/s) for hired staff heading into the hall. */
export const OFFICE_WALK_SPEED = 3.1;
/** Casual ambient walking speed (units/s) for seated employees roaming between POIs. */
export const ROAM_WALK_SPEED = 2.15;

export const APPLICANT_SEATED_YAW = Math.PI * 0.92;
export const CUBICLE_SEATED_YAW = Math.PI;
export const INTERN_IDLE_YAW = -0.45;

/** Entrance spawn -> glass portal -> beside trapdoor -> ejector chair. */
export const WALK_IN_PATH: Vec3[] = [
  ENTRANCE_SPAWN_POS,
  ENTRANCE_DOOR_POS,
  [1.38, 0, 2.48],
  [0.55, 0, 2.24],
  [APPLICANT_CHAIR_POS[0], 0, APPLICANT_CHAIR_POS[2]],
];

/**
 * Interview chair -> beside the HRD desk -> glass walkway -> safe hall corridor -> row aisle -> seat.
 * Uses the left walkway/corridor for left-side targets and the right one otherwise.
 */
export function buildWalkToOfficePath(target: Vec3, role: 'cubicle' | 'intern'): Vec3[] {
  const side = target[0] < 0 ? -1 : 1;
  const wx = side * WALKWAY_X;
  const hallX = side * HALL_CORRIDOR_X;
  const aisleZ =
    role === 'intern'
      ? INTERN_AISLE_Z
      : target[2] - CUBICLE_SEAT_OFFSET[2] + ROW_AISLE_OFFSET;
  return [
    [APPLICANT_CHAIR_POS[0], 0, APPLICANT_CHAIR_POS[2]],
    [side * 1.05, 0, 1.32],
    [wx, 0, 0.28],
    [hallX, 0, GLASS_WALL_Z],
    [hallX, 0, aisleZ],
    [target[0], 0, aisleZ],
    [target[0], 0, target[2]],
  ];
}

export type RoamingPoiCategory = 'pantry' | 'copier' | 'archive' | 'aisle_visit';

export interface RoamingPoi {
  id: string;
  category: RoamingPoiCategory;
  label: string;
  pos: Vec3;
  aisleZ: number;
  preferredCorridorX: number;
  lookYaw: number;
}

const ROW_1_AISLE_Z = -3.8 + ROW_AISLE_OFFSET; // -2.88
const ROW_2_AISLE_Z = -5.9 + ROW_AISLE_OFFSET; // -4.98
const ROW_3_AISLE_Z = -8.0 + ROW_AISLE_OFFSET; // -7.08

/**
 * Static Points of Interest (POIs) across the 4 required office activity zones:
 * 1. Pantry Kopi (mesin kopi & dispenser pojok kiri belakang)
 * 2. Mesin Fotokopi / Printer (sisi kanan & area dekat magang)
 * 3. Rak Arsip (dua rak map binder sisi kiri)
 * 4. Lorong Tengah / Mampir dekat kubikel lain
 */
export const STATIC_ROAMING_POIS: RoamingPoi[] = [
  // 1. Pantry Kopi (pojok kiri belakang)
  {
    id: 'pantry_coffee',
    category: 'pantry',
    label: 'Pantry Kopi (Mesin Espresso)',
    pos: [-4.45, 0, -8.84],
    aisleZ: BACK_HALL_AISLE_Z,
    preferredCorridorX: -HALL_CORRIDOR_X,
    lookYaw: Math.PI,
  },
  {
    id: 'pantry_dispenser',
    category: 'pantry',
    label: 'Pantry Kopi (Dispenser Air)',
    pos: [-2.68, 0, -8.82],
    aisleZ: BACK_HALL_AISLE_Z,
    preferredCorridorX: -HALL_CORRIDOR_X,
    lookYaw: Math.PI,
  },
  // 2. Mesin Fotokopi / Printer (sisi kanan & dekat area magang)
  {
    id: 'copier_main',
    category: 'copier',
    label: 'Mesin Fotokopi / Printer',
    pos: [3.92, 0, -4.96],
    aisleZ: ROW_2_AISLE_Z,
    preferredCorridorX: HALL_CORRIDOR_X,
    lookYaw: Math.PI * 0.5,
  },
  {
    id: 'copier_intern_side',
    category: 'copier',
    label: 'Area Printer & Berkas Magang',
    pos: [2.78, 0, -8.78],
    aisleZ: BACK_HALL_AISLE_Z,
    preferredCorridorX: HALL_CORRIDOR_X,
    lookYaw: Math.PI * 0.72,
  },
  // 3. Rak Arsip (sisi kiri)
  {
    id: 'archive_front',
    category: 'archive',
    label: 'Rak Arsip Depan',
    pos: [-3.92, 0, -4.84],
    aisleZ: ROW_2_AISLE_Z,
    preferredCorridorX: -HALL_CORRIDOR_X,
    lookYaw: -Math.PI * 0.5,
  },
  {
    id: 'archive_back',
    category: 'archive',
    label: 'Rak Arsip Belakang',
    pos: [-3.92, 0, -6.82],
    aisleZ: ROW_3_AISLE_Z,
    preferredCorridorX: -HALL_CORRIDOR_X,
    lookYaw: -Math.PI * 0.5,
  },
  // 4. Lorong Tengah / Mampir dekat kubikel lain
  {
    id: 'center_aisle_front',
    category: 'aisle_visit',
    label: 'Lorong Tengah Baris 1',
    pos: [0, 0, -3.52],
    aisleZ: ROW_1_AISLE_Z,
    preferredCorridorX: 0,
    lookYaw: Math.PI * 0.5,
  },
  {
    id: 'center_aisle_mid',
    category: 'aisle_visit',
    label: 'Lorong Tengah Baris 2',
    pos: [0, 0, -5.58],
    aisleZ: ROW_2_AISLE_Z,
    preferredCorridorX: 0,
    lookYaw: -Math.PI * 0.5,
  },
  {
    id: 'center_aisle_back',
    category: 'aisle_visit',
    label: 'Lorong Tengah Baris 3',
    pos: [0, 0, -7.65],
    aisleZ: ROW_3_AISLE_Z,
    preferredCorridorX: 0,
    lookYaw: Math.PI * 0.5,
  },
];

const SAFE_VERTICAL_CORRIDORS = [-HALL_CORRIDOR_X, 0, HALL_CORRIDOR_X];

function dedupeWaypoints(raw: Vec3[]): Vec3[] {
  const out: Vec3[] = [];
  for (const pt of raw) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[2] - prev[2]) > 0.04) {
      out.push(pt);
    }
  }
  return out;
}

/**
 * Builds a dynamic POI to visit a seated colleague's cubicle aisle without overlapping chairs.
 */
export function buildColleagueVisitPoi(targetSlotIndex: number): RoamingPoi | null {
  const desk = CUBICLE_SLOTS[targetSlotIndex];
  if (!desk) return null;
  const [cx, , cz] = desk;
  const aisleZ = cz + ROW_AISLE_OFFSET;
  const offsetX = cx < 0 ? 0.36 : -0.36;
  return {
    id: `colleague_visit_${targetSlotIndex}`,
    category: 'aisle_visit',
    label: `Mampir Kubikel #${targetSlotIndex + 1}`,
    pos: [cx + offsetX, 0, aisleZ - 0.08],
    aisleZ,
    preferredCorridorX: cx < 0 ? -HALL_CORRIDOR_X : HALL_CORRIDOR_X,
    lookYaw: Math.PI,
  };
}

/**
 * Computes collision-free outbound (seat -> aisle -> corridor -> POI) and inbound
 * (POI -> corridor -> aisle -> seat) paths for a cubicle employee.
 */
export function buildRoamingPathsForSlot(
  slotIndex: number,
  poi: RoamingPoi
): { outbound: Vec3[]; inbound: Vec3[] } {
  const desk = CUBICLE_SLOTS[slotIndex] ?? CUBICLE_SLOTS[0];
  const [cx, , cz] = desk;
  const seatPos: Vec3 = [cx + CUBICLE_SEAT_OFFSET[0], 0, cz + CUBICLE_SEAT_OFFSET[2]];
  const homeAisleZ = cz + ROW_AISLE_OFFSET;

  let rawOutbound: Vec3[];
  if (Math.abs(homeAisleZ - poi.aisleZ) < 0.06) {
    rawOutbound = [
      seatPos,
      [cx, 0, homeAisleZ],
      [poi.pos[0], 0, poi.aisleZ],
      poi.pos,
    ];
  } else {
    // Pick the unobstructed vertical corridor (-2.075, 0, or +2.075) with shortest travel
    let bestCorrX = poi.preferredCorridorX;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const candidateX of SAFE_VERTICAL_CORRIDORS) {
      const dist =
        Math.abs(cx - candidateX) +
        Math.abs(candidateX - poi.pos[0]) +
        (Math.abs(candidateX - poi.preferredCorridorX) < 0.05 ? -0.35 : 0);
      if (dist < bestScore) {
        bestScore = dist;
        bestCorrX = candidateX;
      }
    }

    rawOutbound = [
      seatPos,
      [cx, 0, homeAisleZ],
      [bestCorrX, 0, homeAisleZ],
      [bestCorrX, 0, poi.aisleZ],
      [poi.pos[0], 0, poi.aisleZ],
      poi.pos,
    ];
  }

  const outbound = dedupeWaypoints(rawOutbound);
  const inbound = [...outbound].reverse();
  return { outbound, inbound };
}

export function pathLength(points: Vec3[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][2] - points[i - 1][2];
    total += Math.hypot(dx, dz);
  }
  return total;
}
