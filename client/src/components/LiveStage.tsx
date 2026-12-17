import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Physics } from '@react-three/rapier';
import { playSfx } from '../audio/sfxEngine';
import {
  BOUQUET_WAYPOINTS,
  BOUQUET_SALTO_POINT,
  BOUQUET_DESK_CORNER_POS,
  CAMERA_FOV,
  CAMERA_POS,
  CUBICLE_SEAT_OFFSET,
  CUBICLE_SLOTS,
  HRD_CHAR_POS,
  INTERN_SLOTS,
  TRAPDOOR_CENTER,
  type Vec3,
} from '../scene/layoutConstants';
import {
  CUBICLE_SEATED_YAW,
  INTERN_IDLE_YAW,
  OFFICE_WALK_SPEED,
  buildWalkToOfficePath,
  pathLength,
} from '../scene/walkPaths';
import { useGameStore } from '../store/gameStore';
import type {
  ApplicantGender,
  EjectedActorSnapshot,
  StageFxEvent,
} from '../types/game';
import { BlockyCharacter } from './BlockyCharacter';
import { LiveOverlay } from './LiveOverlay';
import { CameraRig, type ShakeSignal } from './scene/CameraRig';
import { ChaosEffectsLayer, sampleDiscoColor } from './scene/ChaosEffectsLayer';
import { FollowerRoamingController } from './scene/FollowerRoamingController';
import { HrdStation } from './scene/HrdStation';
import { OfficeEnvironment } from './scene/OfficeEnvironment';
import {
  OfficeRoamingController,
  type RoamingEmployeeTrip,
} from './scene/OfficeRoamingController';
import {
  PhysicsEffectsLayer,
  HiredCelebrationLayer,
  type LaunchedActor,
} from './scene/PhysicsEffectsLayer';
import { TrapdoorAndChair } from './scene/TrapdoorAndChair';
import { WaypointWalker } from './scene/WaypointWalker';
import { BouquetProp } from './scene/BouquetProp';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-zinc-950 p-6 text-center text-zinc-300">
          <p className="text-sm font-semibold text-rose-400">
            3D Stage gagal dimuat
          </p>
          <p className="mt-2 text-xs text-zinc-500">{this.state.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function getSlotOrigin(snapshot: EjectedActorSnapshot): [number, number, number] {
  if (
    snapshot.role === 'cubicle' &&
    snapshot.slotIndex !== undefined &&
    CUBICLE_SLOTS[snapshot.slotIndex]
  ) {
    const [x, y, z] = CUBICLE_SLOTS[snapshot.slotIndex];
    return [x, y + 0.55, z + 0.25];
  }
  if (
    snapshot.role === 'intern' &&
    snapshot.slotIndex !== undefined &&
    INTERN_SLOTS[snapshot.slotIndex]
  ) {
    const [x, y, z] = INTERN_SLOTS[snapshot.slotIndex];
    return [x, y + 0.55, z];
  }
  return [TRAPDOOR_CENTER[0], 0.9, TRAPDOOR_CENTER[2]];
}

interface WalkingEmployeeActor {
  walkKey: string;
  actorId: string;
  slotIndex: number;
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  role: 'cubicle' | 'intern';
  points: Vec3[];
  durationSec: number;
  finalYaw: number;
}

/**
 * FX point lights stay mounted permanently (intensity 0 when idle).
 * Mounting/unmounting lights changes the scene light count, which forces
 * Three.js to recompile every material's shader and causes a frame hitch.
 */
function FxPointLights({
  ordalActive,
  hrdRageActive,
}: {
  ordalActive: boolean;
  hrdRageActive: boolean;
}) {
  const ordalRef = useRef<THREE.PointLight>(null);
  const rageRef = useRef<THREE.PointLight>(null);

  useFrame((_, delta) => {
    const k = Math.min(1, delta * 12);
    if (ordalRef.current) {
      const target = ordalActive ? 14 : 0;
      ordalRef.current.intensity += (target - ordalRef.current.intensity) * k;
    }
    if (rageRef.current) {
      const target = hrdRageActive ? 14 : 0;
      rageRef.current.intensity += (target - rageRef.current.intensity) * k;
    }
  });

  return (
    <>
      <pointLight
        ref={ordalRef}
        position={[0, 4.5, 0]}
        color="#facc15"
        intensity={0}
        distance={18}
      />
      <pointLight
        ref={rageRef}
        position={[0, 3.2, -0.5]}
        color="#ef4444"
        intensity={0}
        distance={16}
      />
    </>
  );
}

const TMP_COLOR_A = new THREE.Color();
const TMP_COLOR_B = new THREE.Color();
const COLOR_BG_NORMAL = new THREE.Color('#0f172a');
const COLOR_BG_ORDAL = new THREE.Color('#fef3c7');
const COLOR_BG_RAGE = new THREE.Color('#450a0a');
const COLOR_BG_BLACKOUT = new THREE.Color('#02040a');
const COLOR_BG_DISCO_BASE = new THREE.Color('#160829');
const COLOR_WARM_AMBIENT = new THREE.Color('#cbd5e1');
const COLOR_HEMI_SKY_NORMAL = new THREE.Color('#dbeafe');
const COLOR_HEMI_SKY_ORDAL = new THREE.Color('#fef08a');
const COLOR_DIR_MAIN_NORMAL = new THREE.Color('#ffe8c8');
const COLOR_DIR_MAIN_ORDAL = new THREE.Color('#fde047');
const COLOR_DIR_FILL_NORMAL = new THREE.Color('#93c5fd');
const COLOR_DIR_FILL_RAGE = new THREE.Color('#f87171');
const COLOR_KEY_SPOT_NORMAL = new THREE.Color('#ffe4bf');
const COLOR_KEY_SPOT_ORDAL = new THREE.Color('#fde047');
const COLOR_RIM_INDIGO_NORMAL = new THREE.Color('#6366f1');
const COLOR_RIM_INDIGO_RAGE = new THREE.Color('#ef4444');
const COLOR_CEIL_WARM = new THREE.Color('#ffedd5');
const COLOR_GALLERY_GOLD = new THREE.Color('#fde68a');

function ScbdOfficeScene() {
  const currentApplicant = useGameStore((s) => s.currentApplicant);
  const seatedApplicantId = useGameStore((s) => s.seatedApplicantId);
  const activeTurn = useGameStore((s) => s.activeTurn);
  const dialogueBanner = useGameStore((s) => s.dialogueBanner);
  const hrdPatience = useGameStore((s) => s.hrdPatience);
  const cubicleEmployees = useGameStore((s) => s.cubicleEmployees);
  const internEmployees = useGameStore((s) => s.internEmployees);
  const commissioner = useGameStore((s) => s.commissioner);
  const activeSpill = useGameStore((s) => s.activeSpill);
  const lastFxEvent = useGameStore((s) => s.lastFxEvent);
  const stageCleanupNonce = useGameStore((s) => s.stageCleanupNonce);
  const hardClearNonce = useGameStore((s) => s.hardClearNonce);
  const activeChaosId = useGameStore(
    (s) => s.chaosVisual?.chaosId ?? s.activeChaos?.chaosId ?? null
  );
  const activeChaosType = useGameStore(
    (s) => s.chaosVisual?.type ?? s.activeChaos?.type ?? null
  );

  const bgColorRef = useRef<THREE.Color>(null);
  const ambientLightRef = useRef<THREE.AmbientLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const mainDirLightRef = useRef<THREE.DirectionalLight>(null);
  const fillDirLightRef = useRef<THREE.DirectionalLight>(null);
  const keySpotLightRef = useRef<THREE.SpotLight>(null);
  const rimBackLightRef = useRef<THREE.DirectionalLight>(null);
  const hallCeilLightRef = useRef<THREE.PointLight>(null);
  const galleryLightRef = useRef<THREE.PointLight>(null);
  const lastBlackoutShakeIdRef = useRef<string | null>(null);
  const keySpotTarget = useMemo(() => {
    const obj = new THREE.Object3D();
    obj.position.set(0, 0.78, 0.55);
    return obj;
  }, []);
  const rimBackTarget = useMemo(() => {
    const obj = new THREE.Object3D();
    obj.position.set(0, 1.0, 1.2);
    return obj;
  }, []);

  const [trapdoorOpen, setTrapdoorOpen] = useState(false);
  const [ejectPulse, setEjectPulse] = useState(false);
  const [crushPulse, setCrushPulse] = useState(false);
  const [activeRejectFx, setActiveRejectFx] = useState<StageFxEvent | null>(null);
  const [rejectHiddenApplicantId, setRejectHiddenApplicantId] = useState<string | null>(
    null
  );
  const [ordalActive, setOrdalActive] = useState(false);
  const [hrdRageActive, setHrdRageActive] = useState(false);
  const [buttonPressTick, setButtonPressTick] = useState(0);
  const [shakeSignal, setShakeSignal] = useState<ShakeSignal | null>(null);
  const [launchedActors, setLaunchedActors] = useState<LaunchedActor[]>([]);
  const [walkingEmployees, setWalkingEmployees] = useState<WalkingEmployeeActor[]>([]);
  const [roamingTrips, setRoamingTrips] = useState<RoamingEmployeeTrip[]>([]);

  const roamerLivePositionsRef = useRef<Map<string, Vec3>>(new Map());
  const walkerLivePositionsRef = useRef<Map<string, Vec3>>(new Map());
  const lastHandledFxIdRef = useRef<string | null>(null);
  const turnFxTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const ambientFxTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTurnFxTimers = () => {
    turnFxTimersRef.current.forEach(clearTimeout);
    turnFxTimersRef.current = [];
  };

  const clearAmbientFxTimers = () => {
    ambientFxTimersRef.current.forEach(clearTimeout);
    ambientFxTimersRef.current = [];
  };

  const scheduleTurnFxTimer = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    turnFxTimersRef.current.push(id);
  };

  const scheduleAmbientFxTimer = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    ambientFxTimersRef.current.push(id);
  };

  useEffect(() => {
    return () => {
      clearTurnFxTimers();
      clearAmbientFxTimers();
    };
  }, []);

  // Reset seluruh properti & timer sisa giliran sebelumnya setiap kali CLEANUP / Skip dipicu
  useEffect(() => {
    if (stageCleanupNonce === 0) return;
    clearTurnFxTimers();
    setTrapdoorOpen(false);
    setEjectPulse(false);
    setCrushPulse(false);
    setActiveRejectFx(null);
    setRejectHiddenApplicantId(null);
    setOrdalActive(false);
    setHrdRageActive(false);
  }, [stageCleanupNonce]);

  useEffect(() => {
    if (hardClearNonce === 0) return;
    clearAmbientFxTimers();
    setLaunchedActors([]);
    setWalkingEmployees([]);
    walkerLivePositionsRef.current.clear();
  }, [hardClearNonce]);

  useEffect(() => {
    if (!lastFxEvent || lastFxEvent.id === lastHandledFxIdRef.current) {
      return;
    }
    lastHandledFxIdRef.current = lastFxEvent.id;

    const spawnEphemeralActors = (items: LaunchedActor[], ttlMs = 2450) => {
      if (items.length === 0) return;
      const keys = new Set(items.map((item) => item.key));
      setLaunchedActors((prev) => [...prev, ...items]);
      scheduleAmbientFxTimer(() => {
        setLaunchedActors((prev) => prev.filter((item) => !keys.has(item.key)));
      }, ttlMs);
    };

    const resolveLiveActorOrigin = (
      snapshot: EjectedActorSnapshot
    ): [number, number, number] => {
      const roamPos = roamerLivePositionsRef.current.get(snapshot.id);
      if (roamPos) {
        return [roamPos[0], roamPos[1] + 0.55, roamPos[2]];
      }
      const walkPos = walkerLivePositionsRef.current.get(snapshot.id);
      if (walkPos) {
        return [walkPos[0], walkPos[1] + 0.55, walkPos[2]];
      }
      return getSlotOrigin(snapshot);
    };

    const spawnWalkingEmployee = (fxId: string, actor?: EjectedActorSnapshot) => {
      if (!actor || actor.slotIndex === undefined) return;
      const targetSlotIndex = actor.slotIndex;
      let targetPos: Vec3 | null = null;
      const role: 'cubicle' | 'intern' = actor.role === 'intern' ? 'intern' : 'cubicle';

      if (role === 'cubicle' && CUBICLE_SLOTS[targetSlotIndex]) {
        const [sx, sy, sz] = CUBICLE_SLOTS[targetSlotIndex];
        targetPos = [sx + CUBICLE_SEAT_OFFSET[0], sy, sz + CUBICLE_SEAT_OFFSET[2]];
      } else if (role === 'intern' && INTERN_SLOTS[targetSlotIndex]) {
        const [sx, sy, sz] = INTERN_SLOTS[targetSlotIndex];
        targetPos = [sx, sy, sz];
      }
      if (!targetPos) return;

      // If this slot was previously occupied by a roaming employee (12/12 random replacement),
      // clean up their roaming trip immediately so no replaced character remains in the hall.
      if (role === 'cubicle') {
        setRoamingTrips((prev) =>
          prev.filter((trip) => {
            if (trip.slotIndex === targetSlotIndex || trip.actorId === actor.id) {
              roamerLivePositionsRef.current.delete(trip.actorId);
              return false;
            }
            return true;
          })
        );
      }

      const points = buildWalkToOfficePath(targetPos, role);
      const durationSec = Math.max(1.6, pathLength(points) / OFFICE_WALK_SPEED);
      const walkKey = `${fxId}-${actor.id}`;
      const nextWalker: WalkingEmployeeActor = {
        walkKey,
        actorId: actor.id,
        slotIndex: targetSlotIndex,
        username: actor.username,
        shirtColor: actor.shirtColor,
        gender: actor.gender,
        appearanceSeed: actor.appearanceSeed,
        role,
        points,
        durationSec,
        finalYaw: role === 'cubicle' ? CUBICLE_SEATED_YAW : INTERN_IDLE_YAW,
      };

      setWalkingEmployees((prev) => [
        ...prev.filter(
          (item) =>
            item.actorId !== actor.id &&
            !(item.role === role && item.slotIndex === targetSlotIndex)
        ),
        nextWalker,
      ]);

      scheduleAmbientFxTimer(() => {
        setWalkingEmployees((prev) => prev.filter((item) => item.walkKey !== walkKey));
      }, durationSec * 1000);
    };

    const audioOn = useGameStore.getState().audioUnlocked;
    const hideCurrentSeatedDuringTest = () => {
      const seatedId = useGameStore.getState().currentApplicant?.id ?? null;
      if (seatedId) {
        setRejectHiddenApplicantId(seatedId);
        scheduleTurnFxTimer(() => {
          setRejectHiddenApplicantId((curr) => (curr === seatedId ? null : curr));
        }, 1850);
      }
    };

    switch (lastFxEvent.type) {
      case 'rejected_trapdoor': {
        hideCurrentSeatedDuringTest();
        setActiveRejectFx(lastFxEvent);
        void playSfx('buzzer_reject', audioOn);
        scheduleTurnFxTimer(() => void playSfx('trapdoor_fall', audioOn), 130);
        setTrapdoorOpen(true);
        setButtonPressTick((n) => n + 1);
        setShakeSignal({ id: lastFxEvent.id, intensity: 0.16 });
        scheduleTurnFxTimer(() => setTrapdoorOpen(false), 1650);
        break;
      }

      case 'rejected_eject': {
        hideCurrentSeatedDuringTest();
        setActiveRejectFx(lastFxEvent);
        void playSfx('buzzer_reject', audioOn);
        const fxId = lastFxEvent.id;
        // Anticipation chair squash (150ms) -> rocket blast SFX + shake!
        scheduleTurnFxTimer(() => {
          void playSfx('eject_boing', audioOn);
          setShakeSignal({ id: `${fxId}-blast`, intensity: 0.24 });
        }, 150);
        setEjectPulse(true);
        setButtonPressTick((n) => n + 1);
        scheduleTurnFxTimer(() => setEjectPulse(false), 820);
        break;
      }

      case 'rejected_giant_fist': {
        hideCurrentSeatedDuringTest();
        setActiveRejectFx(lastFxEvent);
        const fxId = lastFxEvent.id;
        // Pull-back anticipation (160ms) -> punch contact at ~250ms!
        scheduleTurnFxTimer(() => void playSfx('fist_punch', audioOn), 120);
        scheduleTurnFxTimer(() => {
          setShakeSignal({ id: `${fxId}-hit`, intensity: 0.38 });
        }, 250);
        setButtonPressTick((n) => n + 1);
        break;
      }

      case 'rejected_cv_crush': {
        hideCurrentSeatedDuringTest();
        setActiveRejectFx(lastFxEvent);
        setCrushPulse(true);
        setButtonPressTick((n) => n + 1);
        const fxId = lastFxEvent.id;
        // Overhead hover anticipation (180ms) -> easeInCubic slam at ~310ms!
        scheduleTurnFxTimer(() => void playSfx('anvil_crush', audioOn), 140);
        scheduleTurnFxTimer(() => {
          setShakeSignal({ id: `${fxId}-crush`, intensity: 0.42 });
        }, 310);
        scheduleTurnFxTimer(() => setCrushPulse(false), 380);
        break;
      }

      case 'rejected_crane_hook': {
        hideCurrentSeatedDuringTest();
        setActiveRejectFx(lastFxEvent);
        void playSfx('buzzer_reject', audioOn);
        scheduleTurnFxTimer(() => void playSfx('crane_winch', audioOn), 80);
        setButtonPressTick((n) => n + 1);
        const fxId = lastFxEvent.id;
        scheduleTurnFxTimer(() => {
          setShakeSignal({ id: `${fxId}-clamp`, intensity: 0.14 });
        }, 340);
        break;
      }

      case 'rejected_tornado_spin': {
        hideCurrentSeatedDuringTest();
        setActiveRejectFx(lastFxEvent);
        void playSfx('tornado_whoosh', audioOn);
        setButtonPressTick((n) => n + 1);
        setShakeSignal({ id: lastFxEvent.id, intensity: 0.22 });
        break;
      }

      case 'rejected_ufo_abduct': {
        hideCurrentSeatedDuringTest();
        setActiveRejectFx(lastFxEvent);
        void playSfx('ufo_warble', audioOn);
        setButtonPressTick((n) => n + 1);
        const fxId = lastFxEvent.id;
        scheduleTurnFxTimer(() => {
          setShakeSignal({ id: `${fxId}-beam`, intensity: 0.12 });
        }, 220);
        break;
      }

      case 'rejected_bowling_strike': {
        hideCurrentSeatedDuringTest();
        setActiveRejectFx(lastFxEvent);
        void playSfx('bowling_roll', audioOn);
        setButtonPressTick((n) => n + 1);
        const fxId = lastFxEvent.id;
        scheduleTurnFxTimer(() => {
          void playSfx('bowling_crash', audioOn);
          setShakeSignal({ id: `${fxId}-strike`, intensity: 0.4 });
        }, 520);
        break;
      }

      case 'hired':
      case 'magang_unpaid': {
        void playSfx('stamp_hired', audioOn);
        setButtonPressTick((n) => n + 1);
        spawnWalkingEmployee(lastFxEvent.id, lastFxEvent.actor);
        break;
      }

      case 'ordal': {
        void playSfx('ordal_fanfare', audioOn);
        setOrdalActive(true);
        setButtonPressTick((n) => n + 1);
        spawnWalkingEmployee(lastFxEvent.id, lastFxEvent.actor);
        scheduleTurnFxTimer(() => setOrdalActive(false), 2050);
        break;
      }

      case 'spill_aib': {
        void playSfx('buzzer_reject', audioOn);
        scheduleTurnFxTimer(() => void playSfx('eject_boing', audioOn), 140);
        setShakeSignal({ id: lastFxEvent.id, intensity: 0.24 });
        if (!lastFxEvent.nonBlocking) {
          setButtonPressTick((n) => n + 1);
        } else {
          // Efek latar ringan tanpa memotong dialog TTS atau menggeser kamera interview aktif
          void playSfx('eject_boing', audioOn);
        }
        const ejectedList = lastFxEvent.ejectedActors ?? [];
        // Sample exact live world position BEFORE clearing roamers/walkers so roaming staff
        // launch directly from where they are standing (Pantry, Copier, Archive, or Aisle).
        const actors = ejectedList.map((snap, idx) => ({
          key: `${lastFxEvent.id}-spill-${idx}`,
          username: snap.username,
          shirtColor: snap.shirtColor,
          gender: snap.gender,
          appearanceSeed: snap.appearanceSeed,
          position: resolveLiveActorOrigin(snap),
          impulse: [
            (snap.slotIndex ?? 0) % 2 === 0 ? -10.5 : 10.5,
            13.5,
            randRange(5, 8.5),
          ] as [number, number, number],
          torque: [randRange(-9, 9), randRange(-9, 9), randRange(-9, 9)] as [
            number,
            number,
            number,
          ],
          hasLanyard: snap.role === 'cubicle',
        }));
        if (ejectedList.length > 0) {
          const firedIds = new Set(ejectedList.map((e) => e.id));
          firedIds.forEach((id) => {
            roamerLivePositionsRef.current.delete(id);
            walkerLivePositionsRef.current.delete(id);
          });
          setWalkingEmployees((prev) => prev.filter((w) => !firedIds.has(w.actorId)));
          setRoamingTrips((prev) => prev.filter((r) => !firedIds.has(r.actorId)));
        }
        spawnEphemeralActors(actors);
        break;
      }

      case 'phk_massal': {
        void playSfx('phk_siren', audioOn);
        setShakeSignal({ id: lastFxEvent.id, intensity: 0.45 });
        setButtonPressTick((n) => n + 1);
        const actors = (lastFxEvent.ejectedActors ?? []).map((snap, idx) => ({
          key: `${lastFxEvent.id}-phk-${idx}`,
          username: snap.username,
          shirtColor: snap.shirtColor,
          gender: snap.gender,
          appearanceSeed: snap.appearanceSeed,
          position: resolveLiveActorOrigin(snap),
          impulse: [
            randRange(-11.5, 11.5),
            randRange(12, 17.5),
            randRange(4.5, 10.5),
          ] as [number, number, number],
          torque: [randRange(-10, 10), randRange(-10, 10), randRange(-10, 10)] as [
            number,
            number,
            number,
          ],
          hasLanyard: snap.role === 'cubicle',
          hasBroom: snap.role === 'intern',
        }));
        roamerLivePositionsRef.current.clear();
        walkerLivePositionsRef.current.clear();
        setWalkingEmployees([]);
        setRoamingTrips([]);
        spawnEphemeralActors(actors);
        break;
      }

      case 'hrd_rage': {
        void playSfx('phk_siren', audioOn);
        setHrdRageActive(true);
        setShakeSignal({ id: lastFxEvent.id, intensity: 0.42 });
        setButtonPressTick((n) => n + 1);
        scheduleTurnFxTimer(() => setHrdRageActive(false), 1250);
        break;
      }
    }
  }, [lastFxEvent]);

  // Saat spill_aib dimulai, pastikan staf korban langsung berada di kursi kubikelnya
  // (bukan sedang roaming di pantry/fotokopi) agar kamera yang fokus ke kubikel melihat korban duduk jelas.
  useEffect(() => {
    if (!activeSpill || activeSpill.isKarmaSelfEject) return;
    const targetId = activeSpill.victimActor.id;
    roamerLivePositionsRef.current.delete(targetId);
    walkerLivePositionsRef.current.delete(targetId);
    setRoamingTrips((prev) =>
      prev.some((r) => r.actorId === targetId)
        ? prev.filter((r) => r.actorId !== targetId)
        : prev
    );
    setWalkingEmployees((prev) =>
      prev.some((w) => w.actorId === targetId)
        ? prev.filter((w) => w.actorId !== targetId)
        : prev
    );
  }, [activeSpill]);

  // Reconcile roaming & walking employees against authoritative `cubicleEmployees`
  // (declared AFTER `useEffect([lastFxEvent])` so physics launch origins read live positions first).
  useEffect(() => {
    setRoamingTrips((prev) => {
      if (prev.length === 0) return prev;
      const valid = prev.filter(
        (trip) => cubicleEmployees[trip.slotIndex]?.id === trip.actorId
      );
      if (valid.length === prev.length) return prev;
      const validIds = new Set(valid.map((t) => t.actorId));
      for (const key of roamerLivePositionsRef.current.keys()) {
        if (!validIds.has(key)) {
          roamerLivePositionsRef.current.delete(key);
        }
      }
      return valid;
    });
  }, [cubicleEmployees]);

  const walkingActorIds = useMemo(
    () => walkingEmployees.map((w) => w.actorId),
    [walkingEmployees]
  );

  const roamingActorIds = useMemo(
    () => roamingTrips.map((r) => r.actorId),
    [roamingTrips]
  );

  // Activate golden Ordal lighting & smiling Bu HRD (`hrd_ordal`) both while Ibu HRD
  // speaks to the Ordal VIP in `CLOSEUP_HRD` AND during the `ordal` outcome walk-in!
  const isOrdalHrdSpeaking =
    (activeTurn?.giftAction === 'ORDAL' || currentApplicant?.giftAction === 'ORDAL') &&
    dialogueBanner?.speaker === 'HRD';
  const showOrdalGold = ordalActive || isOrdalHrdSpeaking;

  // Trigger camera shake right when Bu HRD slams the desk (+170ms) during BLACKOUT_SLAM
  useEffect(() => {
    if (
      !activeChaosId ||
      activeChaosType !== 'BLACKOUT_SLAM' ||
      lastBlackoutShakeIdRef.current === activeChaosId
    ) {
      return;
    }
    lastBlackoutShakeIdRef.current = activeChaosId;
    const timerId = setTimeout(() => {
      setShakeSignal({ id: `${activeChaosId}-slam`, intensity: 0.44 });
      setButtonPressTick((n) => n + 1);
    }, 170);
    return () => clearTimeout(timerId);
  }, [activeChaosId, activeChaosType]);

  // Smooth per-frame lighting controller for DISCO_PULANG & BLACKOUT_SLAM (zero setState in useFrame)
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    const store = useGameStore.getState();
    const cv = store.chaosVisual;
    const ac = store.activeChaos;
    const chaosType = cv?.type ?? ac?.type ?? null;
    const startedAtMs = cv?.startedAtMs ?? ac?.startedAt ?? 0;
    const elapsedMs = chaosType ? Math.max(0, Date.now() - startedAtMs) : 0;

    const isDisco = chaosType === 'DISCO_PULANG';
    const isBlackout = chaosType === 'BLACKOUT_SLAM' && elapsedMs < 2500;
    const k = Math.min(1, dt * (isBlackout ? 22 : 11));

    if (isBlackout) {
      // Room power cuts out drastically (~2.5s); emergency red & laptop lights stay lit via ChaosEffectsLayer
      if (bgColorRef.current) {
        bgColorRef.current.lerp(COLOR_BG_BLACKOUT, k);
      }
      if (ambientLightRef.current) {
        ambientLightRef.current.intensity +=
          (0.06 - ambientLightRef.current.intensity) * k;
        ambientLightRef.current.color.lerp(COLOR_DIR_FILL_NORMAL, k);
      }
      if (hemiLightRef.current) {
        hemiLightRef.current.intensity +=
          (0.08 - hemiLightRef.current.intensity) * k;
      }
      if (mainDirLightRef.current) {
        mainDirLightRef.current.intensity +=
          (0.06 - mainDirLightRef.current.intensity) * k;
      }
      if (fillDirLightRef.current) {
        fillDirLightRef.current.intensity +=
          (0.06 - fillDirLightRef.current.intensity) * k;
      }
      if (keySpotLightRef.current) {
        keySpotLightRef.current.intensity +=
          (0.6 - keySpotLightRef.current.intensity) * k;
      }
      if (rimBackLightRef.current) {
        rimBackLightRef.current.intensity +=
          (0.28 - rimBackLightRef.current.intensity) * k;
      }
      if (hallCeilLightRef.current) {
        hallCeilLightRef.current.intensity +=
          (0.04 - hallCeilLightRef.current.intensity) * k;
      }
      if (galleryLightRef.current) {
        galleryLightRef.current.intensity +=
          (0.05 - galleryLightRef.current.intensity) * k;
      }
      return;
    }

    if (isDisco) {
      sampleDiscoColor(t, 0, TMP_COLOR_A);
      sampleDiscoColor(t, 2, TMP_COLOR_B);

      if (bgColorRef.current) {
        bgColorRef.current.copy(COLOR_BG_DISCO_BASE).lerp(TMP_COLOR_A, 0.22);
      }
      if (ambientLightRef.current) {
        ambientLightRef.current.intensity +=
          (0.45 - ambientLightRef.current.intensity) * k;
        ambientLightRef.current.color.copy(TMP_COLOR_A);
      }
      if (hemiLightRef.current) {
        hemiLightRef.current.intensity +=
          (0.85 - hemiLightRef.current.intensity) * k;
        hemiLightRef.current.color.copy(TMP_COLOR_B);
      }
      if (mainDirLightRef.current) {
        mainDirLightRef.current.intensity +=
          (1.45 - mainDirLightRef.current.intensity) * k;
        mainDirLightRef.current.color.copy(TMP_COLOR_A);
      }
      if (fillDirLightRef.current) {
        fillDirLightRef.current.intensity +=
          (0.95 - fillDirLightRef.current.intensity) * k;
        fillDirLightRef.current.color.copy(TMP_COLOR_B);
      }
      if (keySpotLightRef.current) {
        keySpotLightRef.current.intensity +=
          (22 - keySpotLightRef.current.intensity) * k;
        keySpotLightRef.current.color.copy(TMP_COLOR_A);
      }
      if (rimBackLightRef.current) {
        rimBackLightRef.current.intensity +=
          (1.85 - rimBackLightRef.current.intensity) * k;
        rimBackLightRef.current.color.copy(TMP_COLOR_B);
      }
      if (hallCeilLightRef.current) {
        hallCeilLightRef.current.intensity +=
          (2.6 - hallCeilLightRef.current.intensity) * k;
        hallCeilLightRef.current.color.copy(TMP_COLOR_B);
      }
      if (galleryLightRef.current) {
        galleryLightRef.current.intensity +=
          (2.4 - galleryLightRef.current.intensity) * k;
        galleryLightRef.current.color.copy(TMP_COLOR_A);
      }
      return;
    }

    // Normal / Ordal / Rage office lighting restoration (including instant snap back at 2.5s after blackout!)
    const snapK = chaosType === 'BLACKOUT_SLAM' ? Math.min(1, dt * 24) : k;
    const targetBg = showOrdalGold
      ? COLOR_BG_ORDAL
      : hrdRageActive
        ? COLOR_BG_RAGE
        : COLOR_BG_NORMAL;
    if (bgColorRef.current) {
      bgColorRef.current.lerp(targetBg, snapK);
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity +=
        (0.28 - ambientLightRef.current.intensity) * snapK;
      ambientLightRef.current.color.lerp(COLOR_WARM_AMBIENT, snapK);
    }
    if (hemiLightRef.current) {
      const targetHemi = showOrdalGold ? 0.72 : 0.38;
      hemiLightRef.current.intensity +=
        (targetHemi - hemiLightRef.current.intensity) * snapK;
      hemiLightRef.current.color.lerp(
        showOrdalGold ? COLOR_HEMI_SKY_ORDAL : COLOR_HEMI_SKY_NORMAL,
        snapK
      );
    }
    if (mainDirLightRef.current) {
      const targetMain = showOrdalGold ? 1.05 : 0.62;
      mainDirLightRef.current.intensity +=
        (targetMain - mainDirLightRef.current.intensity) * snapK;
      mainDirLightRef.current.color.lerp(
        showOrdalGold ? COLOR_DIR_MAIN_ORDAL : COLOR_DIR_MAIN_NORMAL,
        snapK
      );
    }
    if (fillDirLightRef.current) {
      fillDirLightRef.current.intensity +=
        (0.42 - fillDirLightRef.current.intensity) * snapK;
      fillDirLightRef.current.color.lerp(
        hrdRageActive ? COLOR_DIR_FILL_RAGE : COLOR_DIR_FILL_NORMAL,
        snapK
      );
    }
    if (keySpotLightRef.current) {
      const targetSpot = showOrdalGold ? 24 : 18.5;
      keySpotLightRef.current.intensity +=
        (targetSpot - keySpotLightRef.current.intensity) * snapK;
      keySpotLightRef.current.color.lerp(
        showOrdalGold ? COLOR_KEY_SPOT_ORDAL : COLOR_KEY_SPOT_NORMAL,
        snapK
      );
    }
    if (rimBackLightRef.current) {
      const targetRim = hrdRageActive ? 1.75 : 1.45;
      rimBackLightRef.current.intensity +=
        (targetRim - rimBackLightRef.current.intensity) * snapK;
      rimBackLightRef.current.color.lerp(
        hrdRageActive ? COLOR_RIM_INDIGO_RAGE : COLOR_RIM_INDIGO_NORMAL,
        snapK
      );
    }
    if (hallCeilLightRef.current) {
      hallCeilLightRef.current.intensity +=
        (1.85 - hallCeilLightRef.current.intensity) * snapK;
      hallCeilLightRef.current.color.lerp(COLOR_CEIL_WARM, snapK);
    }
    if (galleryLightRef.current) {
      galleryLightRef.current.intensity +=
        (2.1 - galleryLightRef.current.intensity) * snapK;
      galleryLightRef.current.color.lerp(COLOR_GALLERY_GOLD, snapK);
    }
  });

  return (
    <>
      <color ref={bgColorRef} attach="background" args={['#090e1a']} />

      {/* Cinematic 3-point SCBD night corporate lighting: low ambient + warm stage key spotlight + cool blue/indigo window rim backlight */}
      <primitive object={keySpotTarget} />
      <primitive object={rimBackTarget} />
      <ambientLight ref={ambientLightRef} intensity={0.28} color="#cbd5e1" />
      <hemisphereLight
        ref={hemiLightRef}
        args={['#dbeafe', '#1e293b', 0.38]}
      />
      <spotLight
        ref={keySpotLightRef}
        position={[2.2, 6.9, 4.3]}
        target={keySpotTarget}
        angle={0.58}
        penumbra={0.78}
        intensity={18.5}
        distance={19}
        decay={1}
        color="#ffe4bf"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={3.5}
      />
      <directionalLight
        ref={rimBackLightRef}
        position={[0, 5.2, -11.5]}
        target={rimBackTarget}
        intensity={1.45}
        color="#6366f1"
      />
      <directionalLight
        ref={mainDirLightRef}
        position={[5.5, 10.5, 8.5]}
        intensity={0.62}
        color="#ffe8c8"
      />
      <directionalLight
        ref={fillDirLightRef}
        position={[-6.5, 7.5, 3.5]}
        intensity={0.42}
        color="#93c5fd"
      />
      {/* Permanent open-plan hall ceiling light + back feature-wall gallery light */}
      <pointLight
        ref={hallCeilLightRef}
        position={[0, 5.4, -5.8]}
        color="#ffedd5"
        intensity={1.85}
        distance={15}
        decay={1.2}
      />
      <pointLight
        ref={galleryLightRef}
        position={[0, 3.4, -8.5]}
        color="#fde68a"
        intensity={2.1}
        distance={9.5}
        decay={1.2}
      />
      <FxPointLights ordalActive={showOrdalGold} hrdRageActive={hrdRageActive} />
      <ChaosEffectsLayer />

      <CameraRig shakeSignal={shakeSignal} />

      <Physics gravity={[0, -22, 0]}>
        <OfficeEnvironment
          cubicleEmployees={cubicleEmployees}
          internEmployees={internEmployees}
          commissioner={commissioner}
          walkingActorIds={walkingActorIds}
          roamingActorIds={roamingActorIds}
          fxType={lastFxEvent?.type ?? null}
          fxId={lastFxEvent?.id ?? null}
        />

        <OfficeRoamingController
          cubicleEmployees={cubicleEmployees}
          walkingActorIds={walkingActorIds}
          roamingTrips={roamingTrips}
          setRoamingTrips={setRoamingTrips}
          roamerLivePositionsRef={roamerLivePositionsRef}
        />

        <FollowerRoamingController />

        <HrdStation
          hrdPatience={hrdPatience}
          ordalActive={showOrdalGold}
          hrdRageActive={hrdRageActive}
          buttonPressTick={buttonPressTick}
          fxType={lastFxEvent?.type ?? null}
          fxId={lastFxEvent?.id ?? null}
        />

        <TrapdoorAndChair
          trapdoorOpen={trapdoorOpen}
          ejectPulse={ejectPulse}
          crushPulse={crushPulse}
          hideSeatedApplicant={Boolean(
            currentApplicant && rejectHiddenApplicantId === currentApplicant.id
          )}
          currentApplicant={currentApplicant}
        />

        {/* Independent WALKING_TO_OFFICE actors heading deep into the cubicle hall / intern corner */}
        {walkingEmployees.map((walker) => (
          <WaypointWalker
            key={walker.walkKey}
            points={walker.points}
            durationSec={walker.durationSec}
            finalYaw={walker.finalYaw}
            actorId={walker.actorId}
            livePositionsRef={walkerLivePositionsRef}
          >
            <BlockyCharacter
              scale={walker.role === 'cubicle' ? 0.82 : 0.85}
              shirtColor={walker.shirtColor}
              username={walker.username}
              gender={walker.gender}
              appearanceSeed={walker.appearanceSeed}
              faceMood="happy"
              animation="walk"
              hasLanyard={walker.role === 'cubicle'}
              hasBroom={walker.role === 'intern'}
              happyWalk
            />
          </WaypointWalker>
        ))}

        <PhysicsEffectsLayer
          actors={launchedActors}
          activeRejectFx={activeRejectFx}
          hasSeatedApplicant={Boolean(
            currentApplicant &&
              seatedApplicantId === currentApplicant.id &&
              rejectHiddenApplicantId !== currentApplicant.id
          )}
        />
        <HiredCelebrationLayer fxEvent={lastFxEvent} />
      </Physics>
    </>
  );
}

export function LiveStage() {
  return (
    <div className="stage-9-16 relative overflow-hidden bg-[#0e1018] shadow-2xl ring-1 ring-white/10">
      <CanvasErrorBoundary>
        <Canvas
          dpr={[1, 1.5]}
          shadows="soft"
          camera={{ position: CAMERA_POS, fov: CAMERA_FOV }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
        >
          <Suspense fallback={null}>
            <ScbdOfficeScene />
          </Suspense>
        </Canvas>
      </CanvasErrorBoundary>

      <LiveOverlay />
    </div>
  );
}
