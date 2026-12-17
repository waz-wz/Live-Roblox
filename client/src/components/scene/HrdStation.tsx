import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { BlockyCharacter, type CharacterAnimation } from '../BlockyCharacter';
import { ENABLE_CIGARETTE_PROP } from '../../config/hrdBreakConfig';
import { boxGeo, cylGeo, planeGeo, stdMat } from '../../lib/sharedResources';
import { createSignTexture, type FaceMood } from '../../lib/textures';
import { useGameStore } from '../../store/gameStore';
import { useActiveSpeaker } from './CameraRig';
import type { StageFxType } from '../../types/game';
import {
  BOUQUET_DESK_CORNER_POS,
  HRD_BACK_TO_DESK_PATH,
  HRD_BALCONY_CHILL_YAW,
  HRD_BALCONY_STAND_POS,
  HRD_BUTTON_POS,
  HRD_CHAR_POS,
  HRD_DESK_POS,
  HRD_PANTRY_STOP_POS,
  HRD_PANTRY_TO_BALCONY_PATH,
  HRD_TO_PANTRY_PATH,
  hrdWorldPos,
  type Vec3,
} from '../../scene/layoutConstants';

const HRD_GESTURE_DURATION = 0.6;

interface HrdStationProps {
  hrdPatience: number;
  ordalActive: boolean;
  hrdRageActive: boolean;
  buttonPressTick: number;
  fxType: StageFxType | null;
  fxId: string | null;
}

const M = {
  deskBody: stdMat('#1e293b', { roughness: 0.58 }),
  deskSlat: stdMat('#78350f', { roughness: 0.52 }),
  deskTop: stdMat('#451a03', { roughness: 0.42 }),
  deskGoldTrim: stdMat('#eab308', { metalness: 0.55, roughness: 0.28 }),

  // Open Laptop
  laptopMetal: stdMat('#64748b', { metalness: 0.45, roughness: 0.35 }),
  laptopDark: stdMat('#0f172a', { roughness: 0.5 }),
  laptopScreen: stdMat('#38bdf8', { roughness: 0.2, emissive: '#0284c7', emissiveIntensity: 0.85 }),
  laptopLogo: stdMat('#fef08a', { emissive: '#facc15', emissiveIntensity: 0.9 }),

  // Coffee Mug + Coaster
  coaster: stdMat('#b45309', { roughness: 0.7 }),
  mug: stdMat('#f8fafc', { roughness: 0.32 }),
  coffee: stdMat('#3b1704', { roughness: 0.25 }),

  // Stacked CV Folders (Map CV)
  folderRed: stdMat('#dc2626', { roughness: 0.6 }),
  folderAmber: stdMat('#f59e0b', { roughness: 0.6 }),
  folderBlue: stdMat('#2563eb', { roughness: 0.6 }),
  cvPaper: stdMat('#fefce8', { roughness: 0.75 }),
  cvHeaderLine: stdMat('#334155', { roughness: 0.6 }),

  // Glowing Red Decision Button
  buttonHousing: stdMat('#18181b', { roughness: 0.45 }),
  buttonHazardBase: stdMat('#facc15', { roughness: 0.38 }),
  buttonCollar: stdMat('#94a3b8', { metalness: 0.55, roughness: 0.3 }),
  buttonCap: stdMat('#ef4444', {
    roughness: 0.22,
    emissive: '#dc2626',
    emissiveIntensity: 0.85,
  }),

  // Executive HRD Chair
  chairSeat: stdMat('#0f172a', { roughness: 0.5 }),
  chairBack: stdMat('#111827', { roughness: 0.48 }),
  chairTrim: stdMat('#eab308', { metalness: 0.5, roughness: 0.3 }),
};

const G = {
  aura: boxGeo(2.98, 0.02, 1.56),
  deskBody: boxGeo(2.5, 0.84, 0.96),
  deskTop: boxGeo(2.68, 0.07, 1.08),
  deskGoldBar: boxGeo(2.54, 0.04, 0.99),
  deskSlat: boxGeo(0.06, 0.74, 0.03),
  plaqueBack: boxGeo(1.94, 0.54, 0.04),
  plaque: planeGeo(1.86, 0.48),

  // Laptop
  laptopBase: boxGeo(0.52, 0.028, 0.36),
  laptopKeyboard: boxGeo(0.44, 0.01, 0.22),
  laptopLid: boxGeo(0.52, 0.34, 0.024),
  laptopScreen: planeGeo(0.46, 0.28),
  laptopLogo: boxGeo(0.06, 0.06, 0.01),

  // Coffee Mug
  coaster: cylGeo(0.095, 0.095, 0.016, 12),
  mugBody: cylGeo(0.072, 0.066, 0.15, 12),
  mugCoffee: cylGeo(0.064, 0.064, 0.01, 12),
  mugHandle: boxGeo(0.045, 0.085, 0.024),

  // CV Map Stack
  folder: boxGeo(0.36, 0.03, 0.46),
  folderTab: boxGeo(0.12, 0.028, 0.05),
  paper: boxGeo(0.31, 0.02, 0.41),
  paperLine: boxGeo(0.2, 0.008, 0.03),

  // Glowing Red Button
  buttonHousing: boxGeo(0.38, 0.05, 0.38),
  buttonBase: boxGeo(0.33, 0.065, 0.33),
  buttonCollar: cylGeo(0.15, 0.16, 0.04, 16),
  buttonCap: cylGeo(0.125, 0.14, 0.1, 16),

  // Chair
  chairSeat: boxGeo(0.68, 0.1, 0.62),
  chairBack: boxGeo(0.66, 1.08, 0.12),
  chairHeadrest: boxGeo(0.46, 0.22, 0.14),
  chairArm: boxGeo(0.09, 0.22, 0.42),
  chairGoldBar: boxGeo(0.68, 0.04, 0.13),

  // 4 Reusable Balcony Smoke Cubes (permanently mounted, zero allocations in useFrame)
  smokeCube: boxGeo(0.09, 0.09, 0.09),
};

const SMOKE_INDICES = [0, 1, 2, 3];
const SMOKE_MAT = new THREE.MeshBasicMaterial({
  color: '#f8fafc',
  transparent: true,
  opacity: 0.58,
  depthWrite: false,
});

const KISS_HEART_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const HEART_GEO = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, -0.075);
  s.bezierCurveTo(-0.01, -0.075, -0.105, 0.0, -0.105, 0.062);
  s.bezierCurveTo(-0.105, 0.11, -0.056, 0.134, -0.022, 0.108);
  s.bezierCurveTo(-0.007, 0.096, 0, 0.08, 0, 0.07);
  s.bezierCurveTo(0, 0.08, 0.007, 0.096, 0.022, 0.108);
  s.bezierCurveTo(0.056, 0.134, 0.105, 0.11, 0.105, 0.062);
  s.bezierCurveTo(0.105, 0.0, 0.01, -0.075, 0, -0.075);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.032,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.01,
    bevelThickness: 0.01,
  });
  geo.center();
  return geo;
})();
const HEART_MAT = new THREE.MeshStandardMaterial({
  color: '#ff4d94',
  emissive: '#ff2e82',
  emissiveIntensity: 0.72,
  roughness: 0.28,
});
const BOUQUET_WRAP_GEO = new THREE.ConeGeometry(0.16, 0.28, 12);
const BOUQUET_PETAL_GEO = new THREE.SphereGeometry(0.07, 8, 6);
const BOUQUET_BUD_GEO = new THREE.SphereGeometry(0.09, 10, 8);
const BOUQUET_RIBBON_MAIN_GEO = new THREE.TorusGeometry(0.05, 0.02, 8, 16);
const BOUQUET_RIBBON_LOOP_GEO = new THREE.TorusGeometry(0.045, 0.018, 8, 16);
const BOUQUET_WRAP_MAT = new THREE.MeshStandardMaterial({ color: '#3b82f6', roughness: 0.6, flatShading: true });
const BOUQUET_PETAL_MAT = new THREE.MeshStandardMaterial({ color: '#ec4899', roughness: 0.55, flatShading: true });
const BOUQUET_BUD_MAT = new THREE.MeshStandardMaterial({ color: '#f472b6', roughness: 0.5, flatShading: true });
const BOUQUET_RIBBON_MAT = stdMat('#f9a8d4', { roughness: 0.5 });

interface PrecomputedPolyline {
  points: Vec3[];
  cum: number[];
  total: number;
}

function buildPolyline(points: Vec3[]): PrecomputedPolyline {
  const cum = [0];
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][2] - points[i - 1][2];
    cum.push(cum[i - 1] + Math.hypot(dx, dz));
  }
  return { points, cum, total: cum[cum.length - 1] ?? 0 };
}

const POLY_TO_PANTRY = buildPolyline(HRD_TO_PANTRY_PATH);
const POLY_TO_BALCONY = buildPolyline(HRD_PANTRY_TO_BALCONY_PATH);
const POLY_TO_DESK = buildPolyline(HRD_BACK_TO_DESK_PATH);

function samplePolyline(
  poly: PrecomputedPolyline,
  u: number
): { x: number; y: number; z: number; yaw: number } {
  const clampedU = Math.max(0, Math.min(1, u));
  const s = clampedU * poly.total;
  let seg = 0;
  while (seg < poly.points.length - 2 && poly.cum[seg + 1] < s) {
    seg += 1;
  }
  const a = poly.points[seg];
  const b = poly.points[Math.min(seg + 1, poly.points.length - 1)];
  const segLen = (poly.cum[seg + 1] ?? 0) - poly.cum[seg] || 1;
  const k = Math.max(0, Math.min(1, (s - poly.cum[seg]) / segLen));
  return {
    x: a[0] + (b[0] - a[0]) * k,
    y: a[1] + (b[1] - a[1]) * k,
    z: a[2] + (b[2] - a[2]) * k,
    yaw: Math.atan2(b[0] - a[0], b[2] - a[2]),
  };
}

function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Multi-bounce desk-slam trajectory (0..1.35s after impact):
 * 3 crisp decaying parabolic hops on the desk surface with zero allocations.
 */
function sampleDeskPropBounce(elapsedAfterImpactSec: number): {
  hop: number;
  tilt: number;
} {
  if (elapsedAfterImpactSec <= 0 || elapsedAfterImpactSec >= 1.25) {
    return { hop: 0, tilt: 0 };
  }
  if (elapsedAfterImpactSec < 0.52) {
    const u = elapsedAfterImpactSec / 0.52;
    return {
      hop: Math.sin(u * Math.PI),
      tilt: Math.sin(u * Math.PI * 2) * (1 - u * 0.3),
    };
  }
  if (elapsedAfterImpactSec < 0.92) {
    const u = (elapsedAfterImpactSec - 0.52) / 0.4;
    return {
      hop: Math.sin(u * Math.PI) * 0.46,
      tilt: -Math.sin(u * Math.PI) * 0.45,
    };
  }
  const u = (elapsedAfterImpactSec - 0.92) / 0.33;
  return {
    hop: Math.sin(u * Math.PI) * 0.18,
    tilt: Math.sin(u * Math.PI) * 0.18,
  };
}

const DESK_SLAT_X = [-1.1, -0.96, -0.82, 0.82, 0.96, 1.1];

export function HrdStation({
  hrdPatience,
  ordalActive,
  hrdRageActive,
  buttonPressTick,
  fxType,
  fxId,
}: HrdStationProps) {
  const buttonCapRef = useRef<THREE.Mesh>(null);
  const hrdMoverRef = useRef<THREE.Group>(null);
  const laptopPropRef = useRef<THREE.Group>(null);
  const mugPropRef = useRef<THREE.Group>(null);
  const cvStackPropRef = useRef<THREE.Group>(null);
  const smokeGroupRef = useRef<THREE.Group>(null);
  const smokeCubeRefs = useRef<(THREE.Mesh | null)[]>([]);
  const hrdYawRef = useRef(0);
  const buttonBounceRef = useRef(0);
  const lastFxIdRef = useRef<string | null>(null);
  const gestureStartRef = useRef(0);
  const kissHeartsGroupRef = useRef<THREE.Group>(null);
  const kissHeartMeshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const speaker = useActiveSpeaker();
  const hrdBreakVisual = useGameStore((s) => s.hrdBreakVisual);
  const activeChaosType = useGameStore(
    (s) => s.chaosVisual?.type ?? s.activeChaos?.type ?? null
  );
  const activeChaosId = useGameStore(
    (s) => s.chaosVisual?.chaosId ?? s.activeChaos?.chaosId ?? null
  );
  const hrdSpeaking = speaker === 'HRD';

  useEffect(() => {
    if (buttonPressTick > 0) {
      buttonBounceRef.current = 1;
    }
  }, [buttonPressTick]);

  useEffect(() => {
    if (!fxId || fxId === lastFxIdRef.current) return;
    lastFxIdRef.current = fxId;
    const isReject =
      fxType === 'rejected_trapdoor' ||
      fxType === 'rejected_eject' ||
      fxType === 'rejected_giant_fist' ||
      fxType === 'rejected_cv_crush' ||
      fxType === 'rejected_crane_hook' ||
      fxType === 'rejected_tornado_spin' ||
      fxType === 'rejected_ufo_abduct' ||
      fxType === 'rejected_bowling_strike';
    const isCelebrate = fxType === 'hired' || fxType === 'ordal';
    if (isReject || isCelebrate) gestureStartRef.current = performance.now();
  }, [fxType, fxId]);

  const deskSignTex = useMemo(
    () =>
      createSignTexture({
        title: 'HRD GALAK',
        subtitle: 'PT. MAJU MUNDUR SCBD',
        bg: '#991b1b',
        fg: '#ffffff',
        border: '#facc15',
        width: 512,
        height: 144,
      }),
    []
  );

  const plaqueMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: deskSignTex }),
    [deskSignTex]
  );

  // Aura material is unique: its color follows patience and its
  // emissiveIntensity is mutated every frame.
  const auraMat = useMemo(
    () => new THREE.MeshStandardMaterial({ emissiveIntensity: 0.45 }),
    []
  );

  useEffect(() => {
    return () => {
      plaqueMat.dispose();
      deskSignTex.dispose();
      auraMat.dispose();
    };
  }, [plaqueMat, deskSignTex, auraMat]);

  const auraColor = useMemo(() => {
    if (ordalActive) return '#facc15';
    if (hrdRageActive || hrdPatience <= 0) return '#ef4444';
    if (hrdPatience <= 30) return '#ef4444';
    if (hrdPatience <= 60) return '#f59e0b';
    return '#38bdf8';
  }, [hrdPatience, ordalActive, hrdRageActive]);

  useEffect(() => {
    auraMat.color.set(auraColor);
    auraMat.emissive.set(auraColor);
  }, [auraMat, auraColor]);

  const bouquetVisual = useGameStore((s) => s.bouquetVisual);
  const breakPhase = hrdBreakVisual?.phase ?? null;

  const hrdAnimation: CharacterAnimation = useMemo(() => {
    // Sequence Buket Baru: Bu HRD tetap di kursi meja kerja (tanpa lari/salto)
    if (bouquetVisual && bouquetVisual.phase !== 'idle') {
      if (bouquetVisual.phase === 'shock') return 'hrd_bouquet_shock';
      if (bouquetVisual.phase === 'thanks') return 'hrd_bouquet_thanks';
      if (bouquetVisual.phase === 'kiss') return 'hrd_bouquet_kiss';
    }
    if (!breakPhase && activeChaosType === 'BLACKOUT_SLAM') {
      return 'hrd_double_slam';
    }
    switch (breakPhase) {
      case 'ANNOUNCE_BREAK':
        return 'hrd_sigh';
      case 'WALK_TO_PANTRY':
      case 'WALK_TO_BALCONY':
      case 'WALK_BACK_TO_DESK':
        return 'walk'; // BlockyCharacter handles leg/arm swing internally
      case 'TAKE_DRINK':
        return 'hrd_grab_drink';
      case 'CHILL_AT_BALCONY':
        return 'hrd_chill';
      case 'RETURN_ANNOUNCE':
      default:
        return 'hrd_idle';
    }
  }, [bouquetVisual, breakPhase, activeChaosType]);

  const showCoffeeCup =
    breakPhase === 'TAKE_DRINK' ||
    breakPhase === 'WALK_TO_BALCONY' ||
    breakPhase === 'CHILL_AT_BALCONY';
  const showCigarette = ENABLE_CIGARETTE_PROP && breakPhase === 'CHILL_AT_BALCONY';
  const isBouquetSalting = Boolean(bouquetVisual && bouquetVisual.phase !== 'idle');

  const hrdFaceMood: FaceMood = useMemo(() => {
    if (isBouquetSalting) {
      return 'hrd_ordal';
    }
    if (activeChaosType === 'DISCO_PULANG') {
      return 'hrd_ordal';
    }
    if (activeChaosType === 'BLACKOUT_SLAM') {
      return 'hrd_angry';
    }
    if (breakPhase === 'CHILL_AT_BALCONY' || breakPhase === 'RETURN_ANNOUNCE') {
      return 'hrd_calm';
    }
    if (breakPhase === 'ANNOUNCE_BREAK') {
      return 'hrd_annoyed';
    }
    if (ordalActive) return 'hrd_ordal';
    if (hrdRageActive || hrdPatience <= 30) return 'hrd_angry';
    if (hrdPatience <= 60) return 'hrd_annoyed';
    return 'hrd_calm';
  }, [isBouquetSalting, activeChaosType, breakPhase, hrdPatience, ordalActive, hrdRageActive]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.08);
    if (buttonCapRef.current) {
      if (buttonBounceRef.current > 0) {
        buttonBounceRef.current = Math.max(0, buttonBounceRef.current - dt * 3.4);
      }
      const pressDepth = Math.sin(buttonBounceRef.current * Math.PI) * 0.075;
      buttonCapRef.current.position.y = 0.115 - pressDepth;
    }

    // BLACKOUT_SLAM: Laptop, Coffee Mug & Map CV bounce into the air on Bu HRD's desk slam (+0.17s)
    const cv = useGameStore.getState().chaosVisual;
    const ac = useGameStore.getState().activeChaos;
    const isBlackoutSlam =
      (cv?.type ?? ac?.type) === 'BLACKOUT_SLAM';
    const slamStartMs = cv?.startedAtMs ?? ac?.startedAt ?? 0;
    const impactElapsedSec = isBlackoutSlam
      ? (Date.now() - slamStartMs) / 1000 - 0.17
      : -1;
    const { hop, tilt } = sampleDeskPropBounce(impactElapsedSec);

    if (laptopPropRef.current) {
      laptopPropRef.current.position.set(-0.68, 0.915 + hop * 0.36, 0.08);
      laptopPropRef.current.rotation.set(
        -hop * 0.24,
        0.24 + tilt * 0.12,
        tilt * 0.22
      );
    }
    if (mugPropRef.current) {
      mugPropRef.current.position.set(-0.18, 0.905 + hop * 0.52, 0.22);
      mugPropRef.current.rotation.set(hop * 0.34, tilt * 0.25, -tilt * 0.38);
    }
    if (cvStackPropRef.current) {
      cvStackPropRef.current.position.set(0.22, 0.915 + hop * 0.2, 0.14);
      cvStackPropRef.current.rotation.set(0, tilt * 0.14, hop * 0.12);
    }

    const pulse =
      hrdPatience <= 30 || hrdRageActive
        ? 0.55 + Math.sin(state.clock.elapsedTime * 12) * 0.35
        : 0.45;
    auraMat.emissiveIntensity = pulse;

    // ---- BOUQUET SALTING AT DESK (zero running/salto, stays seated at HRD_CHAR_POS) ----
    const liveBouquet = useGameStore.getState().bouquetVisual;
    const isBouquetActive = Boolean(liveBouquet && liveBouquet.phase !== 'idle');
    const mover = hrdMoverRef.current;

    let tx = HRD_CHAR_POS[0];
    let ty = HRD_CHAR_POS[1];
    let tz = HRD_CHAR_POS[2];
    let targetYaw = 0;

    if (mover) {
      if (isBouquetActive && liveBouquet) {
        if (liveBouquet.phase === 'shock') {
          const shockElapsed = Math.max(0, (Date.now() - liveBouquet.phaseStartedAtMs) / 1000);
          const recoil = shockElapsed < 0.45 ? Math.sin((shockElapsed / 0.45) * Math.PI) : 0;
          tz = HRD_CHAR_POS[2] - 0.08 * recoil;
        }
        mover.position.set(tx, ty, tz);
        hrdWorldPos.set(tx, ty, tz);
        hrdYawRef.current +=
          shortestAngleDelta(hrdYawRef.current, targetYaw) * Math.min(1, dt * 11);
        mover.rotation.set(0, hrdYawRef.current, 0);
      } else {
        // HRD Break movement (only if not bouquet)
        const bv = useGameStore.getState().hrdBreakVisual;

        if (bv) {
          const u =
            bv.phaseDurationMs > 0
              ? Math.max(0, Math.min(1, (Date.now() - bv.phaseStartedAtMs) / bv.phaseDurationMs))
              : 1;

          if (bv.phase === 'WALK_TO_PANTRY') {
            const s = samplePolyline(POLY_TO_PANTRY, u);
            tx = s.x;
            ty = s.y;
            tz = s.z;
            targetYaw = u >= 0.99 ? Math.PI : s.yaw;
          } else if (bv.phase === 'TAKE_DRINK') {
            tx = HRD_PANTRY_STOP_POS[0];
            ty = HRD_PANTRY_STOP_POS[1];
            tz = HRD_PANTRY_STOP_POS[2];
            targetYaw = Math.PI;
          } else if (bv.phase === 'WALK_TO_BALCONY') {
            const s = samplePolyline(POLY_TO_BALCONY, u);
            tx = s.x;
            ty = s.y;
            tz = s.z;
            targetYaw = u >= 0.98 ? HRD_BALCONY_CHILL_YAW : s.yaw;
          } else if (bv.phase === 'CHILL_AT_BALCONY') {
            tx = HRD_BALCONY_STAND_POS[0];
            ty = HRD_BALCONY_STAND_POS[1];
            tz = HRD_BALCONY_STAND_POS[2];
            targetYaw = HRD_BALCONY_CHILL_YAW;
          } else if (bv.phase === 'WALK_BACK_TO_DESK') {
            const s = samplePolyline(POLY_TO_DESK, u);
            tx = s.x;
            ty = s.y;
            tz = s.z;
            targetYaw = u >= 0.98 ? 0 : s.yaw;
          }
        }

        mover.position.set(tx, ty, tz);
        hrdWorldPos.set(tx, ty, tz);
        hrdYawRef.current +=
          shortestAngleDelta(hrdYawRef.current, targetYaw) * Math.min(1, dt * 11);
        mover.rotation.y = hrdYawRef.current;

        const elapsedMs = performance.now() - gestureStartRef.current;
        const gp = Math.min(elapsedMs / (HRD_GESTURE_DURATION * 1000), 1);
        if (gp > 0 && gp < 1) {
          mover.rotation.z = 0;
          mover.rotation.x = 0;
        } else if (gp >= 1) {
          mover.rotation.z = THREE.MathUtils.lerp(mover.rotation.z ?? 0, 0, dt * 10);
          mover.rotation.x = THREE.MathUtils.lerp(mover.rotation.x ?? 0, 0, dt * 10);
        }
      }
    }

    // 3D Pink Flying Kiss Hearts floating from Bu HRD toward camera/screen
    if (kissHeartsGroupRef.current) {
      const isKiss = liveBouquet?.phase === 'kiss';
      kissHeartsGroupRef.current.visible = isKiss;
      if (isKiss && liveBouquet) {
        const kissElapsed = Math.max(0, (Date.now() - liveBouquet.phaseStartedAtMs) / 1000);
        for (let i = 0; i < KISS_HEART_INDICES.length; i += 1) {
          const heart = kissHeartMeshRefs.current[i];
          if (!heart) continue;
          const delay = 0.34 + i * 0.085;
          const life = (kissElapsed - delay) / 1.05;
          if (life <= 0 || life >= 1) {
            heart.scale.setScalar(0.0001);
            continue;
          }
          // Travel from Bu HRD's lips/hand [0.06, 1.48, -1.12] toward CLOSEUP_HRD camera [-0.82, 1.96, 1.56]
          const spreadX = ((i % 3) - 1) * 0.16 + Math.sin(life * Math.PI * 2.2 + i) * 0.09;
          const spreadY = (i % 2 === 0 ? 0.08 : -0.04) + life * 0.42;
          const hx = 0.06 + (-0.52 - 0.06) * life + spreadX * life;
          const hy = 1.48 + spreadY;
          const hz = -1.12 + 2.05 * life;
          const popScale =
            life < 0.22
              ? (life / 0.22) * 0.92
              : life > 0.78
                ? Math.max(0.001, ((1 - life) / 0.22) * 0.92)
                : 0.92;
          heart.position.set(hx, hy, hz);
          heart.rotation.set(
            Math.sin(life * 4 + i) * 0.18,
            -0.38 + Math.sin(life * 3 + i) * 0.25,
            Math.cos(life * 5 + i) * 0.22
          );
          heart.scale.setScalar(popScale);
        }
      }
    }

    // 4 Reusable Balcony White Smoke Cubes
    if (smokeGroupRef.current) {
      const bv = useGameStore.getState().hrdBreakVisual;
      const smokeActive =
        ENABLE_CIGARETTE_PROP && bv?.phase === 'CHILL_AT_BALCONY';
      smokeGroupRef.current.visible = smokeActive;
      if (smokeActive) {
        const t = state.clock.elapsedTime;
        const baseX = HRD_BALCONY_STAND_POS[0] - 0.24;
        const baseY = 1.48;
        const baseZ = HRD_BALCONY_STAND_POS[2] - 0.22;
        for (let i = 0; i < SMOKE_INDICES.length; i += 1) {
          const cube = smokeCubeRefs.current[i];
          if (cube) {
            const p = ((t * 0.48 + i * 0.25) % 1 + 1) % 1;
            const rise = p * 1.15;
            const swayX = Math.sin(t * 2.4 + i * 1.7) * (0.04 + p * 0.14);
            const swayZ = Math.cos(t * 2.0 + i * 1.3) * (0.04 + p * 0.12);
            const scale =
              p < 0.25
                ? (p / 0.25) * 1.05
                : Math.max(0.01, (1 - (p - 0.25) / 0.75) * 1.05);
            cube.position.set(baseX + swayX, baseY + rise, baseZ + swayZ);
            cube.rotation.set(p * 2.1 + i, p * 2.6, i * 0.8);
            cube.scale.setScalar(scale);
          }
        }
      }
    }
  });

  return (
    <group>
      {/* Dynamic Patience Aura Strip on Floor around HRD Desk */}
      <mesh
        position={[HRD_DESK_POS[0], 0.012, HRD_DESK_POS[2] - 0.15]}
        geometry={G.aura}
        material={auraMat}
      />
      {/* Permanent desk accent light (color/intensity reactive, never unmounted) */}
      <pointLight
        position={[0, 1.95, -0.8]}
        color={auraColor}
        intensity={ordalActive ? 4.5 : 2.1}
        distance={7.5}
      />

      {/* HRD Executive Desk (Fixed Physics): only the two solid blocks get colliders */}
      <RigidBody type="fixed" colliders="cuboid">
        <group position={HRD_DESK_POS}>
          <mesh castShadow receiveShadow position={[0, 0.42, 0]} geometry={G.deskBody} material={M.deskBody} />
          <mesh castShadow receiveShadow position={[0, 0.865, 0]} geometry={G.deskTop} material={M.deskTop} />
        </group>
      </RigidBody>

      {/* Executive Desk Trim & Desktop Props (visual-only, zero collider overhead) */}
      <group position={HRD_DESK_POS}>
        {/* Brushed gold trim & walnut front vertical slats */}
        <mesh position={[0, 0.81, 0]} geometry={G.deskGoldBar} material={M.deskGoldTrim} />
        <mesh position={[0, 0.05, 0]} geometry={G.deskGoldBar} material={M.deskGoldTrim} />
        {DESK_SLAT_X.map((sx, idx) => (
          <mesh key={idx} position={[sx, 0.43, 0.485]} geometry={G.deskSlat} material={M.deskSlat} />
        ))}

        {/* Front Plaque "HRD GALAK" */}
        <mesh position={[0, 0.44, 0.482]} geometry={G.plaqueBack} material={M.deskGoldTrim} />
        <mesh position={[0, 0.44, 0.505]} geometry={G.plaque} material={plaqueMat} />

        {/* Sleek Open Laptop (angled toward Ibu HRD on her right, clear of face line-of-sight) */}
        <group ref={laptopPropRef} position={[-0.68, 0.915, 0.08]} rotation={[0, 0.24, 0]}>
          <mesh geometry={G.laptopBase} material={M.laptopMetal} />
          <mesh position={[0, 0.016, -0.02]} geometry={G.laptopKeyboard} material={M.laptopDark} />
          {/* Tilted Laptop Lid (screen faces -Z toward HRD, back emblem faces +Z toward camera) */}
          <group position={[0, 0.014, 0.16]} rotation={[-0.32, 0, 0]}>
            <mesh position={[0, 0.17, 0]} geometry={G.laptopLid} material={M.laptopMetal} />
            <mesh
              position={[0, 0.17, -0.014]}
              rotation={[0, Math.PI, 0]}
              geometry={G.laptopScreen}
              material={M.laptopScreen}
            />
            <mesh
              position={[0, 0.18, 0.014]}
              rotation={[0, 0, Math.PI / 4]}
              geometry={G.laptopLogo}
              material={M.laptopLogo}
            />
          </group>
        </group>

        {/* Coffee Mug with Handle, Coaster & Espresso */}
        <group ref={mugPropRef} position={[-0.18, 0.905, 0.22]}>
          <mesh geometry={G.coaster} material={M.coaster} />
          <mesh position={[0, 0.08, 0]} geometry={G.mugBody} material={M.mug} />
          <mesh position={[0, 0.152, 0]} geometry={G.mugCoffee} material={M.coffee} />
          <mesh position={[-0.082, 0.085, 0]} geometry={G.mugHandle} material={M.mug} />
        </group>

        {/* Tumpukan Map CV (Fanned Red/Amber/Blue Dossier Folders + Top CV Sheet) */}
        <group ref={cvStackPropRef} position={[0.22, 0.915, 0.14]}>
          <mesh position={[0, 0, 0]} rotation={[0, 0.08, 0]} geometry={G.folder} material={M.folderBlue} />
          <mesh position={[0.02, 0.032, -0.01]} rotation={[0, -0.1, 0]} geometry={G.folder} material={M.folderAmber} />
          <mesh position={[-0.01, 0.064, 0.01]} rotation={[0, 0.14, 0]} geometry={G.folder} material={M.folderRed} />
          <mesh position={[0.14, 0.064, 0.24]} rotation={[0, 0.14, 0]} geometry={G.folderTab} material={M.folderRed} />
          <mesh position={[0, 0.086, 0.01]} rotation={[0, 0.05, 0]} geometry={G.paper} material={M.cvPaper} />
          <mesh position={[0, 0.098, -0.11]} rotation={[0, 0.05, 0]} geometry={G.paperLine} material={M.cvHeaderLine} />
        </group>
      </group>

      {/* Big Glowing Red Decision Button */}
      <group position={HRD_BUTTON_POS}>
        <mesh position={[0, 0.02, 0]} geometry={G.buttonHousing} material={M.buttonHousing} />
        <mesh position={[0, 0.05, 0]} geometry={G.buttonBase} material={M.buttonHazardBase} />
        <mesh position={[0, 0.085, 0]} geometry={G.buttonCollar} material={M.buttonCollar} />
        <mesh ref={buttonCapRef} position={[0, 0.115, 0]} geometry={G.buttonCap} material={M.buttonCap} />
      </group>

      {/* HRD High-Back Executive Leather Chair */}
      <group position={[HRD_CHAR_POS[0], 0, HRD_CHAR_POS[2] - 0.16]}>
        <mesh castShadow receiveShadow position={[0, 0.46, 0]} geometry={G.chairSeat} material={M.chairSeat} />
        <mesh castShadow position={[-0.34, 0.6, 0.02]} geometry={G.chairArm} material={M.chairBack} />
        <mesh castShadow position={[0.34, 0.6, 0.02]} geometry={G.chairArm} material={M.chairBack} />
        <mesh castShadow receiveShadow position={[0, 1.02, -0.25]} geometry={G.chairBack} material={M.chairBack} />
        <mesh position={[0, 1.56, -0.25]} geometry={G.chairGoldBar} material={M.chairTrim} />
        <mesh castShadow position={[0, 1.69, -0.23]} geometry={G.chairHeadrest} material={M.chairSeat} />
      </group>

      {/* HRD Character wrapped in smooth waypoint mover (never unmounted) */}
      <group ref={hrdMoverRef} position={HRD_CHAR_POS}>
        <BlockyCharacter
          position={[0, 0, 0]}
          rotation={[0, 0, 0]}
          scale={1.06}
          shirtColor="#1f2937"
          hairColor="#09090b"
          faceMood={hrdFaceMood}
          animation={hrdAnimation}
          actionTick={buttonPressTick + (activeChaosId && activeChaosType === 'BLACKOUT_SLAM' ? 1 : 0)}
          isSpeaking={hrdSpeaking}
          hasCoffeeCup={showCoffeeCup}
          hasCigarette={showCigarette}
          hasBlush={isBouquetSalting}
          isHrd
        />
      </group>

      {/* 10 Pooled 3D Pink Hearts for Flying Kiss (zero runtime allocations) */}
      <group ref={kissHeartsGroupRef} visible={false}>
        {KISS_HEART_INDICES.map((idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              kissHeartMeshRefs.current[idx] = el;
            }}
            geometry={HEART_GEO}
            material={HEART_MAT}
          />
        ))}
      </group>

      {/* 4 Permanently-mounted White Blocky Smoke Cubes at Balkon SCBD */}
      <group ref={smokeGroupRef} visible={false}>
        {SMOKE_INDICES.map((idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              smokeCubeRefs.current[idx] = el;
            }}
            geometry={G.smokeCube}
            material={SMOKE_MAT}
          />
        ))}
      </group>

      {/* Pink Rose Bouquet on HRD Desk Corner while bouquet sequence is active */}
      {isBouquetSalting && (
        <group position={BOUQUET_DESK_CORNER_POS}>
          <mesh position={[0, 0.02, 0]} rotation={[0, 0, Math.PI]} geometry={BOUQUET_WRAP_GEO} material={BOUQUET_WRAP_MAT} />
          {Array.from({ length: 6 }, (_, i) => {
            const angle = (i / 6) * Math.PI * 2;
            const r = 0.09;
            return (
              <mesh
                key={i}
                geometry={BOUQUET_PETAL_GEO}
                material={BOUQUET_PETAL_MAT}
                position={[Math.cos(angle) * r, 0.18 + (i % 2) * 0.04, Math.sin(angle) * r]}
                rotation={[0.3 * Math.sin(angle), angle, 0.3 * Math.cos(angle)]}
                scale={[1, 0.6, 1]}
              />
            );
          })}
          <mesh position={[0, 0.26, 0]} geometry={BOUQUET_BUD_GEO} material={BOUQUET_BUD_MAT} />
          <mesh position={[0, -0.08, 0.12]} rotation={[0.2, 0, 0.3]} geometry={BOUQUET_RIBBON_MAIN_GEO} material={BOUQUET_RIBBON_MAT} />
          <mesh position={[-0.06, -0.06, 0.13]} rotation={[0, 0, 0.6]} geometry={BOUQUET_RIBBON_LOOP_GEO} material={BOUQUET_RIBBON_MAT} />
          <mesh position={[0.06, -0.06, 0.13]} rotation={[0, 0, -0.6]} geometry={BOUQUET_RIBBON_LOOP_GEO} material={BOUQUET_RIBBON_MAT} />
        </group>
      )}
    </group>
  );
}
