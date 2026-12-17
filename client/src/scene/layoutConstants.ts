// ---------------------------------------------------------------------------
// Single source of truth for every scene coordinate (Stage 2: Large SCBD Hall)
//
//  +Z (camera / audience)
//   z  12.2  Lobby wall (applicant close-up backdrop)
//   z   2.65 Glass entrance portal (right) -> walk-in path
//   z   2.1  Trapdoor + ejector chair (interview zone)
//   z  -0.75 Ibu HRD executive desk
//   z  -2.35 Glass partition with 2 open walkways (x = +/-2.0)
//   z  -3.8 / -5.9 / -8.0  Open-plan cubicle rows (12 active desks, 3 x 4)
//   z  -9.25 Pantry (left) / Commissioner feature wall (center) / Pojok Magang (right)
//   z -10.1  Giant panoramic SCBD skyline window
//  -Z (deep hall)
// ---------------------------------------------------------------------------

import * as THREE from 'three';

export type Vec3 = [number, number, number];
export { ENABLE_CIGARETTE_PROP } from '../config/hrdBreakConfig';

// Live HRD world position (shared with OfficeEnvironment for kubikel wave reaction, zero setState)
export const hrdWorldPos = new THREE.Vector3();

// 1. INTERVIEW_STAGE (Closer & lower near eye-level 9:16 framing)
// Keeps Bu HRD + Applicant large & sharp on mobile screens, Trapdoor front edge
// safely above the 28% bottom TikTok comment zone, and Commissioner gold frame
// clearly visible below the top-[12%] HUD without showing ceiling or side walls.
export const CAM_INTERVIEW_STAGE_POS: Vec3 = [0, 3.25, 8.85];
export const CAM_INTERVIEW_STAGE_TARGET: Vec3 = [0, -0.52, -2.5];
export const CAM_INTERVIEW_STAGE_FOV = 48.5;

// Backward-compatible aliases for initial Canvas setup
export const CAMERA_POS: Vec3 = CAM_INTERVIEW_STAGE_POS;
export const CAMERA_TARGET: Vec3 = CAM_INTERVIEW_STAGE_TARGET;
export const CAMERA_FOV = CAM_INTERVIEW_STAGE_FOV;

// 2. CLOSEUP_APPLICANT (Medium Close-Up 3/4 on face + upper chest, hair/hijab & outfit)
export const CAM_APPLICANT_POS: Vec3 = [0.92, 1.76, 0.28];
export const CAM_APPLICANT_TARGET: Vec3 = [-0.03, 1.29, 2.1];
export const CAM_APPLICANT_FOV = 34.5;

// 3. CLOSEUP_HRD (Medium Close-Up 3/4 on Ibu HRD + desk with live 12-cubicle hall behind)
export const CAM_HRD_POS: Vec3 = [-0.82, 1.96, 1.56];
export const CAM_HRD_TARGET: Vec3 = [0.06, 1.22, -1.55];
export const CAM_HRD_FOV = 38;

// 4. ACTION_FOCUS sub-modes during outcome execution & gift chaos:
// 4A. ALL 6 REJECT OUTCOMES -> full unclipped framing for side Giant Fist, overhead
// DITOLAK Stamp / Crane Hook, Tornado Spin, Eject rocket, and Trapdoor drop.
export const CAM_ACTION_REJECT_POS: Vec3 = [0.18, 2.95, 8.15];
export const CAM_ACTION_REJECT_TARGET: Vec3 = [0, 0.65, 1.65];
export const CAM_ACTION_REJECT_FOV = 48;

// 4B. HIRED / ORDAL / MAGANG_UNPAID -> stage angled into walkways & cubicle aisles
export const CAM_ACTION_WALK_POS: Vec3 = [0, 3.55, 9.05];
export const CAM_ACTION_WALK_TARGET: Vec3 = [0, -0.35, -2.9];
export const CAM_ACTION_WALK_FOV = 48;

// 4C. SPILL_AIB & PHK_MASSAL -> spotlight on cubicle hall & Commissioner gold frame (no white ceiling)
export const CAM_ACTION_HALL_POS: Vec3 = [0, 5.2, 8.2];
export const CAM_ACTION_HALL_TARGET: Vec3 = [0, 0.95, -6.1];
export const CAM_ACTION_HALL_FOV = 46;

// 5. HRD BREAK CAMERAS (Zero white ceiling; frames corridor walk, Pantry Kopi, and SCBD Balcony)
export const CAM_HRD_BREAK_WALK_POS: Vec3 = [-0.45, 3.65, 5.15];
export const CAM_HRD_BREAK_WALK_TARGET: Vec3 = [-2.15, 0.85, -7.25];
export const CAM_HRD_BREAK_WALK_FOV = 46;

export const CAM_HRD_BALCONY_POS: Vec3 = [-0.85, 2.52, -3.45];
export const CAM_HRD_BALCONY_TARGET: Vec3 = [-2.18, 1.24, -10.95];
export const CAM_HRD_BALCONY_FOV = 42;

// Bouquet Salting wide-shot camera (captures full run path + salto in vertical frame)
// Shifted right (+X) + zoomed out to keep x=±2.15 fully visible in 9:16 frame
export const CAM_BOUQUET_POS: Vec3 = [0.55, 4.9, 10.2];
export const CAM_BOUQUET_TARGET: Vec3 = [0.2, 0.45, -2.0];
export const CAM_BOUQUET_FOV = 52;

// Hold durations (seconds) for ACTION_FOCUS shots
export const ACTION_HOLD_REJECT = 2.4;
export const ACTION_HOLD_WALK = 2.9;
export const ACTION_HOLD_HALL = 3.2;
export const WIDE_HOLD_FX = 2.6;
export const WIDE_HOLD_ENTRY = 0.55;

// --- Room shell -------------------------------------------------------------
export const ROOM_HALF_WIDTH = 6.4;
export const SIDE_WALL_X = ROOM_HALF_WIDTH;
export const BACK_WALL_Z = -10.1;
export const FRONT_LOBBY_Z = 12.2;
export const WALL_HEIGHT = 8.4;
/** The open-plan hall is floor-level (kept for ejected-actor origin math). */
export const BACK_DECK_Y = 0;

// --- Executive zone (Ibu HRD) ----------------------------------------------
export const HRD_DESK_POS: Vec3 = [0, 0, -0.75];
export const HRD_CHAR_POS: Vec3 = [0, 0, -1.42];
export const HRD_BUTTON_POS: Vec3 = [0.78, 0.9, -0.45];

// ============================================================================
// GRAND TOUR BOUQUET — "Keliling Kantor" (Clockwise L-Shape, Anti-Clipping)
// ============================================================================
// Area references (audit dari layoutConstants):
// - Baris 3 kubikel: z = -8.0
// - BACK_HALL_AISLE_Z = -8.8 (lorong belakang baris 3)
// - FEATURE_PANEL_POS[2] = -9.88, COMMISSIONER_FRAME_POS[2] = -9.72 (area Komisaris)
// - GLASS_WALL_Z = -2.35 (pagar kaca belakang HRD)
// - WALKWAY_X = ±2.0, WALKWAY_HALF_WIDTH = 0.6 → celah kaca x ∈ [-2.6,-1.4] ∪ [1.4,2.6]
// - HALL_CORRIDOR_X = ±2.075 (lorong vertikal aman di luar celah kaca)
// - Meja HRD kanan: x ≈ +1.34, Pintu masuk kiri: x ≈ +1.93 → celah 0.59m < 0.75m → LEWAT KACA KANAN
//
// BACK_Z = -9.15  (100% kosong: di antara lorong belakang -8.8 & area Komisaris -9.72)
// RIGHT_FRONT_X = +2.075  (lorong kanan aman, Hindari meja HRD & kusen pintu)
export const BACK_Z = -9.15;
export const RIGHT_FRONT_X = 2.075;

// Bouquet Grand Tour Waypoints (searah jarum jam, L-shape ketat):
// WP0  Start Kursi HRD:                    [ 0.00,  0, -1.42]
// WP1  Keluar kiri kursi (hindari sandaran):[-0.95,  0, -1.48]
// WP2  Menuju celah kaca kiri (approach):  [-2.075, 0, -1.80]
// WP3  Tembus pagar kaca kiri (z=GLASS_WALL_Z):[-2.075, 0, -2.35]
// WP4  Masuk lorong belakang kiri → BACK_Z:[-2.075, 0, -9.15]
// WP5  Melintas belakang kantor (kiri→kanan):[+2.075, 0, -9.15]
// WP6  Turun ke pagar kaca kanan (z=GLASS_WALL_Z):[+2.075, 0, -2.35]
// WP7  Keluar celah kaca kanan:            [+2.075, 0, -1.80]
// WP8  Depan meja kanan (clear, z=-0.55):  [+2.075, 0, -0.55]
// WP9  Melintas depan meja → WP_SALTO:     [-2.10,  0, -0.55]  (titik salto)
//
// Pulang (setelah salto):
// WP10 WP_SALTO → mundur ke celah kaca kiri: [-2.075, 0, -1.80]
// WP11 Masuk celah kaca kiri:               [-2.075, 0, -2.35]
// WP12 Keluar celah kaca kiri:              [-2.075, 0, -1.80]
// WP13 Masuk samping kiri kursi:            [-0.95,  0, -1.48]
// WP14 Kembali duduk:                       [ 0.00,  0, -1.42]

export const BOUQUET_DESK_CORNER_POS: Vec3 = [0.95, 0.88, -0.4];
export const BOUQUET_SALTO_POINT: Vec3 = [-2.10, 0.0, -0.55];
export const BOUQUET_WAYPOINTS_RUN: Vec3[] = [
  [0.00,   0.00, -1.42],   // WP0 Start Kursi HRD
  [-0.95,  0.00, -1.48],   // WP1 Keluar samping kiri kursi
  [-2.075, 0.00, -1.80],   // WP2 Approach celah kaca kiri
  [-2.075, 0.00, -2.35],   // WP3 Tembus pagar kaca kiri (GLASS_WALL_Z)
  [-2.075, 0.00, -9.15],   // WP4 Belakang kiri (BACK_Z)
  [2.075,  0.00, -9.15],   // WP5 Melintas belakang ke kanan
  [2.075,  0.00, -2.35],   // WP6 Turun ke pagar kaca kanan
  [2.075,  0.00, -1.80],   // WP7 Keluar celah kaca kanan
  [2.075,  0.00, -0.55],   // WP8 Depan meja kanan (clear front)
  [-2.10,  0.00, -0.55],   // WP9 Melintas depan meja → WP_SALTO
];
export const BOUQUET_WAYPOINTS_RETURN: Vec3[] = [
  [-2.075, 0.00, -1.80],   // WP10 Mundur ke approach kaca kiri
  [-2.075, 0.00, -2.35],   // WP11 Masuk celah kaca kiri
  [-2.075, 0.00, -1.80],   // WP12 Keluar celah kaca kiri
  [-0.95,  0.00, -1.48],   // WP13 Masuk samping kiri kursi
  [0.00,   0.00, -1.42],   // WP14 Kembali duduk mulus
];
// Legacy alias
export const BOUQUET_WAYPOINTS: Vec3[] = BOUQUET_WAYPOINTS_RUN;

// Glass partition behind Bu HRD with two open walkways into the hall
export const GLASS_WALL_Z = -2.35;
export const GLASS_WALL_HEIGHT = 2.6;
export const WALKWAY_X = 2.0;
export const WALKWAY_HALF_WIDTH = 0.6;

// --- Interview zone ---------------------------------------------------------
export const TRAPDOOR_CENTER: Vec3 = [0, 0, 2.1];
export const TRAPDOOR_WIDTH = 2.1;
export const TRAPDOOR_DEPTH = 1.9;
export const APPLICANT_CHAIR_POS: Vec3 = [0, 0, 2.1];

// CV card offset relative to the seated applicant (left side, clear of the red button).
export const CV_CARD_OFFSET: Vec3 = [-1.2, 2.4, 0];
export const CV_CARD_SIZE: [number, number] = [1.6, 0.69];

// Glass entrance portal (front-right, framed cleanly inside 9:16 without sign clipping) and off-screen spawn point
export const ENTRANCE_DOOR_POS: Vec3 = [2.05, 0, 2.55];
export const ENTRANCE_SPAWN_POS: Vec3 = [3.45, 0, 2.55];

// Lobby waiting area (backdrop for CLOSEUP_APPLICANT)
export const LOBBY_BENCH_POS: Vec3 = [-5.7, 0, 9.4];
export const LOBBY_SIGN_POS: Vec3 = [-6.27, 2.4, 9.4];

// --- Open-plan cubicle hall (full 12/12 active desks: 3 rows x 4 columns) ---
export const CUBICLE_SLOT_COUNT = 12;
export const CUBICLE_COLUMNS_X = [-3.1, -1.05, 1.05, 3.1];
export const CUBICLE_ROWS_Z = [-3.8, -5.9, -8.0];
/** Seated employee offset inside a cubicle unit (chair side faces the camera). */
export const CUBICLE_SEAT_OFFSET: Vec3 = [0, 0.08, 0.22];
/** Safe East-West walking aisle offset (+Z) in front of each cubicle row. */
export const ROW_AISLE_OFFSET = 0.92;
/** Safe North-South corridors between outer (+/-3.1) and inner (+/-1.05) columns. */
export const HALL_CORRIDOR_X = 2.075;
/** Safe East-West back corridor behind Row 3 (-8.0) and in front of back-wall props. */
export const BACK_HALL_AISLE_Z = -8.8;

// All 12 active server slots (0..11) mapped to the 3x4 physical cubicle grid:
// Row 1 (z = -3.8): slots 0..3   (Kubikel #1..#4)
// Row 2 (z = -5.9): slots 4..7   (Kubikel #5..#8)
// Row 3 (z = -8.0): slots 8..11  (Kubikel #9..#12)
export const CUBICLE_SLOTS: Vec3[] = [
  [-3.1, BACK_DECK_Y, -3.8],
  [-1.05, BACK_DECK_Y, -3.8],
  [1.05, BACK_DECK_Y, -3.8],
  [3.1, BACK_DECK_Y, -3.8],
  [-3.1, BACK_DECK_Y, -5.9],
  [-1.05, BACK_DECK_Y, -5.9],
  [1.05, BACK_DECK_Y, -5.9],
  [3.1, BACK_DECK_Y, -5.9],
  [-3.1, BACK_DECK_Y, -8.0],
  [-1.05, BACK_DECK_Y, -8.0],
  [1.05, BACK_DECK_Y, -8.0],
  [3.1, BACK_DECK_Y, -8.0],
];

// "Pojok Magang Unpaid" (back-right corner)
export const INTERN_CORNER_POS: Vec3 = [4.05, BACK_DECK_Y, -9.25];
export const INTERN_SLOTS: Vec3[] = [
  [3.35, BACK_DECK_Y, -9.05],
  [4.75, BACK_DECK_Y, -9.3],
];
export const INTERN_AISLE_Z = BACK_HALL_AISLE_Z;

// --- Back wall feature ------------------------------------------------------
export const PANORAMA_WINDOW_SIZE: [number, number] = [12.6, 8.6];
export const PANORAMA_WINDOW_CENTER_Y = 4.65;

// Dark walnut feature panel in front of the window carrying the neon + gold frame.
// Sized to 2.9m wide so the left-corridor sliding glass door to Balkon SCBD (x = -1.93) stays wide open.
export const FEATURE_PANEL_POS: Vec3 = [0, 2.35, -9.88];
export const FEATURE_PANEL_SIZE: [number, number] = [2.9, 4.7];

// Neon sign lands safely below the compact top HUD in INTERVIEW_STAGE.
export const COMPANY_BANNER_Y = 3.68;
export const NEON_SIGN_POS: Vec3 = [0, COMPANY_BANNER_Y, -9.72];
export const NEON_SIGN_SIZE: [number, number] = [4.15, 0.76];

export const COMMISSIONER_FRAME_POS: Vec3 = [0, 2.02, -9.72];
export const COMMISSIONER_FRAME_SCALE = 1.08;
export const CREDENZA_POS: Vec3 = [0, 0, -9.58];

// --- Balkon Rehat SCBD (back-left window bay beside Pantry Kopi, facing night skyline) ---
export const BALCONY_DOOR_X = -1.93;
export const BALCONY_DOOR_WIDTH = 0.96;
export const BALCONY_CENTER: Vec3 = [-2.32, 0, -10.92];
export const BALCONY_WIDTH = 2.04;
export const BALCONY_DEPTH = 1.68;

// Safe collision-free HRD Break Waypoints:
// HRD Chair -> Left of HRD Desk -> Left Glass Walkway -> Left Hall Corridor -> Pantry Kopi -> Balcony -> Back
export const HRD_BREAK_WALK_SPEED = 2.65;
export const HRD_PANTRY_STOP_POS: Vec3 = [-4.25, 0, -8.82];
export const HRD_BALCONY_STAND_POS: Vec3 = [-2.22, 0, -10.96];
/** Slight 3/4 yaw facing the night SCBD skyline so HRD's coffee sip & smoke remain visible to camera */
export const HRD_BALCONY_CHILL_YAW = Math.PI * 0.78;

export const HRD_TO_PANTRY_PATH: Vec3[] = [
  HRD_CHAR_POS,
  [-1.62, 0, -1.48],
  [-WALKWAY_X, 0, GLASS_WALL_Z],
  [-HALL_CORRIDOR_X, 0, BACK_HALL_AISLE_Z],
  HRD_PANTRY_STOP_POS,
];

export const HRD_PANTRY_TO_BALCONY_PATH: Vec3[] = [
  HRD_PANTRY_STOP_POS,
  [BALCONY_DOOR_X, 0, BACK_HALL_AISLE_Z],
  [BALCONY_DOOR_X, 0, BACK_WALL_Z + 0.05],
  HRD_BALCONY_STAND_POS,
];

export const HRD_BACK_TO_DESK_PATH: Vec3[] = [
  HRD_BALCONY_STAND_POS,
  [BALCONY_DOOR_X, 0, BACK_WALL_Z + 0.05],
  [-HALL_CORRIDOR_X, 0, BACK_HALL_AISLE_Z],
  [-HALL_CORRIDOR_X, 0, GLASS_WALL_Z],
  [-1.62, 0, -1.48],
  HRD_CHAR_POS,
];

// --- Office props (all outside walk paths & close-up sight lines) ----------
export const PANTRY_POS: Vec3 = [-4.35, 0, -9.62];
export const WATER_DISPENSER_POS: Vec3 = [-2.68, 0, -9.45];
export const ARCHIVE_RACK_POSITIONS: Vec3[] = [
  [-4.55, 0, -4.7],
  [-4.55, 0, -6.6],
];
export const COPIER_POS: Vec3 = [4.55, 0, -4.9];

export const PLANT_POSITIONS: { pos: Vec3; scale: number }[] = [
  { pos: [-3.05, 0, 0.95], scale: 0.95 },
  { pos: [3.05, 0, 0.95], scale: 0.95 },
  { pos: [-4.9, 0, -2.9], scale: 0.9 },
  { pos: [4.6, 0, -6.7], scale: 0.9 },
  { pos: [-5.95, 0, -9.5], scale: 1.05 },
  { pos: [5.95, 0, -9.55], scale: 1.05 },
  { pos: [-3.08, 0, -11.42], scale: 0.78 },
  { pos: [2.05, 0, -9.42], scale: 0.78 },
  { pos: [-5.85, 0, 7.4], scale: 1.0 },
  { pos: [-5.85, 0, 11.3], scale: 1.1 },
];

// Building columns [x, z]
export const PILLAR_POSITIONS: [number, number][] = [
  [-5.55, -2.75],
  [5.55, -2.75],
  [-5.55, -6.9],
  [5.55, -6.9],
];

// Suspended linear pendant lights giving the high-ceiling feel
export const PENDANT_LIGHT_Z = [-3.6, -6.0, -8.4];
export const PENDANT_LIGHT_Y = 6.0;
