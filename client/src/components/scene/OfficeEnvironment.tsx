import { useEffect, useMemo } from 'react';
import { RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { BlockyCharacter } from '../BlockyCharacter';
import { boxGeo, cylGeo, planeGeo, stdMat } from '../../lib/sharedResources';
import {
  createCommissionerTexture,
  createNameplateTexture,
  createSignTexture,
  getHazardTexture,
  getNeonTexture,
  getOfficeFloorTexture,
  getOfficeRugTexture,
  getPanoramaSkylineTexture,
  getWoodFloorTexture,
} from '../../lib/textures';
import type { CommissionerInfo, EmployeeSlot } from '../../types/game';
import {
  ARCHIVE_RACK_POSITIONS,
  BACK_WALL_Z,
  BALCONY_CENTER,
  BALCONY_DEPTH,
  BALCONY_DOOR_WIDTH,
  BALCONY_DOOR_X,
  BALCONY_WIDTH,
  COMMISSIONER_FRAME_POS,
  COMMISSIONER_FRAME_SCALE,
  COPIER_POS,
  CREDENZA_POS,
  CUBICLE_SEAT_OFFSET,
  CUBICLE_SLOTS,
  ENTRANCE_DOOR_POS,
  FEATURE_PANEL_POS,
  FEATURE_PANEL_SIZE,
  FRONT_LOBBY_Z,
  GLASS_WALL_HEIGHT,
  GLASS_WALL_Z,
  INTERN_CORNER_POS,
  INTERN_SLOTS,
  LOBBY_BENCH_POS,
  LOBBY_SIGN_POS,
  NEON_SIGN_POS,
  NEON_SIGN_SIZE,
  PANORAMA_WINDOW_CENTER_Y,
  PANORAMA_WINDOW_SIZE,
  PANTRY_POS,
  PENDANT_LIGHT_Y,
  PENDANT_LIGHT_Z,
  PILLAR_POSITIONS,
  PLANT_POSITIONS,
  ROOM_HALF_WIDTH,
  TRAPDOOR_CENTER,
  WALKWAY_HALF_WIDTH,
  WALKWAY_X,
  WALL_HEIGHT,
  WATER_DISPENSER_POS,
  hrdWorldPos,
  type Vec3,
} from '../../scene/layoutConstants';
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/gameStore';
import type { StageFxType } from '../../types/game';

const CROWD_JUMP_DURATION = 0.45;

function CrowdJumpCharacter({
  employee,
  scale,
  hasLanyard,
  hasBroom,
  faceMood,
  animation,
  fxType,
  fxId,
  position,
  rotation,
  cubiclePos,
}: {
  employee: EmployeeSlot | null;
  scale?: number;
  hasLanyard?: boolean;
  hasBroom?: boolean;
  faceMood?: import('../../lib/textures').FaceMood;
  animation?: import('../BlockyCharacter').CharacterAnimation;
  fxType: StageFxType | null;
  fxId: string | null;
  position?: Vec3;
  rotation?: [number, number, number];
  cubiclePos: Vec3;
}) {
  const charRef = useRef<THREE.Group>(null);
  const waveRef = useRef({ active: false, progress: 0, baseYaw: 0 });
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const ch = charRef.current;
    if (!ch) return;

    // Animasi getar/lompat karyawan kantor pada outcome (REJECT & ACCEPTED) dihapus total:
    // karyawan tetap idle/typing tenang. Hanya wave reaksi saat Bu HRD melewati kubikel yang dipertahankan.
    const jumpY = 0;

    // --- Bouquet Grand Tour wave reaction ---
    // Trigger when HRD passes within 2.2 units of this cubicle (zero setState, ref-only)
    const dx = hrdWorldPos.x - cubiclePos[0];
    const dz = hrdWorldPos.z - cubiclePos[2];
    const dist = Math.hypot(dx, dz);
    const waveZone = dist < 2.2;

    if (waveZone && !waveRef.current.active) {
      waveRef.current.active = true;
      waveRef.current.progress = 0;
      waveRef.current.baseYaw = ch.rotation.y;
    }
    if (waveRef.current.active) {
      waveRef.current.progress = Math.min(1, waveRef.current.progress + dt * 3.5);
      const wp = waveRef.current.progress;
      // Small hop + head turn toward HRD
      const hop = Math.sin(wp * Math.PI) * 0.18;
      const lookAtHRD = Math.atan2(hrdWorldPos.x - cubiclePos[0], hrdWorldPos.z - cubiclePos[2]);
      let yawDelta = lookAtHRD - waveRef.current.baseYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      yawDelta = THREE.MathUtils.lerp(0, yawDelta, Math.sin(wp * Math.PI));
      ch.position.set(cubiclePos[0], cubiclePos[1] + jumpY + hop, cubiclePos[2]);
      ch.rotation.y = waveRef.current.baseYaw + yawDelta;
      if (wp >= 1) waveRef.current.active = false;
    } else {
      const basePos = position ?? [0, 0, 0];
      ch.position.set(basePos[0], basePos[1] + jumpY, basePos[2]);
      if (rotation) ch.rotation.set(rotation[0], rotation[1], rotation[2]);
    }
  });
  return (
    <group ref={charRef} position={position} rotation={rotation}>
      <BlockyCharacter
        scale={scale ?? 0.78}
        shirtColor={employee?.shirtColor ?? '#1f2937'}
        username={employee?.username ?? ''}
        gender={employee?.gender ?? 'male'}
        appearanceSeed={employee?.appearanceSeed ?? 'default'}
        faceMood={faceMood ?? 'working'}
        animation={animation ?? 'idle'}
        hasLanyard={hasLanyard}
        hasBroom={hasBroom}
      />
    </group>
  );
}

interface OfficeEnvironmentProps {
  cubicleEmployees: (EmployeeSlot | null)[];
  internEmployees: (EmployeeSlot | null)[];
  commissioner: CommissionerInfo | null;
  /** Newly hired staff still walking from interview chair to their cubicle/corner. */
  walkingActorIds?: string[];
  /** Seated staff temporarily away from their chair roaming the office hall. */
  roamingActorIds?: string[];
  /** Trigger crowd jumps on this FX event id/type. */
  fxType: StageFxType | null;
  fxId: string | null;
}

const CUBICLE_ACCENTS = ['#38bdf8', '#22c55e', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6'];
const BINDER_COLORS = ['#ef4444', '#3b82f6', '#eab308', '#10b981', '#a855f7'];

// Shared untextured materials (module-cached via stdMat)
const M = {
  partition: stdMat('#f1f5f9', { roughness: 0.7 }),
  deskSurface: stdMat('#ffffff', { roughness: 0.45 }),
  deskLeg: stdMat('#475569', { roughness: 0.65 }),
  monitor: stdMat('#0f172a', { roughness: 0.45 }),
  screenOn: stdMat('#38bdf8', { emissive: '#0284c7', emissiveIntensity: 0.7 }),
  screenOff: stdMat('#334155', { emissiveIntensity: 0 }),
  monitorStand: stdMat('#1e293b'),
  keyboard: stdMat('#334155'),
  chairSeat: stdMat('#1e293b'),
  chairBack: stdMat('#0f172a'),
  chairPole: stdMat('#64748b'),

  // Architecture
  wallUpper: stdMat('#f8fafc', { roughness: 0.78 }),
  wallWainscot: stdMat('#1e293b', { roughness: 0.65 }),
  wallRail: stdMat('#d97706', { roughness: 0.4, metalness: 0.35 }),
  featureWall: stdMat('#1c1917', { roughness: 0.6 }),
  woodSlat: stdMat('#92400e', { roughness: 0.55 }),
  pillar: stdMat('#e7e5e4', { roughness: 0.5 }),
  pillarTrim: stdMat('#b45309', { roughness: 0.4, metalness: 0.4 }),
  windowFrame: stdMat('#0f172a', { roughness: 0.4, metalness: 0.3 }),
  windowSill: stdMat('#334155', { roughness: 0.5 }),
  glassFrame: stdMat('#475569', { roughness: 0.35, metalness: 0.55 }),
  runnerExec: stdMat('#1e3a5f', { roughness: 0.85 }),
  runnerHall: stdMat('#475569', { roughness: 0.85 }),
  runnerEntrance: stdMat('#991b1b', { roughness: 0.85 }),
  pendantHousing: stdMat('#1e293b', { roughness: 0.4, metalness: 0.4 }),
  pendantGlow: stdMat('#fff7ed', { emissive: '#fde68a', emissiveIntensity: 1.0 }),
  cable: stdMat('#0f172a'),

  // Neon sign
  neonBox: stdMat('#090d16', { roughness: 0.4, metalness: 0.25 }),
  neonTubeCyan: stdMat('#38bdf8', { roughness: 0.2, emissive: '#0ea5e9', emissiveIntensity: 1.1 }),
  neonTubeGold: stdMat('#facc15', { roughness: 0.2, emissive: '#eab308', emissiveIntensity: 0.95 }),

  // Commissioner frame
  goldOuter: stdMat('#eab308', { metalness: 0.65, roughness: 0.26 }),
  goldInner: stdMat('#facc15', { metalness: 0.55, roughness: 0.22, emissive: '#854d0e', emissiveIntensity: 0.22 }),
  velvetMat: stdMat('#450a0a', { roughness: 0.85 }),
  lampGlow: stdMat('#fef08a', { emissive: '#facc15', emissiveIntensity: 0.9 }),
  credenza: stdMat('#292524', { roughness: 0.5 }),

  // Trapdoor pit
  pitDark: stdMat('#18181b'),
  pitSide: stdMat('#27272a'),
  pitFloor: stdMat('#450a0a'),

  // Pojok Magang
  internFloor: stdMat('#fef08a', { roughness: 0.8 }),
  signPost: stdMat('#18181b'),
  trashBin: stdMat('#475569', { roughness: 0.65 }),
  trashRim: stdMat('#1e293b', { roughness: 0.5 }),

  // Water dispenser
  dispBody: stdMat('#f8fafc', { roughness: 0.38 }),
  dispAccent: stdMat('#1e293b', { roughness: 0.5 }),
  dispTray: stdMat('#334155', { roughness: 0.45 }),
  tapHot: stdMat('#ef4444', { roughness: 0.35 }),
  tapCold: stdMat('#38bdf8', { roughness: 0.35 }),
  gallonWater: stdMat('#38bdf8', { roughness: 0.2, metalness: 0.1, emissive: '#0284c7', emissiveIntensity: 0.22 }),
  gallonCap: stdMat('#1d4ed8', { roughness: 0.4 }),

  // Archive rack / copier / pantry
  rackFrame: stdMat('#1e293b', { roughness: 0.5, metalness: 0.25 }),
  rackShelf: stdMat('#78350f', { roughness: 0.6 }),
  cabinetBody: stdMat('#334155', { roughness: 0.55 }),
  metalHandle: stdMat('#e2e8f0', { metalness: 0.6, roughness: 0.3 }),
  paperWhite: stdMat('#f8fafc', { roughness: 0.75 }),
  copierBody: stdMat('#e2e8f0', { roughness: 0.45 }),
  copierTop: stdMat('#334155', { roughness: 0.4 }),
  copierPanel: stdMat('#22d3ee', { emissive: '#0891b2', emissiveIntensity: 0.8 }),
  counterBody: stdMat('#f5f5f4', { roughness: 0.5 }),
  counterTop: stdMat('#1c1917', { roughness: 0.3 }),
  coffeeMachine: stdMat('#18181b', { metalness: 0.4, roughness: 0.35 }),
  coffeeLight: stdMat('#ef4444', { emissive: '#dc2626', emissiveIntensity: 0.9 }),
  cup: stdMat('#f8fafc', { roughness: 0.35 }),
  benchSeat: stdMat('#334155', { roughness: 0.6 }),
  benchLeg: stdMat('#94a3b8', { metalness: 0.5, roughness: 0.35 }),

  // Plants
  potBody: stdMat('#f8fafc', { roughness: 0.45 }),
  potRim: stdMat('#d97706', { roughness: 0.5 }),
  potSoil: stdMat('#451a03', { roughness: 0.9 }),
  plantStem: stdMat('#78350f', { roughness: 0.8 }),
  leafDark: stdMat('#15803d', { roughness: 0.6 }),
  leafMid: stdMat('#16a34a', { roughness: 0.55 }),
  leafBright: stdMat('#22c55e', { roughness: 0.5 }),
};

function signMat(opts: Parameters<typeof createSignTexture>[0]): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map: createSignTexture(opts) });
}

// Module-level textured materials (created once, shared forever)
const TEX = {
  porcelain: new THREE.MeshStandardMaterial({ map: getOfficeFloorTexture(), roughness: 0.55, metalness: 0.05 }),
  wood: new THREE.MeshStandardMaterial({ map: getWoodFloorTexture(), roughness: 0.6 }),
  rug: new THREE.MeshStandardMaterial({ map: getOfficeRugTexture(), roughness: 0.85 }),
  panorama: new THREE.MeshBasicMaterial({ map: getPanoramaSkylineTexture() }),
  neonMain: new THREE.MeshBasicMaterial({
    map: getNeonTexture('PT. MAJU MUNDUR SCBD', '#38bdf8'),
    transparent: true,
  }),
  glass: new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.16,
    roughness: 0.05,
    metalness: 0.1,
    depthWrite: false,
  }),
  pitSign: signMat({
    title: 'PENGANGGURAN',
    subtitle: 'LULUSAN TRAPDOOR SCBD',
    bg: '#991b1b',
    fg: '#fef08a',
    border: '#facc15',
    width: 512,
    height: 192,
  }),
  internSign: signMat({
    title: 'MAGANG UNPAID',
    subtitle: 'AREA SAPU & KOPI',
    bg: '#f59e0b',
    fg: '#09090b',
    border: '#18181b',
    width: 384,
    height: 160,
  }),
  entranceSign: signMat({
    title: 'PINTU MASUK',
    subtitle: 'PELAMAR KERJA',
    bg: '#0f172a',
    fg: '#38bdf8',
    border: '#38bdf8',
    width: 384,
    height: 112,
  }),
  walkwaySign: signMat({
    title: 'AREA KUBIKEL',
    bg: '#0f172a',
    fg: '#4ade80',
    border: '#22c55e',
    width: 320,
    height: 76,
  }),
  lobbySign: signMat({
    title: 'RUANG TUNGGU',
    subtitle: 'PELAMAR KERJA PT. MAJU MUNDUR SCBD',
    bg: '#1e1b4b',
    fg: '#facc15',
    border: '#38bdf8',
    width: 512,
    height: 170,
  }),
  pantrySign: signMat({
    title: 'PANTRY KOPI',
    bg: '#78350f',
    fg: '#fef3c7',
    border: '#fbbf24',
    width: 320,
    height: 96,
  }),
  balconySign: signMat({
    title: 'BALKON REHAT',
    subtitle: 'AREA NGOPI & SANTAI HRD',
    bg: '#0f172a',
    fg: '#fde047',
    border: '#38bdf8',
    width: 384,
    height: 116,
  }),
  hazardEdge: new THREE.MeshBasicMaterial({ map: getHazardTexture() }),
};

const SIDE_LEN = FRONT_LOBBY_Z - BACK_WALL_Z;
const SIDE_CENTER_Z = (FRONT_LOBBY_Z + BACK_WALL_Z) / 2;
const ROOM_W = ROOM_HALF_WIDTH * 2;
const HALL_DEPTH = GLASS_WALL_Z - BACK_WALL_Z;
const [WIN_W, WIN_H] = PANORAMA_WINDOW_SIZE;
const [PANEL_W, PANEL_H] = FEATURE_PANEL_SIZE;

const G = {
  // Cubicle
  partition: boxGeo(1.16, 1.1, 0.07),
  trim: boxGeo(1.18, 0.07, 0.09),
  deskSurface: boxGeo(1.08, 0.07, 0.56),
  deskLeg: boxGeo(0.07, 0.5, 0.46),
  monitor: boxGeo(0.54, 0.36, 0.06),
  screen: planeGeo(0.46, 0.28),
  monitorStand: boxGeo(0.1, 0.08, 0.08),
  keyboard: boxGeo(0.36, 0.025, 0.14),
  chairSeat: boxGeo(0.42, 0.07, 0.42),
  chairBack: boxGeo(0.4, 0.44, 0.07),
  chairPole: cylGeo(0.05, 0.05, 0.32, 8),
  nameplate: planeGeo(0.95, 0.3),
  paperStack: boxGeo(0.22, 0.06, 0.28),

  // Floors
  floorExec: boxGeo(ROOM_W, 0.4, 3.5),
  floorHall: boxGeo(ROOM_W, 0.4, HALL_DEPTH),
  floorFront: boxGeo(ROOM_W, 0.4, 3.2),
  floorFrontExt: boxGeo(ROOM_W, 0.4, FRONT_LOBBY_Z - 6.25),
  floorSide: boxGeo(ROOM_HALF_WIDTH - 1.05, 0.4, 1.9),
  rug: planeGeo(4.3, 2.02),
  runnerWalkway: planeGeo(WALKWAY_HALF_WIDTH * 1.6, 2.2),
  runnerHall: planeGeo(0.8, 7.0),
  runnerEntrance: planeGeo(1.54, 0.92),

  // Trapdoor pit
  pitFrontBack: boxGeo(2.12, 4.0, 0.08),
  pitSide: boxGeo(0.08, 4.0, 1.92),
  pitFloor: boxGeo(2.12, 0.1, 1.92),
  pitSign: planeGeo(1.9, 0.72),

  // Walls
  backWall: boxGeo(ROOM_W + 0.4, WALL_HEIGHT, 0.2),
  sideWall: boxGeo(0.22, WALL_HEIGHT, SIDE_LEN),
  sideWainscot: boxGeo(0.06, 1.35, SIDE_LEN - 0.2),
  sideRail: boxGeo(0.08, 0.07, SIDE_LEN - 0.2),
  lobbyWall: boxGeo(4.8, 6.0, 0.2),
  pillar: boxGeo(0.55, WALL_HEIGHT, 0.55),
  pillarBase: boxGeo(0.62, 0.14, 0.62),
  pillarBand: boxGeo(0.6, 0.06, 0.6),

  // Panoramic window (skyline backdrop recessed behind Balkon SCBD so outdoor view is unobstructed)
  skyBackdropWall: boxGeo(ROOM_W + 5.2, WALL_HEIGHT + 2.0, 0.2),
  winPlane: planeGeo(WIN_W + 4.8, WIN_H + 1.4),
  winMullionV: boxGeo(0.08, WIN_H, 0.06),
  winTransom: boxGeo(WIN_W, 0.06, 0.06),
  winTopRail: boxGeo(WIN_W + 0.2, 0.14, 0.1),
  winSillLeft: boxGeo(ROOM_HALF_WIDTH + (BALCONY_DOOR_X - BALCONY_DOOR_WIDTH / 2) + 0.2, 0.12, 0.24),
  winSillRight: boxGeo(ROOM_HALF_WIDTH - (BALCONY_DOOR_X + BALCONY_DOOR_WIDTH / 2) + 0.2, 0.12, 0.24),

  // Balkon Rehat SCBD
  balconyDeck: boxGeo(BALCONY_WIDTH, 0.24, BALCONY_DEPTH),
  balconyCurbF: boxGeo(BALCONY_WIDTH + 0.08, 0.12, 0.1),
  balconyCurbS: boxGeo(0.1, 0.12, BALCONY_DEPTH),
  balconyGlassF: boxGeo(BALCONY_WIDTH - 0.12, 0.96, 0.03),
  balconyGlassS: boxGeo(0.03, 0.96, BALCONY_DEPTH - 0.12),
  balconyRailF: boxGeo(BALCONY_WIDTH + 0.06, 0.055, 0.07),
  balconyRailS: boxGeo(0.07, 0.055, BALCONY_DEPTH + 0.04),
  balconyPost: boxGeo(0.075, 1.08, 0.075),
  balconyDoorJamb: boxGeo(0.09, 2.42, 0.12),
  balconyDoorHeader: boxGeo(BALCONY_DOOR_WIDTH + 0.22, 0.14, 0.14),
  balconySlidingLeaf: boxGeo(BALCONY_DOOR_WIDTH * 0.92, 2.3, 0.04),
  balconySign: planeGeo(1.18, 0.36),

  // Feature wall
  featurePanel: boxGeo(PANEL_W, PANEL_H, 0.12),
  featureSlat: boxGeo(0.08, 3.8, 0.05),
  credenza: boxGeo(2.4, 0.6, 0.42),
  credenzaTop: boxGeo(2.44, 0.04, 0.44),

  // Neon
  neonBacking: boxGeo(NEON_SIGN_SIZE[0], NEON_SIGN_SIZE[1], 0.09),
  neonTubeH: boxGeo(NEON_SIGN_SIZE[0] + 0.06, 0.045, 0.05),
  neonTubeV: boxGeo(0.045, NEON_SIGN_SIZE[1] + 0.06, 0.05),
  neonTextPlane: planeGeo(NEON_SIGN_SIZE[0] - 0.14, NEON_SIGN_SIZE[1] - 0.1),

  // Commissioner frame (scaled by COMMISSIONER_FRAME_SCALE)
  commOuter: boxGeo(2.54, 1.78, 0.12),
  commInner: boxGeo(2.34, 1.58, 0.15),
  commVelvet: boxGeo(2.22, 1.46, 0.16),
  commPhoto: planeGeo(2.14, 1.38),
  commCornerStud: boxGeo(0.16, 0.16, 0.17),
  commLampArm: boxGeo(0.08, 0.08, 0.24),
  commLampBar: boxGeo(1.25, 0.08, 0.1),
  commLampGlow: boxGeo(1.12, 0.04, 0.06),

  // Glass partition
  glassTopRail: boxGeo(ROOM_W, 0.09, 0.09),
  doorPost: boxGeo(0.1, GLASS_WALL_HEIGHT, 0.1),
  glassPost: boxGeo(0.05, GLASS_WALL_HEIGHT, 0.07),
  walkwaySign: planeGeo(1.1, 0.26),

  // Pendant lights
  pendantHousing: boxGeo(7.0, 0.1, 0.28),
  pendantGlow: boxGeo(6.8, 0.04, 0.2),
  pendantCable: boxGeo(0.02, WALL_HEIGHT - PENDANT_LIGHT_Y, 0.02),

  // Entrance portal
  portalPost: boxGeo(0.12, 2.6, 0.12),
  portalHeader: boxGeo(0.16, 0.22, 1.52),
  portalDoor: boxGeo(0.03, 2.3, 0.64),
  portalSign: planeGeo(1.4, 0.4),

  // Lobby
  benchSeat: boxGeo(1.6, 0.08, 0.46),
  benchBack: boxGeo(1.6, 0.5, 0.08),
  benchLeg: boxGeo(0.06, 0.44, 0.4),
  lobbySign: planeGeo(2.1, 0.7),

  // Pojok Magang
  internMat: boxGeo(2.7, 0.03, 1.2),
  hazardEdge: planeGeo(2.7, 0.16),
  internSignPost: boxGeo(0.07, 1.6, 0.07),
  internSign: planeGeo(1.3, 0.52),
  trashBin: cylGeo(0.18, 0.14, 0.45, 10),
  trashRim: cylGeo(0.19, 0.19, 0.05, 10),

  // Water dispenser
  dispBody: boxGeo(0.46, 0.98, 0.44),
  dispBase: boxGeo(0.465, 0.32, 0.445),
  dispTopCollar: cylGeo(0.16, 0.2, 0.08, 12),
  dispNiche: boxGeo(0.32, 0.26, 0.05),
  dispTray: boxGeo(0.34, 0.05, 0.12),
  dispTap: boxGeo(0.05, 0.08, 0.08),
  dispGallon: cylGeo(0.17, 0.17, 0.44, 12),
  dispGallonNeck: cylGeo(0.07, 0.12, 0.1, 10),
  dispGallonTop: cylGeo(0.15, 0.17, 0.05, 12),
  dispCupSleeve: cylGeo(0.045, 0.045, 0.28, 8),

  // Archive rack
  rackPost: boxGeo(0.06, 1.66, 0.06),
  rackShelf: boxGeo(0.84, 0.05, 0.42),
  rackBaseDrawer: boxGeo(0.8, 0.36, 0.4),
  rackHandle: boxGeo(0.22, 0.035, 0.04),
  binder: boxGeo(0.09, 0.28, 0.3),
  binderLabel: boxGeo(0.05, 0.12, 0.01),

  // Copier
  copierBody: boxGeo(0.72, 0.86, 0.58),
  copierTop: boxGeo(0.74, 0.12, 0.6),
  copierPanel: boxGeo(0.26, 0.04, 0.14),
  copierTray: boxGeo(0.4, 0.03, 0.26),

  // Pantry
  counterBody: boxGeo(2.8, 0.88, 0.6),
  counterTop: boxGeo(2.9, 0.05, 0.66),
  coffeeMachine: boxGeo(0.36, 0.46, 0.32),
  coffeeLight: boxGeo(0.06, 0.06, 0.02),
  microwave: boxGeo(0.5, 0.3, 0.36),
  cup: cylGeo(0.045, 0.04, 0.1, 8),
  pantrySign: planeGeo(1.2, 0.36),

  // Plant
  potBody: boxGeo(0.44, 0.42, 0.44),
  potRim: boxGeo(0.48, 0.07, 0.48),
  potSoil: boxGeo(0.38, 0.04, 0.38),
  plantStem: cylGeo(0.035, 0.045, 0.52, 6),
  leafLarge: boxGeo(0.28, 0.05, 0.42),
  leafMed: boxGeo(0.22, 0.05, 0.34),
  leafTop: boxGeo(0.2, 0.26, 0.2),
};

const accentMats = CUBICLE_ACCENTS.map((c) => stdMat(c, { roughness: 0.4 }));
const binderMats = BINDER_COLORS.map((c) => stdMat(c, { roughness: 0.55 }));

const WIN_MULLION_X = [-6.1, -4.07, 2.03, 4.07, 6.1];
const FEATURE_SLAT_X = [-1.36, -1.22, 1.22, 1.36];

// Glass partition segments [xMin, xMax] leaving 2 open walkways at x = +/-WALKWAY_X
const WALK_GAP_IN = WALKWAY_X - WALKWAY_HALF_WIDTH;
const WALK_GAP_OUT = WALKWAY_X + WALKWAY_HALF_WIDTH;
const GLASS_SEGMENTS: [number, number][] = [
  [-ROOM_HALF_WIDTH, -WALK_GAP_OUT],
  [-WALK_GAP_IN, WALK_GAP_IN],
  [WALK_GAP_OUT, ROOM_HALF_WIDTH],
];

function GlassPartition() {
  return (
    <group position={[0, 0, GLASS_WALL_Z]}>
      {GLASS_SEGMENTS.map(([x0, x1], idx) => {
        const w = x1 - x0;
        const cx = (x0 + x1) / 2;
        const posts = Math.max(1, Math.ceil(w / 1.3));
        return (
          <group key={idx}>
            <mesh
              position={[cx, GLASS_WALL_HEIGHT / 2, 0]}
              geometry={boxGeo(w, GLASS_WALL_HEIGHT - 0.12, 0.03)}
              material={TEX.glass}
            />
            <mesh position={[cx, 0.04, 0]} geometry={boxGeo(w, 0.08, 0.08)} material={M.glassFrame} />
            {Array.from({ length: posts - 1 }, (_, i) => (
              <mesh
                key={i}
                position={[x0 + (w / posts) * (i + 1), GLASS_WALL_HEIGHT / 2, 0]}
                geometry={G.glassPost}
                material={M.glassFrame}
              />
            ))}
          </group>
        );
      })}
      <mesh position={[0, GLASS_WALL_HEIGHT, 0]} geometry={G.glassTopRail} material={M.glassFrame} />
      {/* Walkway door frames + signs */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * WALK_GAP_IN, GLASS_WALL_HEIGHT / 2, 0]} geometry={G.doorPost} material={M.windowFrame} />
          <mesh position={[side * WALK_GAP_OUT, GLASS_WALL_HEIGHT / 2, 0]} geometry={G.doorPost} material={M.windowFrame} />
          <mesh
            position={[side * WALKWAY_X, GLASS_WALL_HEIGHT + 0.22, 0.06]}
            geometry={G.walkwaySign}
            material={TEX.walkwaySign}
          />
        </group>
      ))}
    </group>
  );
}

function PanoramicBackWall() {
  const winBottom = PANORAMA_WINDOW_CENTER_Y - WIN_H / 2;
  const winTop = PANORAMA_WINDOW_CENTER_Y + WIN_H / 2;
  const doorLeft = BALCONY_DOOR_X - BALCONY_DOOR_WIDTH / 2;
  const doorRight = BALCONY_DOOR_X + BALCONY_DOOR_WIDTH / 2;
  const leftSillCenter = (-ROOM_HALF_WIDTH - 0.2 + doorLeft) / 2;
  const rightSillCenter = (doorRight + ROOM_HALF_WIDTH + 0.2) / 2;
  const skyZ = BACK_WALL_Z - 2.35;

  return (
    <group>
      {/* Recessed night SCBD skyline backdrop behind Balkon SCBD */}
      <mesh position={[0, WALL_HEIGHT / 2, skyZ - 0.12]} geometry={G.skyBackdropWall} material={M.wallUpper} />
      <mesh
        position={[0, PANORAMA_WINDOW_CENTER_Y, skyZ]}
        geometry={G.winPlane}
        material={TEX.panorama}
      />
      {WIN_MULLION_X.map((mx) => (
        <mesh key={mx} position={[mx, PANORAMA_WINDOW_CENTER_Y, BACK_WALL_Z + 0.06]} geometry={G.winMullionV} material={M.windowFrame} />
      ))}
      <mesh position={[0, 5.2, BACK_WALL_Z + 0.06]} geometry={G.winTransom} material={M.windowFrame} />
      <mesh position={[0, winTop + 0.07, BACK_WALL_Z + 0.06]} geometry={G.winTopRail} material={M.windowFrame} />
      {/* Split sill leaving a flush floor walkthrough at the Balkon SCBD sliding glass door */}
      <mesh position={[leftSillCenter, winBottom - 0.06, BACK_WALL_Z + 0.1]} geometry={G.winSillLeft} material={M.windowSill} />
      <mesh position={[rightSillCenter, winBottom - 0.06, BACK_WALL_Z + 0.1]} geometry={G.winSillRight} material={M.windowSill} />
    </group>
  );
}

function ScbdBalcony() {
  const [bx, , bz] = BALCONY_CENTER;
  const halfW = BALCONY_WIDTH / 2;
  const halfD = BALCONY_DEPTH / 2;
  const frontZ = bz - halfD;
  const doorZ = BACK_WALL_Z + 0.06;
  const doorLeft = BALCONY_DOOR_X - BALCONY_DOOR_WIDTH / 2;
  const doorRight = BALCONY_DOOR_X + BALCONY_DOOR_WIDTH / 2;

  return (
    <group>
      {/* Open Sliding Glass Doorway Frame + "BALKON REHAT" Plaque */}
      <mesh position={[doorLeft, 1.21, doorZ]} geometry={G.balconyDoorJamb} material={M.windowFrame} />
      <mesh position={[doorRight, 1.21, doorZ]} geometry={G.balconyDoorJamb} material={M.windowFrame} />
      <mesh position={[BALCONY_DOOR_X, 2.44, doorZ]} geometry={G.balconyDoorHeader} material={M.windowFrame} />
      {/* Slid-open glass door leaf parked neatly to the left of the opening */}
      <mesh
        position={[doorLeft - BALCONY_DOOR_WIDTH * 0.44, 1.16, doorZ + 0.05]}
        geometry={G.balconySlidingLeaf}
        material={TEX.glass}
      />
      <mesh
        position={[BALCONY_DOOR_X, 2.72, doorZ + 0.08]}
        geometry={G.balconySign}
        material={TEX.balconySign}
      />

      {/* Outdoor Balcony Deck + Thin Glass & Brushed Steel Railing facing SCBD Night Skyline */}
      <mesh position={[bx, -0.12, bz]} geometry={G.balconyDeck} material={TEX.wood} />
      <mesh position={[bx, 0.05, frontZ]} geometry={G.balconyCurbF} material={M.windowSill} />
      <mesh position={[bx - halfW, 0.05, bz]} geometry={G.balconyCurbS} material={M.windowSill} />
      <mesh position={[bx + halfW, 0.05, bz]} geometry={G.balconyCurbS} material={M.windowSill} />

      {/* Glass safety balustrade */}
      <mesh position={[bx, 0.56, frontZ]} geometry={G.balconyGlassF} material={TEX.glass} />
      <mesh position={[bx - halfW, 0.56, bz]} geometry={G.balconyGlassS} material={TEX.glass} />
      <mesh position={[bx + halfW, 0.56, bz]} geometry={G.balconyGlassS} material={TEX.glass} />

      {/* Top metal handrails + corner posts */}
      <mesh position={[bx, 1.06, frontZ]} geometry={G.balconyRailF} material={M.metalHandle} />
      <mesh position={[bx - halfW, 1.06, bz]} geometry={G.balconyRailS} material={M.metalHandle} />
      <mesh position={[bx + halfW, 1.06, bz]} geometry={G.balconyRailS} material={M.metalHandle} />
      <mesh position={[bx - halfW, 0.54, frontZ]} geometry={G.balconyPost} material={M.glassFrame} />
      <mesh position={[bx + halfW, 0.54, frontZ]} geometry={G.balconyPost} material={M.glassFrame} />
      <mesh position={[bx - halfW, 0.54, bz + halfD - 0.04]} geometry={G.balconyPost} material={M.glassFrame} />
      <mesh position={[bx + halfW, 0.54, bz + halfD - 0.04]} geometry={G.balconyPost} material={M.glassFrame} />
    </group>
  );
}

function FeatureWall({ commissionerMat }: { commissionerMat: THREE.Material }) {
  return (
    <group>
      {/* Dark walnut feature panel + vertical slats */}
      <mesh position={FEATURE_PANEL_POS} geometry={G.featurePanel} material={M.featureWall} />
      {FEATURE_SLAT_X.map((sx) => (
        <mesh
          key={sx}
          position={[sx, 2.0, FEATURE_PANEL_POS[2] + 0.08]}
          geometry={G.featureSlat}
          material={M.woodSlat}
        />
      ))}

      {/* Luxury Gold Frame "KOMISARIS UTAMA" */}
      <group position={COMMISSIONER_FRAME_POS} scale={COMMISSIONER_FRAME_SCALE}>
        <mesh geometry={G.commOuter} material={M.goldOuter} />
        <mesh position={[0, 0, 0.015]} geometry={G.commInner} material={M.goldInner} />
        <mesh position={[0, 0, 0.025]} geometry={G.commVelvet} material={M.velvetMat} />
        <mesh position={[0, 0, 0.11]} geometry={G.commPhoto} material={commissionerMat} />
        <mesh position={[-1.18, 0.8, 0.03]} geometry={G.commCornerStud} material={M.goldInner} />
        <mesh position={[1.18, 0.8, 0.03]} geometry={G.commCornerStud} material={M.goldInner} />
        <mesh position={[-1.18, -0.8, 0.03]} geometry={G.commCornerStud} material={M.goldInner} />
        <mesh position={[1.18, -0.8, 0.03]} geometry={G.commCornerStud} material={M.goldInner} />
        <mesh position={[-0.36, 0.94, 0.1]} geometry={G.commLampArm} material={M.goldOuter} />
        <mesh position={[0.36, 0.94, 0.1]} geometry={G.commLampArm} material={M.goldOuter} />
        <mesh position={[0, 0.94, 0.22]} geometry={G.commLampBar} material={M.goldOuter} />
        <mesh position={[0, 0.89, 0.22]} geometry={G.commLampGlow} material={M.lampGlow} />
      </group>

      {/* Executive credenza below the frame */}
      <group position={CREDENZA_POS}>
        <mesh position={[0, 0.3, 0]} geometry={G.credenza} material={M.credenza} />
        <mesh position={[0, 0.62, 0]} geometry={G.credenzaTop} material={M.goldOuter} />
      </group>
    </group>
  );
}

function PendantLights() {
  const cableY = (PENDANT_LIGHT_Y + WALL_HEIGHT) / 2;
  return (
    <group>
      {PENDANT_LIGHT_Z.map((z) => (
        <group key={z} position={[0, 0, z]}>
          <mesh position={[0, PENDANT_LIGHT_Y + 0.06, 0]} geometry={G.pendantHousing} material={M.pendantHousing} />
          <mesh position={[0, PENDANT_LIGHT_Y, 0]} geometry={G.pendantGlow} material={M.pendantGlow} />
          <mesh position={[-3.0, cableY, 0]} geometry={G.pendantCable} material={M.cable} />
          <mesh position={[3.0, cableY, 0]} geometry={G.pendantCable} material={M.cable} />
        </group>
      ))}
    </group>
  );
}

function EntrancePortal() {
  const [ex, , ez] = ENTRANCE_DOOR_POS;
  return (
    <group>
      {/* Red arrival carpet at doorway (shortened cleanly so it never touches CAUTION: PENGANGGURAN trapdoor frame) */}
      <mesh receiveShadow position={[ex + 0.24, 0.006, ez]} rotation={[-Math.PI / 2, 0, 0]} geometry={G.runnerEntrance} material={M.runnerEntrance} />
      <group position={[ex, 0, ez]}>
        <mesh position={[0, 1.3, -0.7]} geometry={G.portalPost} material={M.windowFrame} />
        <mesh position={[0, 1.3, 0.7]} geometry={G.portalPost} material={M.windowFrame} />
        <mesh position={[0, 2.62, 0]} geometry={G.portalHeader} material={M.windowFrame} />
        {/* Glass door leaves swung open */}
        <group position={[0, 0, -0.64]} rotation={[0, -1.1, 0]}>
          <mesh position={[0, 1.18, 0.32]} geometry={G.portalDoor} material={TEX.glass} />
        </group>
        <group position={[0, 0, 0.64]} rotation={[0, 1.1, 0]}>
          <mesh position={[0, 1.18, -0.32]} geometry={G.portalDoor} material={TEX.glass} />
        </group>
        <mesh position={[-0.36, 2.86, -0.22]} scale={0.82} geometry={G.portalSign} material={TEX.entranceSign} />
      </group>
    </group>
  );
}

function LobbyWaitingArea() {
  return (
    <group>
      <mesh position={[-4.0, 3.0, FRONT_LOBBY_Z + 0.1]} geometry={G.lobbyWall} material={M.wallUpper} />
      <group position={LOBBY_BENCH_POS} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, 0.46, 0]} geometry={G.benchSeat} material={M.benchSeat} />
        <mesh position={[0, 0.72, -0.22]} geometry={G.benchBack} material={M.benchSeat} />
        <mesh position={[-0.7, 0.22, 0]} geometry={G.benchLeg} material={M.benchLeg} />
        <mesh position={[0.7, 0.22, 0]} geometry={G.benchLeg} material={M.benchLeg} />
      </group>
      <mesh position={LOBBY_SIGN_POS} rotation={[0, Math.PI / 2, 0]} geometry={G.lobbySign} material={TEX.lobbySign} />
    </group>
  );
}

function WaterDispenser({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.49, 0]} geometry={G.dispBody} material={M.dispBody} />
      <mesh position={[0, 0.16, 0.005]} geometry={G.dispBase} material={M.dispAccent} />
      <mesh position={[0, 0.68, 0.205]} geometry={G.dispNiche} material={M.dispAccent} />
      <mesh position={[0, 0.55, 0.24]} geometry={G.dispTray} material={M.dispTray} />
      <mesh position={[-0.07, 0.72, 0.23]} geometry={G.dispTap} material={M.tapHot} />
      <mesh position={[0.07, 0.72, 0.23]} geometry={G.dispTap} material={M.tapCold} />
      <mesh position={[-0.26, 0.7, 0.08]} geometry={G.dispCupSleeve} material={M.dispTray} />
      <mesh position={[0, 1.02, 0]} geometry={G.dispTopCollar} material={M.dispAccent} />
      <mesh position={[0, 1.1, 0]} geometry={G.dispGallonNeck} material={M.gallonCap} />
      <mesh position={[0, 1.34, 0]} geometry={G.dispGallon} material={M.gallonWater} />
      <mesh position={[0, 1.57, 0]} geometry={G.dispGallonTop} material={M.gallonCap} />
    </group>
  );
}

function ArchiveRack({ position, rotationY }: { position: Vec3; rotationY: number }) {
  const shelfHeights = [0.42, 0.82, 1.22, 1.62];
  const binderX = [-0.28, -0.15, -0.02, 0.12, 0.25];
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[-0.39, 0.83, -0.18]} geometry={G.rackPost} material={M.rackFrame} />
      <mesh position={[0.39, 0.83, -0.18]} geometry={G.rackPost} material={M.rackFrame} />
      <mesh position={[-0.39, 0.83, 0.18]} geometry={G.rackPost} material={M.rackFrame} />
      <mesh position={[0.39, 0.83, 0.18]} geometry={G.rackPost} material={M.rackFrame} />
      <mesh position={[0, 0.2, 0]} geometry={G.rackBaseDrawer} material={M.cabinetBody} />
      <mesh position={[0, 0.22, 0.21]} geometry={G.rackHandle} material={M.metalHandle} />
      {shelfHeights.map((sy) => (
        <mesh key={sy} position={[0, sy, 0]} geometry={G.rackShelf} material={M.rackShelf} />
      ))}
      {[0.58, 0.98, 1.38].map((rowY, rIdx) => (
        <group key={rowY} position={[0, rowY, 0]}>
          {binderX.map((bx, bIdx) => (
            <group key={bx} position={[bx, 0, 0]}>
              <mesh geometry={G.binder} material={binderMats[(rIdx * 2 + bIdx) % binderMats.length]} />
              <mesh position={[0, 0.03, 0.152]} geometry={G.binderLabel} material={M.paperWhite} />
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

function Copier({ position }: { position: Vec3 }) {
  return (
    <group position={position} rotation={[0, -0.35, 0]}>
      <mesh position={[0, 0.43, 0]} geometry={G.copierBody} material={M.copierBody} />
      <mesh position={[0, 0.92, 0]} geometry={G.copierTop} material={M.copierTop} />
      <mesh position={[0.18, 0.99, 0.18]} geometry={G.copierPanel} material={M.copierPanel} />
      <mesh position={[-0.42, 0.62, 0]} rotation={[0, 0, 0.2]} geometry={G.copierTray} material={M.paperWhite} />
    </group>
  );
}

function Pantry({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.44, 0]} geometry={G.counterBody} material={M.counterBody} />
      <mesh position={[0, 0.905, 0]} geometry={G.counterTop} material={M.counterTop} />
      <mesh position={[-0.8, 1.16, -0.05]} geometry={G.coffeeMachine} material={M.coffeeMachine} />
      <mesh position={[-0.72, 1.24, 0.115]} geometry={G.coffeeLight} material={M.coffeeLight} />
      <mesh position={[0.72, 1.08, -0.05]} geometry={G.microwave} material={M.coffeeMachine} />
      {[-0.32, -0.16, 0.0].map((cx) => (
        <mesh key={cx} position={[cx, 0.98, 0.12]} geometry={G.cup} material={M.cup} />
      ))}
      <mesh position={[0, 1.78, 0.02]} geometry={G.pantrySign} material={TEX.pantrySign} />
    </group>
  );
}

function OrnamentalPlant({ position, scale = 1 }: { position: Vec3; scale?: number }) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.21, 0]} geometry={G.potBody} material={M.potBody} />
      <mesh position={[0, 0.42, 0]} geometry={G.potRim} material={M.potRim} />
      <mesh position={[0, 0.43, 0]} geometry={G.potSoil} material={M.potSoil} />
      <mesh position={[0, 0.66, 0]} geometry={G.plantStem} material={M.plantStem} />
      <mesh position={[0, 0.62, 0.18]} rotation={[0.38, 0, 0]} geometry={G.leafLarge} material={M.leafDark} />
      <mesh position={[0, 0.62, -0.18]} rotation={[-0.38, 0, 0]} geometry={G.leafLarge} material={M.leafDark} />
      <mesh position={[-0.18, 0.66, 0]} rotation={[0, 0, 0.42]} geometry={G.leafLarge} material={M.leafMid} />
      <mesh position={[0.18, 0.66, 0]} rotation={[0, 0, -0.42]} geometry={G.leafLarge} material={M.leafMid} />
      <mesh position={[-0.14, 0.84, 0.14]} rotation={[0.28, 0.6, 0.28]} geometry={G.leafMed} material={M.leafBright} />
      <mesh position={[0.14, 0.84, 0.14]} rotation={[0.28, -0.6, -0.28]} geometry={G.leafMed} material={M.leafBright} />
      <mesh position={[-0.13, 0.86, -0.13]} rotation={[-0.28, -0.6, 0.28]} geometry={G.leafMed} material={M.leafMid} />
      <mesh position={[0.13, 0.86, -0.13]} rotation={[-0.28, 0.6, -0.28]} geometry={G.leafMed} material={M.leafBright} />
      <mesh position={[0, 0.98, 0]} rotation={[0, 0.4, 0]} geometry={G.leafTop} material={M.leafBright} />
    </group>
  );
}

function CubicleUnit({
  index,
  position,
  employee,
  isWalkingIn = false,
  isRoaming = false,
  fxType,
  fxId,
}: {
  index: number;
  position: Vec3;
  employee: EmployeeSlot | null;
  isWalkingIn?: boolean;
  isRoaming?: boolean;
  fxType?: StageFxType | null;
  fxId?: string | null;
}) {
  const nameplateTex = useMemo(
    () => (employee ? createNameplateTexture(employee.username, `KUBIKEL #${index + 1}`) : null),
    [employee, index]
  );
  const nameplateMat = useMemo(
    () => (nameplateTex ? new THREE.MeshBasicMaterial({ map: nameplateTex }) : null),
    [nameplateTex]
  );

  useEffect(() => {
    return () => {
      nameplateMat?.dispose();
      nameplateTex?.dispose();
    };
  }, [nameplateTex, nameplateMat]);

  // Desk stays "claimed" (monitor ON + nameplate visible) while its owner roams the hall,
  // whereas only the seated character mesh steps away from the chair.
  const deskClaimed = Boolean(employee) && !isWalkingIn;
  const showSeatedCharacter = deskClaimed && !isRoaming;

  return (
    <group position={position}>
      <mesh castShadow receiveShadow position={[0, 0.55, -0.44]} geometry={G.partition} material={M.partition} />
      <mesh position={[0, 1.13, -0.44]} geometry={G.trim} material={accentMats[index % accentMats.length]} />
      <mesh castShadow receiveShadow position={[0, 0.52, -0.15]} geometry={G.deskSurface} material={M.deskSurface} />
      <mesh position={[-0.48, 0.25, -0.15]} geometry={G.deskLeg} material={M.deskLeg} />
      <mesh position={[0.48, 0.25, -0.15]} geometry={G.deskLeg} material={M.deskLeg} />
      <mesh position={[0, 0.78, -0.28]} geometry={G.monitor} material={M.monitor} />
      <mesh position={[0, 0.78, -0.248]} geometry={G.screen} material={deskClaimed ? M.screenOn : M.screenOff} />
      <mesh position={[0, 0.58, -0.28]} geometry={G.monitorStand} material={M.monitorStand} />
      <mesh position={[0, 0.565, -0.04]} geometry={G.keyboard} material={M.keyboard} />
      {!deskClaimed && (
        <mesh position={[0.34, 0.585, -0.1]} rotation={[0, 0.2, 0]} geometry={G.paperStack} material={M.paperWhite} />
      )}
      <group position={[0, 0, 0.25]}>
        <mesh position={[0, 0.34, 0]} geometry={G.chairSeat} material={M.chairSeat} />
        <mesh position={[0, 0.58, 0.18]} geometry={G.chairBack} material={M.chairBack} />
        <mesh position={[0, 0.17, 0]} geometry={G.chairPole} material={M.chairPole} />
      </group>

      {employee && deskClaimed && (
        <group>
          {showSeatedCharacter && (
            <CrowdJumpCharacter
              position={CUBICLE_SEAT_OFFSET}
              rotation={[0, Math.PI, 0]}
              employee={employee}
              scale={0.78}
              faceMood="working"
              animation="typing"
              hasLanyard
              fxType={fxType ?? null}
              fxId={fxId ?? null}
              cubiclePos={[
                position[0] + CUBICLE_SEAT_OFFSET[0],
                position[1] + CUBICLE_SEAT_OFFSET[1],
                position[2] + CUBICLE_SEAT_OFFSET[2],
              ]}
            />
          )}
          {nameplateMat && (
            <mesh position={[0, 1.48, -0.2]} geometry={G.nameplate} material={nameplateMat} />
          )}
        </group>
      )}
    </group>
  );
}

export function OfficeEnvironment({
  cubicleEmployees,
  internEmployees,
  commissioner,
  walkingActorIds = [],
  roamingActorIds = [],
  fxType = null,
  fxId = null,
}: OfficeEnvironmentProps) {
  const commissionerTex = useMemo(() => createCommissionerTexture(commissioner), [commissioner]);
  const commissionerMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: commissionerTex }),
    [commissionerTex]
  );

  useEffect(() => {
    return () => {
      commissionerMat.dispose();
      commissionerTex.dispose();
    };
  }, [commissionerTex, commissionerMat]);

  return (
    <group>
      {/* --- Floors (fixed colliders) around the trapdoor opening x[-1.05,1.05] z[1.15,3.05] --- */}
      <RigidBody type="fixed" colliders="cuboid" friction={0.8}>
        <mesh receiveShadow position={[0, -0.2, -0.6]} geometry={G.floorExec} material={TEX.porcelain} />
      </RigidBody>
      <RigidBody type="fixed" colliders="cuboid" friction={0.8}>
        <mesh receiveShadow position={[0, -0.2, (GLASS_WALL_Z + BACK_WALL_Z) / 2]} geometry={G.floorHall} material={TEX.wood} />
      </RigidBody>
      <RigidBody type="fixed" colliders="cuboid" friction={0.8}>
        <mesh receiveShadow position={[0, -0.2, 4.65]} geometry={G.floorFront} material={TEX.porcelain} />
      </RigidBody>
      <RigidBody type="fixed" colliders="cuboid" friction={0.8}>
        <mesh receiveShadow position={[-(ROOM_HALF_WIDTH + 1.05) / 2, -0.2, 2.1]} geometry={G.floorSide} material={TEX.porcelain} />
      </RigidBody>
      <RigidBody type="fixed" colliders="cuboid" friction={0.8}>
        <mesh receiveShadow position={[(ROOM_HALF_WIDTH + 1.05) / 2, -0.2, 2.1]} geometry={G.floorSide} material={TEX.porcelain} />
      </RigidBody>
      {/* Visual-only lobby floor (CLOSEUP_APPLICANT backdrop) */}
      <mesh receiveShadow position={[0, -0.2, (6.25 + FRONT_LOBBY_Z) / 2]} geometry={G.floorFrontExt} material={TEX.porcelain} />

      {/* Executive rug + walkway runners + hall center aisle runner (shifted -Z for clean gap before trapdoor frame) */}
      <mesh receiveShadow position={[0, 0.006, -1.08]} rotation={[-Math.PI / 2, 0, 0]} geometry={G.rug} material={TEX.rug} />
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          receiveShadow
          position={[side * WALKWAY_X, 0.009, -1.25]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={G.runnerWalkway}
          material={M.runnerExec}
        />
      ))}
      <mesh receiveShadow position={[0, 0.007, -5.95]} rotation={[-Math.PI / 2, 0, 0]} geometry={G.runnerHall} material={M.runnerHall} />

      {/* Trapdoor Pit Visual Shaft ("PENGANGGURAN") */}
      <group position={[TRAPDOOR_CENTER[0], 0, TRAPDOOR_CENTER[2]]}>
        <mesh position={[0, -2.0, -0.96]} geometry={G.pitFrontBack} material={M.pitDark} />
        <mesh position={[-1.06, -2.0, 0]} geometry={G.pitSide} material={M.pitSide} />
        <mesh position={[1.06, -2.0, 0]} geometry={G.pitSide} material={M.pitSide} />
        <mesh position={[0, -2.0, 0.96]} geometry={G.pitFrontBack} material={M.pitDark} />
        <mesh position={[0, -3.9, 0]} geometry={G.pitFloor} material={M.pitFloor} />
        <mesh position={[0, -1.15, -0.78]} rotation={[-0.45, 0, 0]} geometry={G.pitSign} material={TEX.pitSign} />
      </group>

      {/* --- Room shell: side walls, pillars, high-ceiling pendant lights --- */}
      {[-1, 1].map((dir) => (
        <group key={dir} position={[dir * (ROOM_HALF_WIDTH + 0.11), 0, SIDE_CENTER_Z]}>
          <mesh position={[0, WALL_HEIGHT / 2, 0]} geometry={G.sideWall} material={M.wallUpper} />
          <mesh position={[-dir * 0.14, 0.675, 0]} geometry={G.sideWainscot} material={M.wallWainscot} />
          <mesh position={[-dir * 0.15, 1.36, 0]} geometry={G.sideRail} material={M.wallRail} />
        </group>
      ))}
      {PILLAR_POSITIONS.map(([px, pz]) => (
        <group key={`${px}|${pz}`} position={[px, 0, pz]}>
          <mesh position={[0, WALL_HEIGHT / 2, 0]} geometry={G.pillar} material={M.pillar} />
          <mesh position={[0, 0.07, 0]} geometry={G.pillarBase} material={M.pillarTrim} />
          <mesh position={[0, 2.6, 0]} geometry={G.pillarBand} material={M.pillarTrim} />
        </group>
      ))}
      <PendantLights />

      {/* --- Back wall: giant panoramic SCBD window + Balkon Rehat + feature wall --- */}
      <PanoramicBackWall />
      <ScbdBalcony />
      <FeatureWall commissionerMat={commissionerMat} />

      {/* --- Glass partition behind Bu HRD with 2 open walkways into the hall --- */}
      <GlassPartition />

      {/* --- Front: glass entrance portal + lobby waiting area --- */}
      <EntrancePortal />
      <LobbyWaitingArea />

      {/* --- Hall props --- */}
      {ARCHIVE_RACK_POSITIONS.map((pos) => (
        <ArchiveRack key={`${pos[0]}|${pos[2]}`} position={pos} rotationY={Math.PI / 2} />
      ))}
      <Copier position={COPIER_POS} />
      <Pantry position={PANTRY_POS} />
      <WaterDispenser position={WATER_DISPENSER_POS} />
      {PLANT_POSITIONS.map(({ pos, scale }) => (
        <OrnamentalPlant key={`${pos[0]}|${pos[2]}`} position={pos} scale={scale} />
      ))}

      {/* --- Open-plan cubicle grid: full 12/12 active cubicle slots (3 rows x 4 cols) --- */}
      {CUBICLE_SLOTS.map((pos, idx) => {
        const emp = cubicleEmployees[idx] ?? null;
        return (
          <CubicleUnit
            key={`slot-${idx}`}
            index={idx}
            position={pos}
            employee={emp}
            isWalkingIn={Boolean(emp && walkingActorIds.includes(emp.id))}
            isRoaming={Boolean(emp && roamingActorIds.includes(emp.id))}
            fxType={fxType}
            fxId={fxId}
          />
        );
      })}

      {/* --- Pojok Magang Unpaid (back-right corner) --- */}
      <group position={INTERN_CORNER_POS}>
        <mesh position={[0, 0.015, 0]} geometry={G.internMat} material={M.internFloor} />
        <mesh position={[0, 0.032, 0.6]} rotation={[-Math.PI / 2, 0, 0]} geometry={G.hazardEdge} material={TEX.hazardEdge} />
        <mesh position={[-0.6, 0.8, -0.62]} geometry={G.internSignPost} material={M.signPost} />
        <mesh position={[0.6, 0.8, -0.62]} geometry={G.internSignPost} material={M.signPost} />
        <mesh position={[0, 1.42, -0.58]} geometry={G.internSign} material={TEX.internSign} />
        <mesh position={[1.2, 0.225, 0.45]} geometry={G.trashBin} material={M.trashBin} />
        <mesh position={[1.2, 0.46, 0.45]} geometry={G.trashRim} material={M.trashRim} />
      </group>

      {INTERN_SLOTS.map((pos, idx) => {
        const intern = internEmployees[idx];
        if (!intern || walkingActorIds.includes(intern.id)) return null;
        return (
          <CrowdJumpCharacter
            key={intern.id}
            position={[pos[0], pos[1] + 0.03, pos[2]]}
            rotation={[0, -0.45, 0]}
            employee={intern}
            scale={0.84}
            faceMood="intern"
            animation="sweeping"
            hasBroom
            fxType={fxType}
            fxId={fxId}
            cubiclePos={pos}
          />
        );
      })}
    </group>
  );
}
