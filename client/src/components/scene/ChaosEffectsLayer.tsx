import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { boxGeo } from '../../lib/sharedResources';
import { useGameStore } from '../../store/gameStore';

const CASH_COUNT = 20;
const PAYSLIP_COUNT = 15;
const TOTAL_PARTICLES = CASH_COUNT + PAYSLIP_COUNT; // 35 pooled instances max

interface BonusParticleSeed {
  x: number;
  z: number;
  speed: number;
  phase: number;
  swayAmpX: number;
  swayAmpZ: number;
  swayFreq: number;
  spinX: number;
  spinY: number;
  spinZ: number;
}

function createDeterministicSeeds(): BonusParticleSeed[] {
  let s = 20261212;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const list: BonusParticleSeed[] = [];
  for (let i = 0; i < TOTAL_PARTICLES; i += 1) {
    // Spread across front executive desk & open-plan cubicle hall
    const isFrontZone = i % 3 !== 0;
    const x = isFrontZone ? (rnd() - 0.5) * 6.4 : (rnd() - 0.5) * 7.8;
    const z = isFrontZone ? -2.2 + rnd() * 5.0 : -8.2 + rnd() * 5.6;
    list.push({
      x,
      z,
      speed: 1.55 + rnd() * 1.15,
      phase: rnd() * 5.4,
      swayAmpX: 0.16 + rnd() * 0.24,
      swayAmpZ: 0.1 + rnd() * 0.16,
      swayFreq: 2.1 + rnd() * 2.0,
      spinX: (rnd() - 0.5) * 5.2,
      spinY: (rnd() - 0.5) * 4.6,
      spinZ: (rnd() - 0.5) * 4.8,
    });
  }
  return list;
}

const PARTICLE_SEEDS = createDeterministicSeeds();
const BANKNOTE_GEO = boxGeo(0.32, 0.014, 0.16);
const PAYSLIP_GEO = boxGeo(0.28, 0.016, 0.2);

const BANKNOTE_MAT = new THREE.MeshStandardMaterial({
  color: '#22c55e',
  emissive: '#15803d',
  emissiveIntensity: 0.45,
  roughness: 0.4,
});

const PAYSLIP_MAT = new THREE.MeshStandardMaterial({
  color: '#facc15',
  emissive: '#ca8a04',
  emissiveIntensity: 0.55,
  metalness: 0.35,
  roughness: 0.28,
});

// Pre-allocated disco palette & working Color/Object3D instances (zero GC allocations in useFrame)
export const DISCO_PALETTE = [
  new THREE.Color('#ff2d95'), // Magenta
  new THREE.Color('#06b6d4'), // Cyan
  new THREE.Color('#facc15'), // Kuning
  new THREE.Color('#a855f7'), // Ungu
];

const tmpDiscoFront = new THREE.Color();
const tmpDiscoBack = new THREE.Color();
const dummyMatrixObj = new THREE.Object3D();

export function sampleDiscoColor(timeSec: number, offsetSteps = 0, out = tmpDiscoFront): THREE.Color {
  const cycle = (timeSec * 2.6 + offsetSteps) % DISCO_PALETTE.length;
  const idxA = Math.floor(cycle) % DISCO_PALETTE.length;
  const idxB = (idxA + 1) % DISCO_PALETTE.length;
  const alpha = cycle - Math.floor(cycle);
  const smooth = alpha * alpha * (3 - 2 * alpha);
  return out.lerpColors(DISCO_PALETTE[idxA], DISCO_PALETTE[idxB], smooth);
}

/**
 * Pooled 3D effects & permanently mounted dynamic point lights for Gacha Chaos 1000 Like:
 * 1. `DISCO_PULANG`: 2 permanent color-cycling disco point lights (front stage + back hall).
 * 2. `BONUS_RAIN`: 2 pooled InstancedMeshes (20 green banknotes + 15 gold payslips = 35 max) + golden light.
 * 3. `BLACKOUT_SLAM`: Pulsing red emergency beacon + cyan laptop screen glow during the 2.5s power outage.
 */
export function ChaosEffectsLayer() {
  const rainGroupRef = useRef<THREE.Group>(null);
  const cashMeshRef = useRef<THREE.InstancedMesh>(null);
  const payslipMeshRef = useRef<THREE.InstancedMesh>(null);

  const discoFrontLightRef = useRef<THREE.PointLight>(null);
  const discoBackLightRef = useRef<THREE.PointLight>(null);
  const bonusGoldLightRef = useRef<THREE.PointLight>(null);
  const emergencyRedLightRef = useRef<THREE.PointLight>(null);
  const laptopGlowLightRef = useRef<THREE.PointLight>(null);

  const cashSeeds = useMemo(() => PARTICLE_SEEDS.slice(0, CASH_COUNT), []);
  const payslipSeeds = useMemo(
    () => PARTICLE_SEEDS.slice(CASH_COUNT, TOTAL_PARTICLES),
    []
  );

  // Initialize parked instance matrices once so WebGL buffers are valid immediately
  useLayoutEffect(() => {
    dummyMatrixObj.position.set(0, -20, 0);
    dummyMatrixObj.scale.setScalar(0.001);
    dummyMatrixObj.updateMatrix();
    if (cashMeshRef.current) {
      for (let i = 0; i < CASH_COUNT; i += 1) {
        cashMeshRef.current.setMatrixAt(i, dummyMatrixObj.matrix);
      }
      cashMeshRef.current.instanceMatrix.needsUpdate = true;
    }
    if (payslipMeshRef.current) {
      for (let i = 0; i < PAYSLIP_COUNT; i += 1) {
        payslipMeshRef.current.setMatrixAt(i, dummyMatrixObj.matrix);
      }
      payslipMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const k = Math.min(1, dt * 12);
    const t = state.clock.elapsedTime;

    const store = useGameStore.getState();
    const cv = store.chaosVisual;
    const ac = store.activeChaos;
    const chaosType = cv?.type ?? ac?.type ?? null;
    const startedAtMs = cv?.startedAtMs ?? ac?.startedAt ?? 0;
    const durationMs = cv?.durationMs ?? ac?.durationMs ?? 4000;
    const elapsedMs = chaosType ? Math.max(0, Date.now() - startedAtMs) : 0;

    // 1. DISCO_PULANG lights (magenta / cyan / yellow / purple)
    const isDisco = chaosType === 'DISCO_PULANG';
    if (discoFrontLightRef.current) {
      if (isDisco) {
        sampleDiscoColor(t, 0, tmpDiscoFront);
        discoFrontLightRef.current.color.copy(tmpDiscoFront);
      }
      const target = isDisco ? 15 : 0;
      discoFrontLightRef.current.intensity +=
        (target - discoFrontLightRef.current.intensity) * k;
    }
    if (discoBackLightRef.current) {
      if (isDisco) {
        sampleDiscoColor(t, 1.5, tmpDiscoBack);
        discoBackLightRef.current.color.copy(tmpDiscoBack);
      }
      const target = isDisco ? 16 : 0;
      discoBackLightRef.current.intensity +=
        (target - discoBackLightRef.current.intensity) * k;
    }

    // 2. BONUS_RAIN instanced banknotes & golden payslips (35 total objects, 2 draw calls)
    const isBonusRain = chaosType === 'BONUS_RAIN';
    if (bonusGoldLightRef.current) {
      const target = isBonusRain ? 11 : 0;
      bonusGoldLightRef.current.intensity +=
        (target - bonusGoldLightRef.current.intensity) * k;
    }

    if (rainGroupRef.current) {
      rainGroupRef.current.visible = isBonusRain;
      if (isBonusRain) {
        const elapsedSec = elapsedMs / 1000;
        const remainSec = Math.max(0, (durationMs - elapsedMs) / 1000);
        const fadeScale =
          remainSec < 0.35
            ? Math.max(0.01, remainSec / 0.35)
            : elapsedSec < 0.2
              ? Math.min(1, 0.25 + (elapsedSec / 0.2) * 0.75)
              : 1;
        const spanY = 5.35;

        if (cashMeshRef.current) {
          for (let i = 0; i < cashSeeds.length; i += 1) {
            const seed = cashSeeds[i];
            const fallDist = (elapsedSec * seed.speed + seed.phase) % spanY;
            const y = 5.45 - fallDist;
            const flutterX =
              Math.sin(elapsedSec * seed.swayFreq + seed.phase) * seed.swayAmpX;
            const flutterZ =
              Math.cos(elapsedSec * seed.swayFreq * 0.85 + seed.phase) *
              seed.swayAmpZ;

            dummyMatrixObj.position.set(seed.x + flutterX, y, seed.z + flutterZ);
            dummyMatrixObj.rotation.set(
              elapsedSec * seed.spinX + seed.phase,
              elapsedSec * seed.spinY,
              elapsedSec * seed.spinZ + seed.phase * 0.5
            );
            dummyMatrixObj.scale.setScalar(fadeScale);
            dummyMatrixObj.updateMatrix();
            cashMeshRef.current.setMatrixAt(i, dummyMatrixObj.matrix);
          }
          cashMeshRef.current.instanceMatrix.needsUpdate = true;
        }

        if (payslipMeshRef.current) {
          for (let i = 0; i < payslipSeeds.length; i += 1) {
            const seed = payslipSeeds[i];
            const fallDist = (elapsedSec * seed.speed + seed.phase) % spanY;
            const y = 5.45 - fallDist;
            const flutterX =
              Math.sin(elapsedSec * seed.swayFreq + seed.phase) * seed.swayAmpX;
            const flutterZ =
              Math.cos(elapsedSec * seed.swayFreq * 0.8 + seed.phase) *
              seed.swayAmpZ;

            dummyMatrixObj.position.set(seed.x + flutterX, y, seed.z + flutterZ);
            dummyMatrixObj.rotation.set(
              elapsedSec * seed.spinX + seed.phase,
              elapsedSec * seed.spinY,
              elapsedSec * seed.spinZ
            );
            dummyMatrixObj.scale.setScalar(fadeScale);
            dummyMatrixObj.updateMatrix();
            payslipMeshRef.current.setMatrixAt(i, dummyMatrixObj.matrix);
          }
          payslipMeshRef.current.instanceMatrix.needsUpdate = true;
        }
      }
    }

    // 3. BLACKOUT_SLAM (~2.5s power outage -> emergency red light pulsing + laptop screen light)
    const isBlackoutDarkPhase =
      chaosType === 'BLACKOUT_SLAM' && elapsedMs < 2500;
    if (emergencyRedLightRef.current) {
      const pulse = 3.6 + Math.sin(t * 10.5) * 2.3;
      const target = isBlackoutDarkPhase ? pulse : 0;
      emergencyRedLightRef.current.intensity +=
        (target - emergencyRedLightRef.current.intensity) * Math.min(1, dt * 16);
    }
    if (laptopGlowLightRef.current) {
      const target = isBlackoutDarkPhase ? 3.4 : 0;
      laptopGlowLightRef.current.intensity +=
        (target - laptopGlowLightRef.current.intensity) * Math.min(1, dt * 18);
    }
  });

  return (
    <>
      {/* Permanent Chaos Point Lights (never unmounted -> zero shader recompilation hitches) */}
      <pointLight
        ref={discoFrontLightRef}
        position={[0, 4.2, 1.2]}
        color="#ff2d95"
        intensity={0}
        distance={16}
      />
      <pointLight
        ref={discoBackLightRef}
        position={[0, 4.6, -5.8]}
        color="#06b6d4"
        intensity={0}
        distance={18}
      />
      <pointLight
        ref={bonusGoldLightRef}
        position={[0, 4.8, -1.5]}
        color="#fde047"
        intensity={0}
        distance={17}
      />
      <pointLight
        ref={emergencyRedLightRef}
        position={[0, 3.8, -1.4]}
        color="#ef4444"
        intensity={0}
        distance={15}
      />
      <pointLight
        ref={laptopGlowLightRef}
        position={[-0.64, 1.22, -0.62]}
        color="#38bdf8"
        intensity={0}
        distance={3.6}
      />

      {/* Pooled Bonus Rain InstancedMeshes (20 green banknotes + 15 gold payslips = 35 max) */}
      <group ref={rainGroupRef} visible={false}>
        <instancedMesh
          ref={cashMeshRef}
          args={[BANKNOTE_GEO, BANKNOTE_MAT, CASH_COUNT]}
          frustumCulled={false}
        />
        <instancedMesh
          ref={payslipMeshRef}
          args={[PAYSLIP_GEO, PAYSLIP_MAT, PAYSLIP_COUNT]}
          frustumCulled={false}
        />
      </group>
    </>
  );
}
