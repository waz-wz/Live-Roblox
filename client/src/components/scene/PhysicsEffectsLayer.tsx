import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { basicMat, boxGeo, cylGeo, planeGeo, stdMat } from '../../lib/sharedResources';
import { createSignTexture } from '../../lib/textures';
import { APPLICANT_CHAIR_POS, TRAPDOOR_CENTER } from '../../scene/layoutConstants';
import { APPLICANT_SEATED_YAW } from '../../scene/walkPaths';
import { useGameStore } from '../../store/gameStore';
import type { ApplicantGender, StageFxEvent } from '../../types/game';
import { BlockyCharacter, type CharacterAnimation } from '../BlockyCharacter';

// Character at scale 0.9: ~0.88 wide (arms), ~1.56 tall (shoe to hair), ~0.36 deep
const ACTOR_HALF_EXTENTS: [number, number, number] = [0.44, 0.78, 0.18];
const ACTOR_COLLIDER_OFFSET: [number, number, number] = [0, 0.76, 0];

export interface LaunchedActor {
  key: string;
  username: string;
  shirtColor: string;
  gender?: ApplicantGender;
  appearanceSeed?: string;
  position: [number, number, number];
  impulse: [number, number, number];
  torque: [number, number, number];
  hasLanyard?: boolean;
  hasBroom?: boolean;
}

function EphemeralPhysicsActor({ actor }: { actor: LaunchedActor }) {
  const bodyRef = useRef<RapierRigidBody | null>(null);
  const launchedRef = useRef(false);

  useFrame(() => {
    if (launchedRef.current || !bodyRef.current) return;
    launchedRef.current = true;

    const body = bodyRef.current;
    const mass = body.mass() || 1;
    body.wakeUp();
    body.applyImpulse(
      {
        x: actor.impulse[0] * mass,
        y: actor.impulse[1] * mass,
        z: actor.impulse[2] * mass,
      },
      true
    );
    body.applyTorqueImpulse(
      {
        x: actor.torque[0] * mass,
        y: actor.torque[1] * mass,
        z: actor.torque[2] * mass,
      },
      true
    );
  });

  return (
    <RigidBody
      ref={bodyRef}
      type="dynamic"
      colliders={false}
      position={actor.position}
      restitution={0.42}
      friction={0.6}
      linearDamping={0.1}
      angularDamping={0.05}
    >
      {/* One box for the whole character instead of one collider per mesh */}
      <CuboidCollider args={ACTOR_HALF_EXTENTS} position={ACTOR_COLLIDER_OFFSET} />
      <BlockyCharacter
        scale={0.9}
        shirtColor={actor.shirtColor}
        username={actor.username}
        gender={actor.gender}
        appearanceSeed={actor.appearanceSeed}
        faceMood="panic"
        animation="panic"
        hasLanyard={actor.hasLanyard}
        hasBroom={actor.hasBroom}
      />
    </RigidBody>
  );
}

// ---------------------------------------------------------------------------
// Module-level cached geometries & materials for the procedural 3D Reject Rigs
// (permanently mounted; animated strictly via ref mutations in useFrame)
// ---------------------------------------------------------------------------

const SCISSOR_PAIRS = [0, 1, 2, 3];
const CLAW_YAWS = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
const DEBRIS_INDICES = [0, 1, 2, 3, 4, 5];
const UFO_BEAM_SEGMENTS = [0, 1, 2, 3, 4, 5, 6, 7];
const BOWLING_PIN_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeInQuad = (t: number) => t * t;
const easeInCubic = (t: number) => t * t * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeInOutQuad = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

const TORNADO_RINGS = [
  { y: 0.24, geo: new THREE.CylinderGeometry(0.46, 0.34, 0.22, 12, 1, true), speed: 16 },
  { y: 0.62, geo: new THREE.CylinderGeometry(0.66, 0.48, 0.26, 12, 1, true), speed: -20 },
  { y: 1.04, geo: new THREE.CylinderGeometry(0.88, 0.68, 0.28, 12, 1, true), speed: 24 },
  { y: 1.48, geo: new THREE.CylinderGeometry(1.12, 0.9, 0.3, 12, 1, true), speed: -28 },
  { y: 1.95, geo: new THREE.CylinderGeometry(1.36, 1.14, 0.32, 12, 1, true), speed: 32 },
];

const RIG_MAT = {
  steelDark: stdMat('#1e293b', { metalness: 0.55, roughness: 0.35 }),
  steelBright: stdMat('#cbd5e1', { metalness: 0.65, roughness: 0.25 }),
  hazardGold: stdMat('#facc15', { metalness: 0.35, roughness: 0.32 }),
  gloveRed: stdMat('#dc2626', { roughness: 0.36, emissive: '#991b1b', emissiveIntensity: 0.25 }),
  gloveCuff: stdMat('#f8fafc', { roughness: 0.45 }),
  stampBody: stdMat('#b91c1c', { roughness: 0.42 }),
  stampWood: stdMat('#451a03', { roughness: 0.48 }),
  clawTip: stdMat('#ef4444', { roughness: 0.38 }),
  starFlash: basicMat('#fef08a'),
  starCore: basicMat('#f97316'),
  windCyan: new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  windLight: new THREE.MeshBasicMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  debrisPaper: stdMat('#fefce8', { roughness: 0.7 }),
  ufoHull: stdMat('#1e293b', { metalness: 0.65, roughness: 0.22 }),
  ufoDome: stdMat('#64748b', { metalness: 0.55, roughness: 0.28 }),
  ufoGlowRing: new THREE.MeshBasicMaterial({
    color: '#06b6d4',
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  ufoBeam: new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  ufoBeamCore: new THREE.MeshBasicMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  ufoPulse: new THREE.MeshBasicMaterial({
    color: '#facc15',
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
  bowlingBall: stdMat('#0f172a', { metalness: 0.15, roughness: 0.65 }),
  bowlingPinBody: stdMat('#f8fafc', { roughness: 0.45 }),
  bowlingPinStripe: stdMat('#ef4444', { roughness: 0.35 }),
  impactSpark: basicMat('#fef08a'),
  impactDust: basicMat('#94a3b8'),
};

const RIG_GEO = {
  // 3. Giant Fist + Zig-Zag Accordion Scissor Arm
  wallAnchor: boxGeo(0.18, 0.72, 0.62),
  scissorBar: boxGeo(0.82, 0.09, 0.08),
  scissorPin: cylGeo(0.055, 0.055, 0.24, 8),
  gloveMain: boxGeo(0.92, 0.78, 0.76),
  gloveKnuckle: boxGeo(0.24, 0.72, 0.72),
  gloveThumb: boxGeo(0.44, 0.34, 0.24),
  gloveCuff: boxGeo(0.36, 0.58, 0.58),
  gloveBand: boxGeo(0.1, 0.6, 0.6),
  starRayA: boxGeo(0.08, 1.15, 0.18),
  starRayB: boxGeo(0.08, 0.95, 0.16),

  // 4. Giant Red Stamp DITOLAK
  stampRubber: boxGeo(1.74, 0.12, 1.42),
  stampBase: boxGeo(1.68, 0.36, 1.36),
  stampCollar: boxGeo(1.16, 0.14, 0.92),
  stampShaft: cylGeo(0.18, 0.23, 0.86, 12),
  stampKnob: cylGeo(0.38, 0.34, 0.36, 12),
  stampLabel: planeGeo(1.56, 0.31),
  crushWave: cylGeo(0.95, 1.02, 0.035, 16),

  // 5. Crane Cable + 3-Prong Blocky Steel Claw
  craneCable: cylGeo(0.038, 0.038, 6.4, 8),
  craneBlock: boxGeo(0.54, 0.34, 0.54),
  craneStripe: boxGeo(0.56, 0.1, 0.56),
  craneSwivel: cylGeo(0.17, 0.17, 0.12, 10),
  clawUpper: boxGeo(0.11, 0.52, 0.11),
  clawLower: boxGeo(0.1, 0.46, 0.1),
  clawTip: boxGeo(0.13, 0.15, 0.13),

  // 6. Tornado Debris Streaks
  debrisSheet: boxGeo(0.3, 0.04, 0.2),

  // 7. UFO Abduct Saucer + Tractor Beam
  ufoHull: new THREE.CylinderGeometry(2.2, 1.8, 0.6, 16),
  ufoDome: new THREE.SphereGeometry(0.7, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  ufoGlowRing: new THREE.TorusGeometry(2.5, 0.08, 8, 32),
  ufoBeam: new THREE.ConeGeometry(0.75, 4.2, 16, 1, true),
  ufoBeamCore: new THREE.ConeGeometry(0.28, 4.2, 8, 1, true),
  ufoPulseRing: new THREE.RingGeometry(0.4, 2.8, 24),

  // 8. Bowling Ball + 10 Pin Rack
  bowlingBall: new THREE.SphereGeometry(0.38, 16, 12),
  bowlingPin: new THREE.CylinderGeometry(0.12, 0.055, 0.6, 8),
  pinStripe: boxGeo(0.09, 0.02, 0.14),
};

interface ActiveChoreoState {
  id: string;
  type: StageFxEvent['type'];
  elapsed: number;
  spinAngle: number;
  active: boolean;
}

function RejectContraptionsRig({
  activeRejectFx,
  hasSeatedApplicant,
}: {
  activeRejectFx: StageFxEvent | null;
  hasSeatedApplicant: boolean;
}) {
  const fistGroupRef = useRef<THREE.Group>(null);
  const gloveHeadRef = useRef<THREE.Group>(null);
  const scissorARefs = useRef<(THREE.Mesh | null)[]>([]);
  const scissorBRefs = useRef<(THREE.Mesh | null)[]>([]);
  const scissorPinRefs = useRef<(THREE.Mesh | null)[]>([]);
  const starFlashRef = useRef<THREE.Group>(null);

  const stampGroupRef = useRef<THREE.Group>(null);
  const crushWaveRef = useRef<THREE.Mesh>(null);

  const craneGroupRef = useRef<THREE.Group>(null);
  const clawPivotRefs = useRef<(THREE.Group | null)[]>([]);

  const tornadoGroupRef = useRef<THREE.Group>(null);
  const tornadoRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const debrisRefs = useRef<(THREE.Mesh | null)[]>([]);

  const victimGroupRef = useRef<THREE.Group>(null);

  const ufoGroupRef = useRef<THREE.Group>(null);
  const ufoBeamRef = useRef<THREE.Group>(null);
  const ufoPulseRef = useRef<THREE.Mesh>(null);
  const ufoGlowRef = useRef<THREE.Mesh>(null);

  const bowlingGroupRef = useRef<THREE.Group>(null);
  const bowlingBallRef = useRef<THREE.Mesh>(null);
  const bowlingPinRefs = useRef<(THREE.Group | null)[]>([]);

  const impactParticlesRef = useRef<THREE.InstancedMesh>(null);
  const impactParticleCount = 35;
  const impactParticleDataRef = useRef<{ vx: number; vy: number; vz: number; tx: number; ty: number; tz: number; spin: number }[]>([]);

  const choreoRef = useRef<ActiveChoreoState>({
    id: '',
    type: 'rejected_trapdoor',
    elapsed: 0,
    spinAngle: 0,
    active: false,
  });

  // Victim visual snapshot & pose updated only on FX start / single impact timeout (never in useFrame)
  const [victimActor, setVictimActor] = useState<StageFxEvent['actor'] | null>(null);
  const [victimPose, setVictimPose] = useState<CharacterAnimation>('panic');
  const stageCleanupNonce = useGameStore((s) => s.stageCleanupNonce);

  useEffect(() => {
    if (stageCleanupNonce === 0) return;
    choreoRef.current.active = false;
    setVictimActor(null);
  }, [stageCleanupNonce]);

  const ditolakTex = useMemo(
    () =>
      createSignTexture({
        title: 'DITOLAK',
        subtitle: 'GAGAL SELEKSI HRD',
        bg: '#991b1b',
        fg: '#ffffff',
        border: '#facc15',
        width: 512,
        height: 128,
      }),
    []
  );

  const ditolakMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: ditolakTex }),
    [ditolakTex]
  );

  useEffect(() => {
    return () => {
      ditolakMat.dispose();
      ditolakTex.dispose();
    };
  }, [ditolakMat, ditolakTex]);

  useEffect(() => {
    if (!activeRejectFx) return;
    const { type, actor, id } = activeRejectFx;
    const needsRig =
      type === 'rejected_trapdoor' ||
      type === 'rejected_eject' ||
      type === 'rejected_giant_fist' ||
      type === 'rejected_cv_crush' ||
      type === 'rejected_crane_hook' ||
      type === 'rejected_tornado_spin' ||
      type === 'rejected_ufo_abduct' ||
      type === 'rejected_bowling_strike';

    if (!needsRig) {
      choreoRef.current.active = false;
      setVictimActor(null);
      return;
    }

    choreoRef.current = {
      id,
      type,
      elapsed: 0,
      spinAngle: APPLICANT_SEATED_YAW,
      active: true,
    };

    setVictimActor(actor ?? null);
    setVictimPose('panic');

    const timers: ReturnType<typeof setTimeout>[] = [];

    if (type === 'rejected_cv_crush') {
      // Hover anticipation (180ms) + easeInCubic slam (130ms) = impact at 310ms
      timers.push(
        setTimeout(() => {
          if (choreoRef.current.id === id) {
            setVictimPose('flattened');
          }
        }, 310)
      );
    } else if (type === 'rejected_crane_hook') {
      // Smooth easeOutCubic descent finishes & claw clamps at 340ms
      timers.push(
        setTimeout(() => {
          if (choreoRef.current.id === id) {
            setVictimPose('dangling');
          }
        }, 340)
      );
    } else if (type === 'rejected_ufo_abduct') {
      // Beam down ramp (220ms) -> lift-off at 700ms -> full abduction at 1300ms
      timers.push(
        setTimeout(() => {
          if (choreoRef.current.id === id) {
            setVictimPose('dangling');
          }
        }, 220)
      );
    } else if (type === 'rejected_bowling_strike') {
      // Bowl roll anticipation (180ms) -> pin strike at 520ms
      timers.push(
        setTimeout(() => {
          if (choreoRef.current.id === id) {
            setVictimPose('panic');
          }
        }, 520)
      );
    }

    timers.push(
      setTimeout(() => {
        if (choreoRef.current.id === id) {
          choreoRef.current.active = false;
          setVictimActor(null);
        }
      }, type === 'rejected_ufo_abduct' || type === 'rejected_bowling_strike' ? 2100 : 1620)
    );

    return () => {
      timers.forEach(clearTimeout);
    };
  }, [activeRejectFx]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const ch = choreoRef.current;

    const hideAll = () => {
      if (fistGroupRef.current) fistGroupRef.current.visible = false;
      if (starFlashRef.current) starFlashRef.current.visible = false;
      if (stampGroupRef.current) stampGroupRef.current.visible = false;
      if (crushWaveRef.current) crushWaveRef.current.visible = false;
      if (craneGroupRef.current) craneGroupRef.current.visible = false;
      if (tornadoGroupRef.current) tornadoGroupRef.current.visible = false;
      if (ufoGroupRef.current) ufoGroupRef.current.visible = false;
      if (bowlingGroupRef.current) bowlingGroupRef.current.visible = false;
      if (impactParticlesRef.current) impactParticlesRef.current.visible = false;
      if (victimGroupRef.current) victimGroupRef.current.visible = false;
    };

    if (!ch.active) {
      hideAll();
      return;
    }

    ch.elapsed += dt;
    const t = ch.elapsed;
    const cx = APPLICANT_CHAIR_POS[0];
    const cz = APPLICANT_CHAIR_POS[2];

    // Reset non-active contraptions cleanly
    if (fistGroupRef.current) fistGroupRef.current.visible = ch.type === 'rejected_giant_fist';
    if (starFlashRef.current) starFlashRef.current.visible = false;
    if (stampGroupRef.current) stampGroupRef.current.visible = ch.type === 'rejected_cv_crush';
    if (crushWaveRef.current) crushWaveRef.current.visible = false;
    if (craneGroupRef.current) craneGroupRef.current.visible = ch.type === 'rejected_crane_hook';
    if (tornadoGroupRef.current) tornadoGroupRef.current.visible = ch.type === 'rejected_tornado_spin';
    if (ufoGroupRef.current) ufoGroupRef.current.visible = ch.type === 'rejected_ufo_abduct';
    if (bowlingGroupRef.current) bowlingGroupRef.current.visible = ch.type === 'rejected_bowling_strike';

    const victim = victimGroupRef.current;

    // -----------------------------------------------------------------------
    // 1. REJECTED_TRAPDOOR: Startled hop anticipation (~130ms) -> smooth t^2 gravity fall
    // -----------------------------------------------------------------------
    if (ch.type === 'rejected_trapdoor') {
      if (victim) {
        if (hasSeatedApplicant || t >= 1.1) {
          victim.visible = false;
        } else {
          victim.visible = true;
          if (t < 0.13) {
            const p = t / 0.13;
            const hopY = Math.sin(p * Math.PI) * 0.34;
            victim.position.set(cx, 0.05 + hopY, cz);
            victim.rotation.set(-0.14 * p, APPLICANT_SEATED_YAW, 0);
            victim.scale.set(0.92, 1.12, 0.92);
          } else {
            const fallT = t - 0.13;
            const fallDist = 10.2 * easeInQuad(fallT);
            victim.position.set(
              cx + Math.sin(fallT * 6) * 0.08,
              0.05 - fallDist,
              cz
            );
            victim.rotation.set(
              fallT * 2.4,
              APPLICANT_SEATED_YAW + fallT * 3.8,
              Math.sin(fallT * 9) * 0.25
            );
            victim.scale.set(0.9, 1.1, 0.9);
          }
        }
      }
      // Pooled impact burst on trapdoor trigger (t=0.13)
      if (impactParticlesRef.current && t > 0.13 && t < 0.9) {
        impactParticlesRef.current.visible = true;
        const dummy = new THREE.Object3D();
        const p = clamp01((t - 0.13) / 0.77);
        const dist = easeOutCubic(p) * 2.0;
        for (let i = 0; i < impactParticleCount; i++) {
          const ang = (i / impactParticleCount) * Math.PI * 2 + i * 0.4;
          dummy.position.set(cx + Math.cos(ang) * dist * 0.5, 0.3 + Math.sin(p * Math.PI) * 0.9 - p * p * 2.2, cz + Math.sin(ang) * dist * 0.5);
          dummy.rotation.set(p * 7 + i, p * 5, i);
          dummy.scale.setScalar(Math.max(0.01, 1 - p * 0.6));
          dummy.updateMatrix();
          impactParticlesRef.current.setMatrixAt(i, dummy.matrix);
        }
        impactParticlesRef.current.instanceMatrix.needsUpdate = true;
      } else if (impactParticlesRef.current) {
        impactParticlesRef.current.visible = false;
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 2. REJECTED_EJECT: 150ms anticipation squash -> easeInQuad rocket launch + panic spin
    // -----------------------------------------------------------------------
    if (ch.type === 'rejected_eject') {
      if (victim) {
        if (hasSeatedApplicant || t >= 1.15) {
          victim.visible = false;
        } else {
          victim.visible = true;
          if (t < 0.15) {
            const p = easeOutCubic(t / 0.15);
            victim.position.set(cx, 0.05 - 0.08 * p, cz);
            victim.rotation.set(0, APPLICANT_SEATED_YAW, 0);
            victim.scale.set(
              THREE.MathUtils.lerp(1, 1.14, p),
              THREE.MathUtils.lerp(1, 0.76, p),
              THREE.MathUtils.lerp(1, 1.14, p)
            );
          } else {
            const p = clamp01((t - 0.15) / 0.85);
            const launchY = easeInQuad(p) * 8.2;
            const stretch = THREE.MathUtils.lerp(1.24, 1.05, p);
            const slim = THREE.MathUtils.lerp(0.84, 0.96, p);
            ch.spinAngle += 11.5 * dt;
            victim.position.set(
              cx + Math.sin(p * 6) * 0.14,
              0.05 + launchY,
              cz
            );
            victim.rotation.set(0.18 * p, ch.spinAngle, Math.sin(p * 10) * 0.22);
            victim.scale.set(slim, stretch, slim);
          }
        }
      }
      // Pooled impact burst on eject launch (t=0.15)
      if (impactParticlesRef.current && t > 0.15 && t < 1.0) {
        impactParticlesRef.current.visible = true;
        const dummy = new THREE.Object3D();
        const p = clamp01((t - 0.15) / 0.85);
        const dist = easeOutCubic(p) * 2.3;
        for (let i = 0; i < impactParticleCount; i++) {
          const ang = (i / impactParticleCount) * Math.PI * 2 + i * 0.35;
          dummy.position.set(cx + Math.cos(ang) * dist * 0.6, 0.2 + Math.sin(p * Math.PI) * 1.4 - p * p * 1.5, cz + Math.sin(ang) * dist * 0.5);
          dummy.rotation.set(p * 9 + i, p * 6, i);
          dummy.scale.setScalar(Math.max(0.01, 1 - p * 0.55));
          dummy.updateMatrix();
          impactParticlesRef.current.setMatrixAt(i, dummy.matrix);
        }
        impactParticlesRef.current.instanceMatrix.needsUpdate = true;
      } else if (impactParticlesRef.current) {
        impactParticlesRef.current.visible = false;
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 3. REJECTED_GIANT_FIST: Pull-back anticipation -> easeOutExpo punch ->
    //    impact squash -> parabolic arc + elastic spring recoil
    // -----------------------------------------------------------------------
    if (ch.type === 'rejected_giant_fist') {
      const anchorX = -3.85;
      let gloveX = anchorX + 0.55;
      let gloveSx = 1;
      let gloveSyz = 1;

      if (t < 0.16) {
        const p = easeOutCubic(t / 0.16);
        gloveX = THREE.MathUtils.lerp(-2.75, -3.52, p);
        gloveSx = THREE.MathUtils.lerp(1, 0.9, p);
        gloveSyz = THREE.MathUtils.lerp(1, 1.08, p);
      } else if (t < 0.28) {
        const p = clamp01((t - 0.16) / 0.12);
        gloveX = THREE.MathUtils.lerp(-3.52, -0.18, easeOutExpo(p));
        if (p > 0.72) {
          const sq = (p - 0.72) / 0.28;
          gloveSx = THREE.MathUtils.lerp(1.12, 0.86, sq);
          gloveSyz = THREE.MathUtils.lerp(0.92, 1.15, sq);
        } else {
          gloveSx = 1.14;
          gloveSyz = 0.92;
        }
      } else if (t < 0.98) {
        const rt = t - 0.28;
        const p = clamp01(rt / 0.7);
        const baseX = THREE.MathUtils.lerp(-0.22, -3.55, easeInOutQuad(p));
        const springOsc = Math.exp(-6.2 * rt) * Math.cos(24 * rt) * 0.24;
        gloveX = baseX + springOsc;
        gloveSx = 1 - springOsc * 0.35;
        gloveSyz = 1 + springOsc * 0.25;
      } else if (fistGroupRef.current) {
        fistGroupRef.current.visible = false;
      }

      if (gloveHeadRef.current) {
        gloveHeadRef.current.position.set(gloveX, 1.06, cz);
        gloveHeadRef.current.scale.set(gloveSx, gloveSyz, gloveSyz);
      }

      const armStart = anchorX + 0.1;
      const armEnd = Math.max(armStart + 0.32, gloveX - 0.52);
      const segW = (armEnd - armStart) / SCISSOR_PAIRS.length;
      const barLen = 0.78;
      const clampedCos = Math.min(0.96, Math.max(0.18, segW / barLen));
      const tilt = Math.acos(clampedCos);

      for (let i = 0; i < SCISSOR_PAIRS.length; i += 1) {
        const midX = armStart + segW * (i + 0.5);
        const barA = scissorARefs.current[i];
        const barB = scissorBRefs.current[i];
        const pin = scissorPinRefs.current[i];
        if (barA) {
          barA.position.set(midX, 1.06, cz + 0.04);
          barA.rotation.z = tilt;
        }
        if (barB) {
          barB.position.set(midX, 1.06, cz - 0.04);
          barB.rotation.z = -tilt;
        }
        if (pin) {
          pin.position.set(midX, 1.06, cz);
        }
      }

      if (starFlashRef.current && t >= 0.25 && t <= 0.48) {
        starFlashRef.current.visible = true;
        const sp = (t - 0.25) / 0.23;
        const popScale =
          sp < 0.45
            ? easeOutBack(sp / 0.45) * 1.35
            : Math.max(0.01, (1 - (sp - 0.45) / 0.55) * 1.35);
        starFlashRef.current.position.set(cx + 0.16, 1.12, cz + 0.28);
        starFlashRef.current.scale.setScalar(popScale);
        starFlashRef.current.rotation.z = sp * 1.8;
      }

      if (victim) {
        if (hasSeatedApplicant || t >= 1.25) {
          victim.visible = false;
        } else {
          victim.visible = true;
          if (t < 0.25) {
            const shiver = Math.sin(t * 48) * 0.03;
            victim.position.set(cx + shiver, 0.05, cz);
            victim.rotation.set(0, APPLICANT_SEATED_YAW, 0);
            victim.scale.set(1, 1, 1);
          } else {
            const p = clamp01((t - 0.25) / 0.92);
            const arcX = cx + p * 5.8;
            const arcY = 0.05 + 4.2 * p - 2.9 * p * p;
            const arcZ = cz - p * 1.5;
            victim.position.set(arcX, arcY, arcZ);
            victim.rotation.set(0.25 * p, APPLICANT_SEATED_YAW + p * 5.2, -p * 5.8);
            const squashDecay = Math.exp(-14 * (t - 0.25));
            victim.scale.set(
              1 - 0.24 * squashDecay,
              1 + 0.22 * squashDecay,
              1 + 0.12 * squashDecay
            );
          }
        }
      }
      // Pooled impact burst on fist hit (t=0.28)
      if (impactParticlesRef.current && t > 0.28 && t < 1.1) {
        impactParticlesRef.current.visible = true;
        const dummy = new THREE.Object3D();
        const p = clamp01((t - 0.28) / 0.82);
        const dist = easeOutCubic(p) * 2.4;
        for (let i = 0; i < impactParticleCount; i++) {
          const ang = (i / impactParticleCount) * Math.PI * 2 + i * 0.4;
          dummy.position.set(cx + Math.cos(ang) * dist * 0.7, 1.1 + Math.sin(p * Math.PI) * 1.2 - p * p * 1.8, cz + Math.sin(ang) * dist * 0.5);
          dummy.rotation.set(p * 7 + i, p * 5, i);
          dummy.scale.setScalar(Math.max(0.01, 1 - p * 0.6));
          dummy.updateMatrix();
          impactParticlesRef.current.setMatrixAt(i, dummy.matrix);
        }
        impactParticlesRef.current.instanceMatrix.needsUpdate = true;
      } else if (impactParticlesRef.current) {
        impactParticlesRef.current.visible = false;
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 4. REJECTED_CV_CRUSH: Hover anticipation -> easeInCubic slam ->
    //    elastic squash (scale.y=0.15, scale.x/z=1.35) -> smooth lift & slide-out
    // -----------------------------------------------------------------------
    if (ch.type === 'rejected_cv_crush') {
      let stampY = 5.1;
      if (t < 0.18) {
        const p = easeOutCubic(t / 0.18);
        stampY = THREE.MathUtils.lerp(4.9, 3.15, p) + Math.sin(t * 28) * 0.04;
      } else if (t < 0.31) {
        const p = clamp01((t - 0.18) / 0.13);
        stampY = THREE.MathUtils.lerp(3.15, 0.24, easeInCubic(p));
      } else if (t < 0.48) {
        stampY = 0.24;
      } else if (t < 0.82) {
        const p = clamp01((t - 0.48) / 0.34);
        stampY = THREE.MathUtils.lerp(0.24, 5.2, easeOutCubic(p));
      } else if (stampGroupRef.current) {
        stampGroupRef.current.visible = false;
      }

      if (stampGroupRef.current) {
        stampGroupRef.current.position.set(cx, stampY, cz);
      }

      if (crushWaveRef.current && t >= 0.31 && t <= 0.6) {
        crushWaveRef.current.visible = true;
        const wp = easeOutCubic((t - 0.31) / 0.29);
        const s = 0.55 + wp * 1.85;
        crushWaveRef.current.position.set(cx, 0.03, cz);
        crushWaveRef.current.scale.set(s, 1, s);
      }

      if (victim) {
        if (hasSeatedApplicant || t >= 1.52) {
          victim.visible = false;
        } else {
          victim.visible = true;
          if (t < 0.31) {
            const tremble = Math.sin(t * 42) * 0.025;
            victim.position.set(cx + tremble, 0.05, cz);
            victim.rotation.set(0, APPLICANT_SEATED_YAW, 0);
            victim.scale.set(1, 1, 1);
          } else if (t < 1.12) {
            const sqP = clamp01((t - 0.31) / 0.12);
            const elastic = easeOutBack(sqP);
            const sy = Math.max(0.15, THREE.MathUtils.lerp(1, 0.15, clamp01(sqP * 1.25)));
            const sxz = THREE.MathUtils.lerp(1, 1.35, elastic);
            const wobble = Math.sin((t - 0.31) * 20) * 0.035;
            victim.position.set(cx, 0.05, cz);
            victim.rotation.set(0, APPLICANT_SEATED_YAW + wobble, 0);
            victim.scale.set(sxz, sy, sxz);
          } else {
            const sp = clamp01((t - 1.12) / 0.4);
            const move = easeInQuad(sp);
            const shrink = Math.max(0.005, 1 - easeInCubic(sp));
            victim.position.set(
              cx - move * 5.2,
              0.05 + Math.sin(sp * Math.PI) * 0.28,
              cz - move * 0.4
            );
            victim.rotation.set(0.12 * move, APPLICANT_SEATED_YAW + move * 7.5, 0.18 * move);
            victim.scale.set(1.35 * shrink, 0.15 * shrink, 1.35 * shrink);
          }
        }
      }
      // Pooled impact burst on CV stamp slam (t=0.31)
      if (impactParticlesRef.current && t > 0.31 && t < 1.15) {
        impactParticlesRef.current.visible = true;
        const dummy = new THREE.Object3D();
        const p = clamp01((t - 0.31) / 0.84);
        const dist = easeOutCubic(p) * 2.6;
        for (let i = 0; i < impactParticleCount; i++) {
          const ang = (i / impactParticleCount) * Math.PI * 2 + i * 0.5;
          dummy.position.set(cx + Math.cos(ang) * dist * 0.6, 0.3 + Math.sin(p * Math.PI) * 1.1 - p * p * 1.6, cz + Math.sin(ang) * dist * 0.5);
          dummy.rotation.set(p * 6 + i, p * 7, i);
          dummy.scale.setScalar(Math.max(0.01, 1 - p * 0.5));
          dummy.updateMatrix();
          impactParticlesRef.current.setMatrixAt(i, dummy.matrix);
        }
        impactParticlesRef.current.instanceMatrix.needsUpdate = true;
      } else if (impactParticlesRef.current) {
        impactParticlesRef.current.visible = false;
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 5. REJECTED_CRANE_HOOK: easeOutCubic descent -> smooth clamp -> easeInOutQuad hoist
    // -----------------------------------------------------------------------
    if (ch.type === 'rejected_crane_hook') {
      let clawBaseY = 5.2;
      let jawAngle = 0.64;
      let victimY = 0.05;
      let swayZ = 0;

      if (t < 0.34) {
        const p = clamp01(t / 0.34);
        clawBaseY = THREE.MathUtils.lerp(5.0, 1.54, easeOutCubic(p));
        jawAngle = 0.64;
      } else if (t < 0.5) {
        const p = clamp01((t - 0.34) / 0.16);
        clawBaseY = 1.54;
        jawAngle = THREE.MathUtils.lerp(0.64, 0.08, easeInOutQuad(p));
      } else {
        const p = clamp01((t - 0.5) / 1.04);
        const lift = easeInOutQuad(p) * 5.9;
        clawBaseY = 1.54 + lift;
        victimY = 0.05 + lift;
        jawAngle = 0.08;
        swayZ = Math.sin((t - 0.5) * 9.5) * 0.11 * (1 - p * 0.35);
      }

      if (craneGroupRef.current) {
        craneGroupRef.current.position.set(cx, clawBaseY, cz);
        craneGroupRef.current.rotation.z = swayZ * 0.6;
      }
      for (let i = 0; i < CLAW_YAWS.length; i += 1) {
        const pivot = clawPivotRefs.current[i];
        if (pivot) {
          pivot.rotation.z = jawAngle;
        }
      }

      if (victim) {
        victim.visible = !hasSeatedApplicant && t < 1.56;
        victim.position.set(cx - swayZ * 0.35, victimY, cz);
        victim.rotation.set(0, APPLICANT_SEATED_YAW + Math.sin(t * 7.5) * 0.18, swayZ);
        victim.scale.set(1, 1, 1);
      }
      // Pooled impact burst on crane clamp (t=0.5)
      if (impactParticlesRef.current && t > 0.5 && t < 1.3) {
        impactParticlesRef.current.visible = true;
        const dummy = new THREE.Object3D();
        const p = clamp01((t - 0.5) / 0.8);
        const dist = easeOutCubic(p) * 2.0;
        for (let i = 0; i < impactParticleCount; i++) {
          const ang = (i / impactParticleCount) * Math.PI * 2 + i * 0.3;
          dummy.position.set(cx + Math.cos(ang) * dist * 0.6, 0.6 + Math.sin(p * Math.PI) * 1.3 - p * p * 1.7, cz + Math.sin(ang) * dist * 0.5);
          dummy.rotation.set(p * 8 + i, p * 6, i);
          dummy.scale.setScalar(Math.max(0.01, 1 - p * 0.55));
          dummy.updateMatrix();
          impactParticlesRef.current.setMatrixAt(i, dummy.matrix);
        }
        impactParticlesRef.current.instanceMatrix.needsUpdate = true;
      } else if (impactParticlesRef.current) {
        impactParticlesRef.current.visible = false;
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 6. REJECTED_TORNADO_SPIN: Smooth scale/opacity fade-in -> easeInCubic spin +
    //    spiral lift -> curved spiral throw out of frame
    // -----------------------------------------------------------------------
    if (ch.type === 'rejected_tornado_spin') {
      const fadeIn = clamp01(t / 0.28);
      const fadeOut = t > 1.18 ? clamp01(1 - (t - 1.18) / 0.36) : 1;
      const envelope = easeOutCubic(fadeIn) * easeOutCubic(fadeOut);

      RIG_MAT.windCyan.opacity = 0.44 * envelope;
      RIG_MAT.windLight.opacity = 0.34 * envelope;

      if (tornadoGroupRef.current) {
        const driftP = t > 0.78 ? easeInQuad(clamp01((t - 0.78) / 0.74)) : 0;
        tornadoGroupRef.current.position.set(cx + driftP * 2.4, 0.04, cz);
        tornadoGroupRef.current.scale.set(
          Math.max(0.05, envelope),
          0.35 + envelope * 0.7,
          Math.max(0.05, envelope)
        );
      }

      const vortexSpinMult = 0.45 + easeInCubic(clamp01(t / 0.9)) * 1.1;
      for (let i = 0; i < TORNADO_RINGS.length; i += 1) {
        const ring = tornadoRingRefs.current[i];
        const cfg = TORNADO_RINGS[i];
        if (ring) {
          ring.rotation.y += dt * cfg.speed * vortexSpinMult;
          ring.position.set(
            Math.sin(t * 12 + i * 1.1) * (0.05 + i * 0.03) * envelope,
            cfg.y,
            Math.cos(t * 12 + i * 1.1) * (0.05 + i * 0.03) * envelope
          );
          ring.rotation.z = Math.sin(t * 9 + i) * 0.1;
        }
      }

      for (let i = 0; i < DEBRIS_INDICES.length; i += 1) {
        const deb = debrisRefs.current[i];
        if (deb) {
          const ang = t * (9 + i * 1.6) * vortexSpinMult + i * 1.05;
          const rad = (0.48 + (i % 3) * 0.28) * Math.max(0.3, envelope);
          const dy = 0.35 + ((i * 0.34 + t * 1.25) % 1.85);
          deb.position.set(Math.cos(ang) * rad, dy, Math.sin(ang) * rad);
          deb.rotation.set(ang * 1.2, ang, i * 0.5);
        }
      }

      if (victim) {
        victim.visible = !hasSeatedApplicant && t < 1.54;
        const spinP = clamp01(t / 1.1);
        const spinSpeed = 4.5 + easeInCubic(spinP) * 44;
        ch.spinAngle += spinSpeed * dt;

        if (t < 0.86) {
          const p = clamp01(t / 0.86);
          const lift = easeInOutQuad(p);
          const orbitR = lift * 0.34;
          victim.position.set(
            cx + Math.cos(t * 13) * orbitR,
            0.05 + lift * 1.55,
            cz + Math.sin(t * 13) * orbitR
          );
          victim.rotation.set(
            Math.sin(t * 11) * 0.14 * lift,
            ch.spinAngle,
            Math.cos(t * 11) * 0.16 * lift
          );
          victim.scale.set(
            1 - lift * 0.08,
            1 + lift * 0.12,
            1 - lift * 0.08
          );
        } else {
          const p = clamp01((t - 0.86) / 0.68);
          const arc = easeInQuad(p);
          victim.position.set(
            cx + arc * 4.7 + Math.cos(t * 16) * 0.24 * (1 - p),
            1.6 + easeOutCubic(p) * 3.9,
            cz - arc * 1.2
          );
          victim.rotation.set(0.32 * p, ch.spinAngle, -0.56 * easeOutCubic(p));
          const s = Math.max(0.35, 1 - arc * 0.45);
          victim.scale.setScalar(s);
        }
      }
      // Pooled impact particles burst for tornado spin (papers fly outward)
      if (impactParticlesRef.current && t > 0.2 && t < 1.2) {
        impactParticlesRef.current.visible = true;
        const dummy = new THREE.Object3D();
        for (let i = 0; i < impactParticleCount; i++) {
          const ang = (i / impactParticleCount) * Math.PI * 2 + t * 8;
          const rad = 0.3 + Math.sin(t * 3 + i) * 0.4 + (t - 0.2) * 1.2;
          const y = 0.5 + Math.sin(t * 6 + i * 1.7) * 0.6 + i * 0.03;
          dummy.position.set(cx + Math.cos(ang) * rad, y, cz + Math.sin(ang) * rad);
          dummy.rotation.set(t * 6 + i, t * 8, i);
          dummy.scale.setScalar(Math.max(0.01, 1 - (t - 0.2) * 0.5));
          dummy.updateMatrix();
          impactParticlesRef.current.setMatrixAt(i, dummy.matrix);
        }
        impactParticlesRef.current.instanceMatrix.needsUpdate = true;
      } else if (impactParticlesRef.current) {
        impactParticlesRef.current.visible = false;
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 7. REJECTED_UFO_ABDUCT: Saucer hover -> beam down ramp -> slow lift -> suck into saucer + fly-away
    // -----------------------------------------------------------------------
    if (ch.type === 'rejected_ufo_abduct') {
      let ufoY = 7.5;
      let beamScale = 0;
      let pulseScale = 0.01;
      let victimY = 0.05;
      let victimScale = 1;

      if (t < 0.22) {
        // Saucer descends from 7.5 to 4.2, beam ramps up
        const p = easeOutCubic(t / 0.22);
        ufoY = THREE.MathUtils.lerp(7.5, 4.2, p);
        beamScale = p;
        pulseScale = 0.01;
      } else if (t < 0.7) {
        // Beam fully on, saucer hovers, victim trembles then starts lifting slowly
        const p = (t - 0.22) / 0.48;
        ufoY = 4.2 + Math.sin(t * 8) * 0.08;
        beamScale = 1;
        pulseScale = 0.5 + p * 1.2;
        victimY = 0.05 + easeInCubic(Math.max(0, p - 0.2)) * 1.2;
      } else if (t < 1.3) {
        // Victim sucked up into saucer with scale-down
        const p = clamp01((t - 0.7) / 0.6);
        ufoY = 4.2 + easeOutCubic(p) * 1.8;
        beamScale = 1 - p * 0.3;
        pulseScale = 1.7 + p * 2;
        victimY = 1.25 + easeInCubic(p) * 3.2;
        victimScale = Math.max(0.01, 1 - easeInCubic(p) * 0.95);
      } else if (t < 2.05) {
        // Saucer flies away diagonally, beam off
        const p = clamp01((t - 1.3) / 0.75);
        ufoY = 6.0 + easeInQuad(p) * 4;
        beamScale = Math.max(0, 0.7 - p * 0.7);
        pulseScale = 3.7 + p * 1;
        victimScale = 0;
      } else if (ufoGroupRef.current) {
        ufoGroupRef.current.visible = false;
        beamScale = 0;
      }

      if (ufoGroupRef.current) {
        const flyP = t > 1.3 ? clamp01((t - 1.3) / 0.75) : 0;
        ufoGroupRef.current.position.set(
          cx + easeInQuad(flyP) * 5,
          ufoY,
          cz - easeInQuad(flyP) * 2
        );
        ufoGroupRef.current.rotation.y += dt * 2.5;
        ufoGroupRef.current.rotation.z = Math.sin(t * 6) * 0.06;
      }
      if (ufoBeamRef.current) {
        ufoBeamRef.current.scale.set(beamScale, 1, beamScale);
        ufoBeamRef.current.visible = beamScale > 0.02;
      }
      if (ufoPulseRef.current) {
        ufoPulseRef.current.scale.setScalar(Math.max(0.01, pulseScale));
        ufoPulseRef.current.visible = beamScale > 0.02;
      }
      if (ufoGlowRef.current) {
        const glowPulse = 0.6 + Math.sin(t * 18) * 0.25;
        (ufoGlowRef.current.material as THREE.MeshBasicMaterial).opacity = glowPulse * beamScale;
      }
      RIG_MAT.ufoBeam.opacity = 0.38 * beamScale;
      RIG_MAT.ufoBeamCore.opacity = 0.55 * beamScale;
      RIG_MAT.ufoPulse.opacity = 0.5 * beamScale;

      if (victim) {
        victim.visible = !hasSeatedApplicant && t < 1.35 && victimScale > 0.02;
        const wobble = Math.sin(t * 10) * 0.08 * beamScale;
        victim.position.set(cx + wobble, victimY, cz);
        victim.rotation.set(
          Math.sin(t * 7) * 0.1 * beamScale,
          APPLICANT_SEATED_YAW + t * 1.2 * beamScale,
          Math.cos(t * 8) * 0.12 * beamScale
        );
        victim.scale.setScalar(victimScale);
      }
      // Dust particles swirling up into beam
      if (impactParticlesRef.current && beamScale > 0.1) {
        impactParticlesRef.current.visible = true;
        const dummy = new THREE.Object3D();
        for (let i = 0; i < impactParticleCount; i++) {
          const ang = (i / impactParticleCount) * Math.PI * 2 + t * 12;
          const rad = 0.5 + Math.sin(i * 2.3) * 0.15;
          const riseY = (t * 1.8 + i * 0.12) % 3.8;
          dummy.position.set(cx + Math.cos(ang) * rad, 0.3 + riseY, cz + Math.sin(ang) * rad);
          dummy.rotation.set(t * 5 + i, t * 7, i);
          dummy.scale.setScalar(0.6);
          dummy.updateMatrix();
          impactParticlesRef.current.setMatrixAt(i, dummy.matrix);
        }
        impactParticlesRef.current.instanceMatrix.needsUpdate = true;
      } else if (impactParticlesRef.current) {
        impactParticlesRef.current.visible = false;
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 8. REJECTED_BOWLING_STRIKE: Ball rolls in -> victim as pin rack -> pins scatter + victim rocket launch
    // -----------------------------------------------------------------------
    if (ch.type === 'rejected_bowling_strike') {
      const ballStartZ = cz + 6;
      const ballImpactZ = cz + 0.4;
      let ballZ = ballStartZ;
      let ballY = 0.38;
      let victimX = cx;
      let victimY = 0.05;
      let victimZ = cz;
      let victimRotX = 0;
      let victimRotY = APPLICANT_SEATED_YAW;
      let victimRotZ = 0;
      let victimScaleY = 1;
      let victimScaleXZ = 1;

      if (t < 0.18) {
        // Anticipation: victim shivers, ball appears at spawn
        ballZ = ballStartZ;
        ballY = 0.38;
        const shiver = Math.sin(t * 50) * 0.02;
        victimX = cx + shiver;
      } else if (t < 0.52) {
        // Ball rolls toward victim (accelerating)
        const p = clamp01((t - 0.18) / 0.34);
        ballZ = THREE.MathUtils.lerp(ballStartZ, ballImpactZ, easeInCubic(p));
        ballY = 0.38 + Math.abs(Math.sin(p * Math.PI * 4)) * 0.02;
      } else if (t < 0.85) {
        // Impact: ball stops, pins scatter, victim rockets upward/backward
        const p = clamp01((t - 0.52) / 0.33);
        ballZ = ballImpactZ;
        ballY = 0.38 - p * 0.1;
        victimY = 0.05 + easeOutCubic(p) * 3.8;
        victimZ = cz - easeInQuad(p) * 1.5;
        victimX = cx + easeOutCubic(p) * 1.2;
        victimRotX = -p * 2.2;
        victimRotY = APPLICANT_SEATED_YAW + p * 4;
        victimRotZ = p * 1.8;
        victimScaleY = THREE.MathUtils.lerp(1, 0.72, p);
        victimScaleXZ = THREE.MathUtils.lerp(1, 1.25, p);
      } else if (t < 1.9) {
        // Victim arcs out of frame, pins continue tumbling
        const p = clamp01((t - 0.85) / 1.05);
        ballZ = ballImpactZ - easeOutCubic(p) * 0.5;
        victimY = 3.85 + easeOutCubic(p) * 4.5 - easeInQuad(p) * 1.5;
        victimZ = cz - 1.5 - easeInQuad(p) * 3;
        victimX = cx + 1.2 + easeInQuad(p) * 3.5;
        victimRotX = -2.2 - p * 3;
        victimRotY = APPLICANT_SEATED_YAW + 4 + p * 5;
        victimRotZ = 1.8 + p * 2;
        const shrink = Math.max(0.05, 1 - p * 0.6);
        victimScaleY = 0.72 * shrink;
        victimScaleXZ = 1.25 * shrink;
      } else if (bowlingGroupRef.current) {
        bowlingGroupRef.current.visible = false;
      }

      if (bowlingBallRef.current) {
        bowlingBallRef.current.position.set(cx, ballY, ballZ);
        bowlingBallRef.current.rotation.x = -(ballStartZ - ballZ) * 2.2;
      }
      if (bowlingGroupRef.current) {
        bowlingGroupRef.current.position.set(cx, 0, 0);
      }
      // Pins scatter on impact at 520ms
      for (let i = 0; i < BOWLING_PIN_INDICES.length; i++) {
        const pin = bowlingPinRefs.current[i];
        if (!pin) continue;
        const baseGroup = pin.parent;
        const row = Math.floor((Math.sqrt(1 + 8 * i) - 1) / 2);
        const col = i - (row * (row + 1)) / 2;
        const baseX = cx + (col - row / 2) * 0.35;
        const baseZ = cz - row * 0.35;
        if (t < 0.52) {
          pin.rotation.set(0, 0, 0);
          pin.position.set(0, 0, 0);
          if (baseGroup) baseGroup.position.set(baseX, 0.05, baseZ);
        } else {
          const p = clamp01((t - 0.52) / 1.38);
          const scatter = easeOutCubic(p);
          const dirX = ((i * 37) % 11) - 5;
          const dirZ = ((i * 53) % 7) - 3;
          const flyY = Math.sin(scatter * Math.PI) * (1.2 + (i % 3) * 0.4);
          if (baseGroup) baseGroup.position.set(baseX + dirX * scatter * 0.55, 0.05 + flyY, baseZ + dirZ * scatter * 0.5 - scatter * 1.2);
          pin.rotation.set(scatter * (4 + (i % 4)), scatter * 3, scatter * (2 + (i % 3)));
        }
      }

      if (victim) {
        victim.visible = !hasSeatedApplicant && t < 1.9;
        victim.position.set(victimX, victimY, victimZ);
        victim.rotation.set(victimRotX, victimRotY, victimRotZ);
        victim.scale.set(victimScaleXZ, victimScaleY, victimScaleXZ);
      }
      // Impact burst particles: paper + stars exploding from victim position
      if (impactParticlesRef.current && t > 0.52 && t < 1.4) {
        impactParticlesRef.current.visible = true;
        const dummy = new THREE.Object3D();
        const burstP = clamp01((t - 0.52) / 0.88);
        for (let i = 0; i < impactParticleCount; i++) {
          const ang = (i / impactParticleCount) * Math.PI * 2;
          const speed = 0.8 + (i % 5) * 0.4;
          const dist = easeOutCubic(burstP) * speed * 2.2;
          const yOff = Math.sin(burstP * Math.PI) * (1 + (i % 4) * 0.3) - burstP * burstP * 2;
          dummy.position.set(
            cx + Math.cos(ang) * dist,
            0.8 + yOff,
            cz + Math.sin(ang) * dist * 0.7
          );
          dummy.rotation.set(burstP * 8 + i, burstP * 6, i);
          dummy.scale.setScalar(Math.max(0.01, 1 - burstP * 0.7));
          dummy.updateMatrix();
          impactParticlesRef.current.setMatrixAt(i, dummy.matrix);
        }
        impactParticlesRef.current.instanceMatrix.needsUpdate = true;
      } else if (impactParticlesRef.current) {
        impactParticlesRef.current.visible = false;
      }
      return;
    }
  });

  return (
    <group>
      {/* 3. REJECTED_GIANT_FIST (Permanently Mounted, toggled via visible) */}
      <group ref={fistGroupRef} visible={false}>
        <mesh
          position={[-3.88, 1.06, TRAPDOOR_CENTER[2]]}
          geometry={RIG_GEO.wallAnchor}
          material={RIG_MAT.hazardGold}
        />
        {SCISSOR_PAIRS.map((idx) => (
          <group key={idx}>
            <mesh
              ref={(el) => {
                scissorARefs.current[idx] = el;
              }}
              geometry={RIG_GEO.scissorBar}
              material={RIG_MAT.steelBright}
            />
            <mesh
              ref={(el) => {
                scissorBRefs.current[idx] = el;
              }}
              geometry={RIG_GEO.scissorBar}
              material={RIG_MAT.steelDark}
            />
            <mesh
              ref={(el) => {
                scissorPinRefs.current[idx] = el;
              }}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={RIG_GEO.scissorPin}
              material={RIG_MAT.hazardGold}
            />
          </group>
        ))}
        <group ref={gloveHeadRef} position={[-3.2, 1.06, TRAPDOOR_CENTER[2]]}>
          <mesh position={[-0.54, 0, 0]} geometry={RIG_GEO.gloveCuff} material={RIG_MAT.gloveCuff} />
          <mesh position={[-0.38, 0, 0]} geometry={RIG_GEO.gloveBand} material={RIG_MAT.hazardGold} />
          <mesh position={[0.04, 0, 0]} geometry={RIG_GEO.gloveMain} material={RIG_MAT.gloveRed} />
          <mesh position={[0.46, 0, 0]} geometry={RIG_GEO.gloveKnuckle} material={RIG_MAT.gloveRed} />
          <mesh position={[0.06, -0.18, 0.42]} geometry={RIG_GEO.gloveThumb} material={RIG_MAT.gloveRed} />
        </group>
      </group>

      {/* Comic Yellow Impact Starburst for Giant Fist */}
      <group ref={starFlashRef} visible={false}>
        <mesh rotation={[0, 0, 0]} geometry={RIG_GEO.starRayA} material={RIG_MAT.starFlash} />
        <mesh rotation={[0, 0, Math.PI / 3]} geometry={RIG_GEO.starRayA} material={RIG_MAT.starFlash} />
        <mesh rotation={[0, 0, -Math.PI / 3]} geometry={RIG_GEO.starRayA} material={RIG_MAT.starFlash} />
        <mesh rotation={[0, 0, Math.PI / 2]} geometry={RIG_GEO.starRayB} material={RIG_MAT.starCore} />
      </group>

      {/* 4. REJECTED_CV_CRUSH: Giant Red Blocky Stamp "DITOLAK" */}
      <group ref={stampGroupRef} visible={false}>
        <mesh position={[0, -0.18, 0]} geometry={RIG_GEO.stampRubber} material={RIG_MAT.steelDark} />
        <mesh position={[0, 0.06, 0]} geometry={RIG_GEO.stampBase} material={RIG_MAT.stampBody} />
        <mesh position={[0, 0.3, 0]} geometry={RIG_GEO.stampCollar} material={RIG_MAT.hazardGold} />
        <mesh position={[0, 0.78, 0]} geometry={RIG_GEO.stampShaft} material={RIG_MAT.stampWood} />
        <mesh position={[0, 1.32, 0]} geometry={RIG_GEO.stampKnob} material={RIG_MAT.stampBody} />
        {/* Front & back bold "DITOLAK" plaques */}
        <mesh position={[0, 0.06, 0.686]} geometry={RIG_GEO.stampLabel} material={ditolakMat} />
        <mesh
          position={[0, 0.06, -0.686]}
          rotation={[0, Math.PI, 0]}
          geometry={RIG_GEO.stampLabel}
          material={ditolakMat}
        />
      </group>
      <mesh
        ref={crushWaveRef}
        visible={false}
        geometry={RIG_GEO.crushWave}
        material={RIG_MAT.starFlash}
      />

      {/* 5. REJECTED_CRANE_HOOK: Steel Cable + Pulley + 3-Prong Articulated Blocky Claw */}
      <group ref={craneGroupRef} visible={false}>
        <mesh position={[0, 3.65, 0]} geometry={RIG_GEO.craneCable} material={RIG_MAT.steelDark} />
        <mesh position={[0, 0.42, 0]} geometry={RIG_GEO.craneBlock} material={RIG_MAT.steelDark} />
        <mesh position={[0, 0.42, 0]} geometry={RIG_GEO.craneStripe} material={RIG_MAT.hazardGold} />
        <mesh position={[0, 0.2, 0]} geometry={RIG_GEO.craneSwivel} material={RIG_MAT.steelBright} />
        {CLAW_YAWS.map((yaw, idx) => (
          <group key={idx} rotation={[0, yaw, 0]} position={[0, 0.16, 0]}>
            <group
              ref={(el) => {
                clawPivotRefs.current[idx] = el;
              }}
              position={[0.14, 0, 0]}
            >
              <mesh
                position={[0.14, -0.22, 0]}
                rotation={[0, 0, -0.45]}
                geometry={RIG_GEO.clawUpper}
                material={RIG_MAT.steelBright}
              />
              <mesh
                position={[0.2, -0.6, 0]}
                rotation={[0, 0, 0.48]}
                geometry={RIG_GEO.clawLower}
                material={RIG_MAT.steelDark}
              />
              <mesh
                position={[0.08, -0.82, 0]}
                rotation={[0, 0, 0.65]}
                geometry={RIG_GEO.clawTip}
                material={RIG_MAT.clawTip}
              />
            </group>
          </group>
        ))}
      </group>

      {/* 6. REJECTED_TORNADO_SPIN: Procedural 5-Ring Swirling Wind Vortex + Orbiting Debris */}
      <group ref={tornadoGroupRef} visible={false}>
        {TORNADO_RINGS.map((cfg, idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              tornadoRingRefs.current[idx] = el;
            }}
            position={[0, cfg.y, 0]}
            geometry={cfg.geo}
            material={idx % 2 === 0 ? RIG_MAT.windCyan : RIG_MAT.windLight}
          />
        ))}
        {DEBRIS_INDICES.map((idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              debrisRefs.current[idx] = el;
            }}
            geometry={RIG_GEO.debrisSheet}
            material={idx % 2 === 0 ? RIG_MAT.debrisPaper : RIG_MAT.hazardGold}
          />
        ))}
      </group>

      {/* 7. REJECTED_UFO_ABDUCT: Saucer + Tractor Beam + Pulse Ring */}
      <group ref={ufoGroupRef} visible={false}>
        {/* Saucer Hull */}
        <mesh position={[0, 0, 0]} geometry={RIG_GEO.ufoHull} material={RIG_MAT.ufoHull} />
        {/* Dome */}
        <mesh position={[0, 0.3, 0]} geometry={RIG_GEO.ufoDome} material={RIG_MAT.ufoDome} />
        {/* Glowing Ring around saucer */}
        <mesh
          ref={ufoGlowRef}
          position={[0, -0.05, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={RIG_GEO.ufoGlowRing}
          material={RIG_MAT.ufoGlowRing}
        />
        {/* Pulse Ring (expands on beam down) */}
        <mesh
          ref={ufoPulseRef}
          position={[0, 0.05, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={RIG_GEO.ufoPulseRing}
          material={RIG_MAT.ufoPulse}
        />
        {/* Tractor Beam */}
        <group ref={ufoBeamRef}>
          <mesh position={[0, -2.1, 0]} geometry={RIG_GEO.ufoBeam} material={RIG_MAT.ufoBeam} />
          <mesh position={[0, -2.1, 0]} geometry={RIG_GEO.ufoBeamCore} material={RIG_MAT.ufoBeamCore} />
        </group>
      </group>

      {/* 8. REJECTED_BOWLING_STRIKE: Bowling Ball + 10 Pin Rack */}
      <group ref={bowlingGroupRef} visible={false}>
        {/* Ball */}
        <mesh ref={bowlingBallRef} geometry={RIG_GEO.bowlingBall} material={RIG_MAT.bowlingBall} />
        {/* 10 Pins in triangular rack formation */}
        {BOWLING_PIN_INDICES.map((idx) => {
          const row = Math.floor((Math.sqrt(1 + 8 * idx) - 1) / 2);
          const col = idx - (row * (row + 1)) / 2;
          const rowOffset = -row * 0.35;
          const colOffset = (col - row / 2) * 0.35;
          return (
            <group key={idx} position={[colOffset, 0.3, rowOffset]}>
              <group
                ref={(el) => {
                  bowlingPinRefs.current[idx] = el;
                }}
              >
                <mesh position={[0, 0.3, 0]} geometry={RIG_GEO.bowlingPin} material={RIG_MAT.bowlingPinBody} />
                <mesh position={[0, 0.48, 0]} geometry={RIG_GEO.pinStripe} material={RIG_MAT.bowlingPinStripe} />
              </group>
            </group>
          );
        })}
      </group>

      {/* Pooled Impact Particles (CV papers, dust, stars for all rejects + HIRED/ORDAL) */}
      <instancedMesh
        ref={impactParticlesRef}
        args={[boxGeo(0.15, 0.02, 0.1), stdMat('#fefce8', { roughness: 0.7 }), impactParticleCount]}
        frustumCulled={false}
        visible={false}
      />

      {/* Choreographed Victim Character (Giant Fist wind-up, CV Crush pancake, Crane Hook, Tornado, UFO, Bowling) */}
      <group ref={victimGroupRef} visible={false}>
        {victimActor && (
          <BlockyCharacter
            scale={0.96}
            shirtColor={victimActor.shirtColor}
            username={victimActor.username}
            gender={victimActor.gender}
            appearanceSeed={victimActor.appearanceSeed}
            faceMood="panic"
            animation={victimPose}
          />
        )}
      </group>
    </group>
  );
}

export function PhysicsEffectsLayer({
  actors,
  activeRejectFx = null,
  hasSeatedApplicant = false,
}: {
  actors: LaunchedActor[];
  activeRejectFx?: StageFxEvent | null;
  hasSeatedApplicant?: boolean;
}) {
  return (
    <group>
      <RejectContraptionsRig
        activeRejectFx={activeRejectFx}
        hasSeatedApplicant={hasSeatedApplicant}
      />
      {actors.map((actor) => (
        <EphemeralPhysicsActor key={actor.key} actor={actor} />
      ))}
    </group>
  );
}

// HIRED / ORDAL confetti burst (pooled instanced mesh, 35 max, zero setState in useFrame)
function HiredConfettiBurst({ fxId }: { fxId: string }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const startRef = useRef(0);
  const count = 35;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    startRef.current = Date.now();
  }, [fxId]);
  useFrame(() => {
    if (!meshRef.current) return;
    const elapsed = (Date.now() - startRef.current) / 1000;
    if (elapsed > 2.2) {
      meshRef.current.visible = false;
      return;
    }
    meshRef.current.visible = true;
    const cx = APPLICANT_CHAIR_POS[0];
    const cz = APPLICANT_CHAIR_POS[2];
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + i * 0.7;
      const rad = 0.3 + (elapsed * (1.5 + (i % 5) * 0.4));
      const y = 1.2 + Math.sin(elapsed * 2 + i) * 0.8 - elapsed * elapsed * 0.6;
      dummy.position.set(cx + Math.cos(ang) * rad * 0.6, Math.max(0.1, y), cz + Math.sin(ang) * rad * 0.4);
      dummy.rotation.set(elapsed * 6 + i, elapsed * 8, i);
      dummy.scale.setScalar(Math.max(0.01, 1 - elapsed * 0.3));
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={meshRef}
      args={[boxGeo(0.12, 0.02, 0.08), stdMat('#facc15', { roughness: 0.4, metalness: 0.3 }), count]}
      frustumCulled={false}
      visible={false}
    />
  );
}

export function HiredCelebrationLayer({ fxEvent }: { fxEvent: StageFxEvent | null }) {
  if (!fxEvent || (fxEvent.type !== 'hired' && fxEvent.type !== 'ordal')) return null;
  return <HiredConfettiBurst fxId={fxEvent.id} />;
}
