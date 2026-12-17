import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { BlockyCharacter } from '../BlockyCharacter';
import { basicMat, boxGeo, cylGeo, planeGeo, stdMat } from '../../lib/sharedResources';
import { getHazardTexture } from '../../lib/textures';
import {
  APPLICANT_CHAIR_POS,
  TRAPDOOR_CENTER,
  TRAPDOOR_DEPTH,
  TRAPDOOR_WIDTH,
} from '../../scene/layoutConstants';
import {
  APPLICANT_SEATED_YAW,
  WALK_IN_PATH,
  WALK_IN_TRAVEL_SEC,
} from '../../scene/walkPaths';
import { useGameStore } from '../../store/gameStore';
import type { ApplicantItem } from '../../types/game';
import { useActiveSpeaker } from './CameraRig';
import { WaypointWalker } from './WaypointWalker';

interface TrapdoorAndChairProps {
  trapdoorOpen: boolean;
  ejectPulse: boolean;
  crushPulse?: boolean;
  hideSeatedApplicant?: boolean;
  currentApplicant: ApplicantItem | null;
}

const LEAF_WIDTH = TRAPDOOR_WIDTH / 2 - 0.02;
const LEAF_THICKNESS = 0.1;
const LEAF_DEPTH = TRAPDOOR_DEPTH - 0.04;
const HINGE_OFFSET = TRAPDOOR_WIDTH / 2;

const M = {
  steelBevel: stdMat('#1e293b', { roughness: 0.45, metalness: 0.35 }),
  cornerBolt: stdMat('#facc15', { roughness: 0.35, metalness: 0.4 }),
  hazardCaption: new THREE.MeshBasicMaterial({ map: getHazardTexture('CAUTION: PENGANGGURAN') }),
  hazardSide: new THREE.MeshBasicMaterial({ map: getHazardTexture() }),
  leaf: stdMat('#334155', { roughness: 0.5, metalness: 0.32 }),
  leafRib: stdMat('#1e293b', { roughness: 0.45, metalness: 0.4 }),
  leafSeamWarn: stdMat('#f59e0b', { roughness: 0.4 }),
  chairBase: stdMat('#18181b', { roughness: 0.5 }),
  piston: stdMat('#facc15', { metalness: 0.55, roughness: 0.28 }),
  pistonRing: stdMat('#ef4444', { roughness: 0.4 }),
  seat: stdMat('#dc2626', { roughness: 0.5 }),
  backrest: stdMat('#991b1b', { roughness: 0.52 }),
  springCoil: stdMat('#facc15', { metalness: 0.5, roughness: 0.25, emissive: '#eab308', emissiveIntensity: 0.45 }),
  rocketFlameOuter: basicMat('#f97316'),
  rocketFlameCore: basicMat('#fef08a'),
};

const G = {
  outerBevelH: boxGeo(TRAPDOOR_WIDTH + 0.52, 0.026, 0.26),
  outerBevelV: boxGeo(0.26, 0.026, TRAPDOOR_DEPTH + 0.04),
  hazardFrontBack: planeGeo(TRAPDOOR_WIDTH + 0.44, 0.22),
  hazardLeftRight: planeGeo(TRAPDOOR_DEPTH + 0.02, 0.2),
  cornerBolt: cylGeo(0.045, 0.045, 0.045, 8),
  leaf: boxGeo(LEAF_WIDTH, LEAF_THICKNESS, LEAF_DEPTH),
  leafRib: boxGeo(LEAF_WIDTH - 0.14, 0.02, 0.12),
  leafSeam: boxGeo(0.05, 0.018, LEAF_DEPTH - 0.06),
  chairBase: cylGeo(0.34, 0.38, 0.08, 12),
  piston: cylGeo(0.085, 0.085, 0.36, 10),
  pistonRing: cylGeo(0.11, 0.11, 0.06, 10),
  seat: boxGeo(0.64, 0.11, 0.6),
  backrest: boxGeo(0.6, 0.5, 0.09),
  springRing: cylGeo(0.26, 0.26, 0.055, 12),
  rocketConeOuter: cylGeo(0.34, 0.05, 0.88, 10),
  rocketConeCore: cylGeo(0.2, 0.02, 0.68, 8),
  blastRing: cylGeo(0.62, 0.68, 0.04, 14),
};

const SPRING_INDICES = [0, 1, 2, 3];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export function TrapdoorAndChair({
  trapdoorOpen,
  ejectPulse,
  crushPulse = false,
  hideSeatedApplicant = false,
  currentApplicant,
}: TrapdoorAndChairProps) {
  const leftLeafRef = useRef<RapierRigidBody | null>(null);
  const rightLeafRef = useRef<RapierRigidBody | null>(null);
  const chairGroupRef = useRef<THREE.Group>(null);
  const ejectFxGroupRef = useRef<THREE.Group>(null);
  const springRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const rocketFlameRef = useRef<THREE.Group>(null);
  const blastRingRef = useRef<THREE.Mesh>(null);
  const openProgressRef = useRef(0);
  const trapAnimElapsedRef = useRef(0);
  const prevTrapOpenRef = useRef(false);
  const ejectElapsedRef = useRef(-1);
  const crushElapsedRef = useRef(-1);
  const speaker = useActiveSpeaker();
  const applicantArrival = useGameStore((s) => s.applicantArrival);
  const seatedApplicantId = useGameStore((s) => s.seatedApplicantId);
  const setSeatedApplicantId = useGameStore((s) => s.setSeatedApplicantId);
  const stageCleanupNonce = useGameStore((s) => s.stageCleanupNonce);

  const applicantSpeaking = speaker === 'APPLICANT';

  // Reset paksa posisi kursi & trapdoor ke kondisi normal setiap kali fase CLEANUP / Skip terjadi
  useEffect(() => {
    if (stageCleanupNonce === 0) return;
    openProgressRef.current = 0;
    trapAnimElapsedRef.current = 1;
    prevTrapOpenRef.current = false;
    ejectElapsedRef.current = -1;
    crushElapsedRef.current = -1;
    if (chairGroupRef.current) {
      chairGroupRef.current.position.y = 0;
      chairGroupRef.current.scale.set(1, 1, 1);
    }
    if (ejectFxGroupRef.current) {
      ejectFxGroupRef.current.visible = false;
    }
  }, [stageCleanupNonce]);

  const isWalkingIn = Boolean(
    currentApplicant && seatedApplicantId !== currentApplicant.id
  );

  const leftQuat = useMemo(() => new THREE.Quaternion(), []);
  const rightQuat = useMemo(() => new THREE.Quaternion(), []);
  const zAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);

  useEffect(() => {
    if (ejectPulse) {
      ejectElapsedRef.current = 0;
    }
  }, [ejectPulse]);

  useEffect(() => {
    if (crushPulse) {
      crushElapsedRef.current = 0;
    }
  }, [crushPulse]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);

    // 1. Trapdoor leaves open smoothly with subtle mechanical bounce (easeOutBack)
    if (trapdoorOpen !== prevTrapOpenRef.current) {
      prevTrapOpenRef.current = trapdoorOpen;
      trapAnimElapsedRef.current = 0;
    }
    trapAnimElapsedRef.current += dt;
    if (trapdoorOpen) {
      const p = clamp01(trapAnimElapsedRef.current / 0.28);
      openProgressRef.current = easeOutBack(p);
    } else {
      const p = clamp01(trapAnimElapsedRef.current / 0.34);
      openProgressRef.current = THREE.MathUtils.lerp(openProgressRef.current, 0, easeOutCubic(p));
    }

    const openAngle = openProgressRef.current * 1.42;
    const leftAngle = -openAngle;
    const rightAngle = openAngle;
    const halfSpan = LEAF_WIDTH / 2;

    if (leftLeafRef.current) {
      const lx = TRAPDOOR_CENTER[0] - HINGE_OFFSET + halfSpan * Math.cos(leftAngle);
      const ly = -LEAF_THICKNESS / 2 + halfSpan * Math.sin(leftAngle);
      leftQuat.setFromAxisAngle(zAxis, leftAngle);
      leftLeafRef.current.setNextKinematicTranslation({ x: lx, y: ly, z: TRAPDOOR_CENTER[2] });
      leftLeafRef.current.setNextKinematicRotation(leftQuat);
    }

    if (rightLeafRef.current) {
      const rx = TRAPDOOR_CENTER[0] + HINGE_OFFSET - halfSpan * Math.cos(rightAngle);
      const ry = -LEAF_THICKNESS / 2 - halfSpan * Math.sin(rightAngle);
      rightQuat.setFromAxisAngle(zAxis, rightAngle);
      rightLeafRef.current.setNextKinematicTranslation({ x: rx, y: ry, z: TRAPDOOR_CENTER[2] });
      rightLeafRef.current.setNextKinematicRotation(rightQuat);
    }

    if (chairGroupRef.current) {
      let chairY = 0;
      let chairSx = 1;
      let chairSy = 1;
      let chairSz = 1;

      // 2. REJECTED_EJECT: 150ms anticipation squash downward -> elastic spring-up + expanding rings
      let ejectActive = false;
      let ejectLiftPhase = 0;
      let ejectBlastP = 0;

      if (ejectElapsedRef.current >= 0) {
        ejectElapsedRef.current += dt;
        const et = ejectElapsedRef.current;
        if (et < 0.15) {
          // Anticipation squash compressing the ejector seat before blast
          const p = easeOutCubic(et / 0.15);
          chairY = -0.06 * p;
          chairSy = THREE.MathUtils.lerp(1, 0.68, p);
          chairSx = THREE.MathUtils.lerp(1, 1.16, p);
          chairSz = chairSx;
        } else if (et < 0.42) {
          // Explosive spring-up launch
          const p = clamp01((et - 0.15) / 0.27);
          const up = easeOutBack(p);
          ejectActive = true;
          ejectLiftPhase = up;
          ejectBlastP = clamp01((et - 0.15) / 0.55);
          chairY = up * 1.05;
          chairSy = THREE.MathUtils.lerp(1.18, 1, p);
          chairSx = THREE.MathUtils.lerp(0.88, 1, p);
          chairSz = chairSx;
        } else if (et < 0.78) {
          // Smooth settle back down
          const p = clamp01((et - 0.42) / 0.36);
          const down = 1 - easeOutCubic(p);
          ejectActive = down > 0.04;
          ejectLiftPhase = down;
          ejectBlastP = clamp01((et - 0.15) / 0.55);
          chairY = down * 1.05;
        } else {
          ejectElapsedRef.current = -1;
        }
      }

      // 4. REJECTED_CV_CRUSH: sync chair elastic squash with DITOLAK stamp slam (0.31s .. 1.16s)
      if (crushElapsedRef.current >= 0) {
        crushElapsedRef.current += dt;
        const ct = crushElapsedRef.current;
        if (ct < 0.31) {
          // Waiting during overhead stamp hover anticipation
        } else if (ct < 0.42) {
          const p = easeOutBack(clamp01((ct - 0.31) / 0.11));
          chairSy = THREE.MathUtils.lerp(1, 0.15, clamp01(p));
          chairSx = THREE.MathUtils.lerp(1, 1.24, p);
          chairSz = chairSx;
        } else if (ct < 1.16) {
          chairSy = 0.15;
          chairSx = 1.24;
          chairSz = 1.2;
        } else if (ct < 1.44) {
          const p = easeOutBack(clamp01((ct - 1.16) / 0.28));
          chairSy = THREE.MathUtils.lerp(0.15, 1, p);
          chairSx = THREE.MathUtils.lerp(1.24, 1, p);
          chairSz = chairSx;
        } else {
          crushElapsedRef.current = -1;
        }
      }

      chairGroupRef.current.position.y = chairY;
      chairGroupRef.current.scale.set(chairSx, chairSy, chairSz);

      // Permanently-mounted Eject Spring + Rocket Booster Flash under chair (mutated via refs)
      if (ejectFxGroupRef.current) {
        ejectFxGroupRef.current.visible = ejectActive;
        if (ejectActive) {
          const spanY = 0.34 + Math.max(0, chairY);
          for (let i = 0; i < SPRING_INDICES.length; i += 1) {
            const ring = springRingRefs.current[i];
            if (ring) {
              const frac = (i + 0.5) / SPRING_INDICES.length;
              ring.position.y = 0.08 + spanY * frac;
              ring.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.16 * ejectLiftPhase;
              const ringScale = 0.85 + easeOutCubic(ejectBlastP) * 0.35;
              ring.scale.set(ringScale, 1, ringScale);
            }
          }
          if (rocketFlameRef.current) {
            const flicker = 0.88 + Math.sin(state.clock.elapsedTime * 52) * 0.18;
            rocketFlameRef.current.position.y = 0.12 + Math.max(0, chairY) * 0.7;
            rocketFlameRef.current.scale.set(
              flicker * (0.7 + ejectLiftPhase * 0.45),
              0.65 + ejectLiftPhase * 0.85,
              flicker * (0.7 + ejectLiftPhase * 0.45)
            );
          }
          if (blastRingRef.current) {
            const expand = 0.65 + easeOutCubic(ejectBlastP) * 1.85;
            blastRingRef.current.scale.set(expand, 1, expand);
          }
        }
      }
    }
  });

  const frameZ = TRAPDOOR_DEPTH / 2 + 0.13;
  const frameX = TRAPDOOR_WIDTH / 2 + 0.13;

  return (
    <group>
      {/* 4-Sided Yellow-Black Hazard Trapdoor Frame ("CAUTION: PENGANGGURAN") */}
      <group position={[TRAPDOOR_CENTER[0], 0.014, TRAPDOOR_CENTER[2]]}>
        {/* Steel Bevel Backing */}
        <mesh position={[0, 0, -frameZ]} geometry={G.outerBevelH} material={M.steelBevel} />
        <mesh position={[0, 0, frameZ]} geometry={G.outerBevelH} material={M.steelBevel} />
        <mesh position={[-frameX, 0, 0]} geometry={G.outerBevelV} material={M.steelBevel} />
        <mesh position={[frameX, 0, 0]} geometry={G.outerBevelV} material={M.steelBevel} />

        {/* Yellow-Black Hazard Stripe Overlays */}
        <mesh
          position={[0, 0.015, -frameZ]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={G.hazardFrontBack}
          material={M.hazardCaption}
        />
        <mesh
          position={[0, 0.015, frameZ]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={G.hazardFrontBack}
          material={M.hazardCaption}
        />
        <mesh
          position={[-frameX, 0.015, 0]}
          rotation={[-Math.PI / 2, 0, Math.PI / 2]}
          geometry={G.hazardLeftRight}
          material={M.hazardSide}
        />
        <mesh
          position={[frameX, 0.015, 0]}
          rotation={[-Math.PI / 2, 0, -Math.PI / 2]}
          geometry={G.hazardLeftRight}
          material={M.hazardSide}
        />

        {/* 4 Industrial Warning Corner Studs */}
        <mesh position={[-frameX, 0.022, -frameZ]} geometry={G.cornerBolt} material={M.cornerBolt} />
        <mesh position={[frameX, 0.022, -frameZ]} geometry={G.cornerBolt} material={M.cornerBolt} />
        <mesh position={[-frameX, 0.022, frameZ]} geometry={G.cornerBolt} material={M.cornerBolt} />
        <mesh position={[frameX, 0.022, frameZ]} geometry={G.cornerBolt} material={M.cornerBolt} />
      </group>

      {/* Left Kinematic Trapdoor Leaf */}
      <RigidBody
        ref={leftLeafRef}
        type="kinematicPosition"
        colliders="cuboid"
        position={[TRAPDOOR_CENTER[0] - HINGE_OFFSET + LEAF_WIDTH / 2, -LEAF_THICKNESS / 2, TRAPDOOR_CENTER[2]]}
      >
        <group>
          <mesh geometry={G.leaf} material={M.leaf} />
          <mesh position={[0, LEAF_THICKNESS / 2 + 0.004, -0.46]} geometry={G.leafRib} material={M.leafRib} />
          <mesh position={[0, LEAF_THICKNESS / 2 + 0.004, 0.46]} geometry={G.leafRib} material={M.leafRib} />
          <mesh
            position={[LEAF_WIDTH / 2 - 0.03, LEAF_THICKNESS / 2 + 0.005, 0]}
            geometry={G.leafSeam}
            material={M.leafSeamWarn}
          />
        </group>
      </RigidBody>

      {/* Right Kinematic Trapdoor Leaf */}
      <RigidBody
        ref={rightLeafRef}
        type="kinematicPosition"
        colliders="cuboid"
        position={[TRAPDOOR_CENTER[0] + HINGE_OFFSET - LEAF_WIDTH / 2, -LEAF_THICKNESS / 2, TRAPDOOR_CENTER[2]]}
      >
        <group>
          <mesh geometry={G.leaf} material={M.leaf} />
          <mesh position={[0, LEAF_THICKNESS / 2 + 0.004, -0.46]} geometry={G.leafRib} material={M.leafRib} />
          <mesh position={[0, LEAF_THICKNESS / 2 + 0.004, 0.46]} geometry={G.leafRib} material={M.leafRib} />
          <mesh
            position={[-LEAF_WIDTH / 2 + 0.03, LEAF_THICKNESS / 2 + 0.005, 0]}
            geometry={G.leafSeam}
            material={M.leafSeamWarn}
          />
        </group>
      </RigidBody>

      {/* WALKING_IN: Applicant walks briskly from entrance portal to chair before speaking */}
      {currentApplicant && !trapdoorOpen && isWalkingIn && (
        <WaypointWalker
          key={`walk-in-${currentApplicant.id}`}
          points={WALK_IN_PATH}
          durationSec={WALK_IN_TRAVEL_SEC}
          startElapsedSec={Math.max(
            0,
            (Date.now() - (applicantArrival?.startedAtMs ?? Date.now())) / 1000
          )}
          finalYaw={APPLICANT_SEATED_YAW}
          onArrived={() => {
            setSeatedApplicantId(currentApplicant.id);
          }}
        >
          <BlockyCharacter
            scale={0.96}
            shirtColor={currentApplicant.shirtColor}
            username={currentApplicant.username}
            gender={currentApplicant.gender}
            appearanceSeed={currentApplicant.appearanceSeed}
            faceMood="applicant"
            animation="walk"
            isSpeaking={false}
          />
        </WaypointWalker>
      )}

      {/* Ejector Chair + Under-Chair Rocket/Spring + Seated Active Applicant */}
      <group position={APPLICANT_CHAIR_POS} visible={!trapdoorOpen}>
        {/* Permanently-mounted Spring Coils & Rocket Booster Plume for REJECTED_EJECT */}
        <group ref={ejectFxGroupRef} visible={false}>
          {SPRING_INDICES.map((idx) => (
            <mesh
              key={idx}
              ref={(el) => {
                springRingRefs.current[idx] = el;
              }}
              geometry={G.springRing}
              material={M.springCoil}
            />
          ))}
          <group ref={rocketFlameRef}>
            <mesh geometry={G.rocketConeOuter} material={M.rocketFlameOuter} />
            <mesh position={[0, 0.05, 0]} geometry={G.rocketConeCore} material={M.rocketFlameCore} />
          </group>
          <mesh
            ref={blastRingRef}
            position={[0, 0.03, 0]}
            geometry={G.blastRing}
            material={M.rocketFlameCore}
          />
        </group>

        <group ref={chairGroupRef}>
          <mesh castShadow receiveShadow position={[0, 0.04, 0]} geometry={G.chairBase} material={M.chairBase} />
          <mesh castShadow position={[0, 0.24, 0]} geometry={G.piston} material={M.piston} />
          <mesh position={[0, 0.16, 0]} geometry={G.pistonRing} material={M.pistonRing} />
          <mesh position={[0, 0.31, 0]} geometry={G.pistonRing} material={M.pistonRing} />
          <mesh castShadow receiveShadow position={[0, 0.44, 0]} geometry={G.seat} material={M.seat} />
          {/* Low Backrest (behind applicant, facing HRD at -Z) */}
          <mesh castShadow receiveShadow position={[0, 0.72, 0.26]} geometry={G.backrest} material={M.backrest} />

          {/* Active Seated Applicant */}
          {currentApplicant && !trapdoorOpen && !isWalkingIn && !hideSeatedApplicant && (
            <group position={[0, 0.05, 0]}>
              <BlockyCharacter
                position={[0, 0, 0]}
                rotation={[0, APPLICANT_SEATED_YAW, 0]}
                scale={0.96}
                shirtColor={currentApplicant.shirtColor}
                username={currentApplicant.username}
                gender={currentApplicant.gender}
                appearanceSeed={currentApplicant.appearanceSeed}
                faceMood="applicant"
                animation="seated"
                isSpeaking={applicantSpeaking}
              />
            </group>
          )}
        </group>
      </group>
    </group>
  );
}
