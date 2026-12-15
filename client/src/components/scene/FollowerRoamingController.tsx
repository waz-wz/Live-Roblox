import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { planeGeo } from '../../lib/sharedResources';
import { createFollowerNameplateTexture } from '../../lib/textures';
import { BACK_HALL_AISLE_Z, HALL_CORRIDOR_X, type Vec3 } from '../../scene/layoutConstants';
import { useGameStore } from '../../store/gameStore';
import type { FollowerNpcSlot } from '../../types/game';
import { BlockyCharacter } from '../BlockyCharacter';

const MAX_FOLLOWER_SLOTS = 6;
const FOLLOWER_WALK_SPEED = 1.95;
const NAMEPLATE_GEO = planeGeo(1.06, 0.32);

interface FollowerHangoutSpot {
  pos: Vec3;
  lookYaw: number;
}

/**
 * Safe Pantry & Back-Cubicle Hangout Waypoints (all strictly z <= -5.2):
 * - Visible in the background of `INTERVIEW_STAGE` and `CLOSEUP_HRD`
 * - Never enters the front interview stage, never blocks Bu HRD's face or the applicant chair
 */
const BACK_FOLLOWER_SPOTS: FollowerHangoutSpot[] = [
  { pos: [-4.22, 0, -8.82], lookYaw: Math.PI }, // Pantry Mesin Kopi
  { pos: [-2.72, 0, -8.8], lookYaw: Math.PI * 0.85 }, // Dispenser Air Pantry
  { pos: [-3.48, 0, -8.52], lookYaw: 0.25 }, // Area Nongkrong Pantry
  { pos: [-1.15, 0, -8.78], lookYaw: 0 }, // Kiri Credenza Belakang
  { pos: [1.15, 0, -8.78], lookYaw: 0 }, // Kanan Credenza Belakang
  { pos: [2.58, 0, -8.78], lookYaw: -Math.PI * 0.25 }, // Belakang Kanan dekat Pojok Magang
  { pos: [-2.05, 0, -7.08], lookYaw: Math.PI * 0.45 }, // Lorong Kubikel Baris 3 Kiri
  { pos: [0.0, 0, -7.12], lookYaw: -Math.PI * 0.35 }, // Lorong Kubikel Baris 3 Tengah
  { pos: [2.05, 0, -7.08], lookYaw: -Math.PI * 0.45 }, // Lorong Kubikel Baris 3 Kanan
  { pos: [-2.075, 0, -5.55], lookYaw: Math.PI * 0.2 }, // Koridor Belakang Kiri
  { pos: [2.075, 0, -5.55], lookYaw: -Math.PI * 0.2 }, // Koridor Belakang Kanan
];

const BACK_SPAWN_DOORS: Vec3[] = [
  [-1.93, 0, -9.85], // Pintu kaca geser belakang dekat Pantry/Balkon
  [-4.75, 0, -8.85], // Pintu sudut Pantry kiri belakang
  [2.35, 0, -8.92], // Area belakang kanan koridor
];

function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Build an L-shaped collision-free path along the back aisle (`z = -8.8`) and safe
 * north-south hall corridors (`x = -2.075 | 0 | +2.075`) so followers never walk through desks.
 */
function buildSafeBackPath(from: Vec3, to: Vec3): Vec3[] {
  const pts: Vec3[] = [from];
  const sameZ = Math.abs(from[2] - to[2]) < 0.28;
  const sameX = Math.abs(from[0] - to[0]) < 0.28;

  if (!sameZ && !sameX) {
    // Route via BACK_HALL_AISLE_Z (-8.8) and nearest safe vertical corridor
    if (Math.abs(from[2] - BACK_HALL_AISLE_Z) > 0.25) {
      pts.push([from[0], 0, BACK_HALL_AISLE_Z]);
    }
    const targetCorrX =
      Math.abs(to[0]) < 0.6
        ? 0
        : to[0] < 0
          ? -HALL_CORRIDOR_X
          : HALL_CORRIDOR_X;
    const viaX = Math.abs(to[2] - BACK_HALL_AISLE_Z) < 0.35 ? to[0] : targetCorrX;
    pts.push([viaX, 0, BACK_HALL_AISLE_Z]);
    if (Math.abs(to[2] - BACK_HALL_AISLE_Z) >= 0.35) {
      pts.push([viaX, 0, to[2]]);
    }
  }
  pts.push(to);

  // Deduplicate close points
  const clean: Vec3[] = [];
  for (const p of pts) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[2] - prev[2]) > 0.05) {
      clean.push(p);
    }
  }
  return clean.length >= 2 ? clean : [from, to];
}

interface PolyMetrics {
  points: Vec3[];
  cum: number[];
  total: number;
}

function computePoly(points: Vec3[]): PolyMetrics {
  const cum = [0];
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][2] - points[i - 1][2];
    cum.push(cum[i - 1] + Math.hypot(dx, dz));
  }
  return { points, cum, total: Math.max(0.01, cum[cum.length - 1] ?? 0.01) };
}

function samplePoly(poly: PolyMetrics, u: number): { x: number; z: number; yaw: number } {
  const clamped = Math.max(0, Math.min(1, u));
  const dist = clamped * poly.total;
  let seg = 0;
  while (seg < poly.points.length - 2 && poly.cum[seg + 1] < dist) {
    seg += 1;
  }
  const a = poly.points[seg];
  const b = poly.points[Math.min(seg + 1, poly.points.length - 1)];
  const segLen = (poly.cum[seg + 1] ?? 0) - poly.cum[seg] || 1;
  const k = Math.max(0, Math.min(1, (dist - poly.cum[seg]) / segLen));
  return {
    x: a[0] + (b[0] - a[0]) * k,
    z: a[2] + (b[2] - a[2]) * k,
    yaw: Math.atan2(b[0] - a[0], b[2] - a[2]),
  };
}

function hashSlotSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function FollowerActorSlot({ npc }: { npc: FollowerNpcSlot }) {
  const moverRef = useRef<THREE.Group>(null);
  const billboardRef = useRef<THREE.Mesh>(null);
  const [isWalking, setIsWalking] = useState(true);
  const slotSeed = useMemo(() => hashSlotSeed(npc.id), [npc.id]);

  const navRef = useRef<{
    actorId: string;
    mode: 'walk' | 'dwell';
    poly: PolyMetrics;
    walkElapsed: number;
    walkDuration: number;
    dwellRemaining: number;
    currentSpotIdx: number;
    currentPos: Vec3;
    lookYaw: number;
    yaw: number;
  } | null>(null);

  // Create & cleanly dispose floating @username nameplate texture whenever slot occupant changes
  const nameplateTex = useMemo(
    () => createFollowerNameplateTexture(npc.username),
    [npc.username]
  );
  const nameplateMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: nameplateTex,
        side: THREE.DoubleSide,
      }),
    [nameplateTex]
  );

  useEffect(() => {
    return () => {
      nameplateMat.dispose();
      nameplateTex.dispose();
    };
  }, [nameplateMat, nameplateTex]);

  // Reset spawn at back entrance only when this follower actor mounts
  useEffect(() => {
    const spawnPos = BACK_SPAWN_DOORS[slotSeed % BACK_SPAWN_DOORS.length];
    const initialSpotIdx = (slotSeed >>> 3) % BACK_FOLLOWER_SPOTS.length;
    const targetSpot = BACK_FOLLOWER_SPOTS[initialSpotIdx];
    const path = buildSafeBackPath(spawnPos, targetSpot.pos);
    const poly = computePoly(path);

    navRef.current = {
      actorId: npc.id,
      mode: 'walk',
      poly,
      walkElapsed: 0,
      walkDuration: Math.max(1.1, poly.total / FOLLOWER_WALK_SPEED),
      dwellRemaining: 2.8 + (slotSeed % 3) * 0.9,
      currentSpotIdx: initialSpotIdx,
      currentPos: [...spawnPos],
      lookYaw: targetSpot.lookYaw,
      yaw: 0,
    };
    setIsWalking(true);

    if (moverRef.current) {
      moverRef.current.position.set(spawnPos[0], 0, spawnPos[2]);
    }
  }, [npc.id, slotSeed]);

  useFrame((state, delta) => {
    const mover = moverRef.current;
    const nav = navRef.current;
    if (!mover || !nav) return;

    const dt = Math.min(delta, 0.1);

    if (nav.mode === 'walk') {
      nav.walkElapsed += dt;
      const u = Math.min(1, nav.walkElapsed / nav.walkDuration);
      const sample = samplePoly(nav.poly, u);
      nav.currentPos = [sample.x, 0, sample.z];
      mover.position.set(sample.x, 0, sample.z);
      nav.yaw += shortestAngleDelta(nav.yaw, sample.yaw) * Math.min(1, dt * 10);
      mover.rotation.y = nav.yaw;

      if (u >= 1) {
        nav.mode = 'dwell';
        nav.dwellRemaining = 2.6 + Math.random() * 2.4;
        setIsWalking(false); // Triggered only once on waypoint arrival (~every 4s), never per-frame
      }
    } else {
      nav.dwellRemaining -= dt;
      const idleLook =
        nav.lookYaw + Math.sin(state.clock.elapsedTime * 1.8 + (slotSeed % 7)) * 0.32;
      nav.yaw += shortestAngleDelta(nav.yaw, idleLook) * Math.min(1, dt * 6);
      mover.rotation.y = nav.yaw;

      if (nav.dwellRemaining <= 0) {
        // Pick a new back-hall / Pantry hangout spot
        const step = 1 + Math.floor(Math.random() * (BACK_FOLLOWER_SPOTS.length - 1));
        const nextIdx = (nav.currentSpotIdx + step) % BACK_FOLLOWER_SPOTS.length;
        const nextSpot = BACK_FOLLOWER_SPOTS[nextIdx];
        const path = buildSafeBackPath(nav.currentPos, nextSpot.pos);
        const poly = computePoly(path);

        nav.currentSpotIdx = nextIdx;
        nav.lookYaw = nextSpot.lookYaw;
        nav.poly = poly;
        nav.walkElapsed = 0;
        nav.walkDuration = Math.max(1.1, poly.total / FOLLOWER_WALK_SPEED);
        nav.mode = 'walk';
        setIsWalking(true); // Triggered only once on departure
      }
    }

    // Keep floating @username nameplate billboarded horizontally toward the active camera
    if (billboardRef.current) {
      billboardRef.current.quaternion.copy(state.camera.quaternion);
    }
  });

  return (
    <group ref={moverRef} position={BACK_SPAWN_DOORS[slotSeed % BACK_SPAWN_DOORS.length]}>
      <BlockyCharacter
        scale={0.8}
        shirtColor={npc.shirtColor}
        username={npc.username}
        gender={npc.gender}
        appearanceSeed={npc.appearanceSeed}
        faceMood="happy"
        animation={isWalking ? 'walk' : 'idle'}
        hasLanyard
        lanyardTheme="blue_gold"
      />
      <mesh
        ref={billboardRef}
        position={[0, 1.56, 0]}
        geometry={NAMEPLATE_GEO}
        material={nameplateMat}
      />
    </group>
  );
}

/**
 * Bounded 6-slot FIFO 3D Follower NPC Manager ("Anak Baru SCBD"):
 * Never renders more than 6 characters simultaneously. When follower #7+ arrives,
 * the oldest slot is recycled cleanly without adding unbounded meshes to the scene.
 */
export function FollowerRoamingController() {
  const followerNpcs = useGameStore((s) => s.followerNpcs);
  const cappedFollowers = useMemo(
    () => followerNpcs.slice(-MAX_FOLLOWER_SLOTS),
    [followerNpcs]
  );

  return (
    <group>
      {cappedFollowers.map((npc) => (
        <FollowerActorSlot key={npc.id} npc={npc} />
      ))}
    </group>
  );
}
