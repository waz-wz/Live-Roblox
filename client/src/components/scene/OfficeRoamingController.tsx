import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import {
  CUBICLE_SEATED_YAW,
  ROAM_WALK_SPEED,
  STATIC_ROAMING_POIS,
  buildColleagueVisitPoi,
  buildRoamingPathsForSlot,
  pathLength,
  type RoamingPoi,
  type RoamingPoiCategory,
  type Vec3,
} from '../../scene/walkPaths';
import type { ApplicantGender, EmployeeSlot } from '../../types/game';
import { BlockyCharacter } from '../BlockyCharacter';

export interface RoamingEmployeeTrip {
  roamKey: string;
  actorId: string;
  slotIndex: number;
  username: string;
  shirtColor: string;
  gender: ApplicantGender;
  appearanceSeed: string;
  poiId: string;
  poiCategory: RoamingPoiCategory;
  outbound: Vec3[];
  inbound: Vec3[];
  poiPos: Vec3;
  lookYaw: number;
  outboundSec: number;
  dwellSec: number;
  inboundSec: number;
}

interface OfficeRoamingControllerProps {
  cubicleEmployees: (EmployeeSlot | null)[];
  walkingActorIds: string[];
  roamingTrips: RoamingEmployeeTrip[];
  setRoamingTrips: Dispatch<SetStateAction<RoamingEmployeeTrip[]>>;
  roamerLivePositionsRef: MutableRefObject<Map<string, Vec3>>;
}

const MIN_DISPATCH_INTERVAL_SEC = 5.0;
const MAX_DISPATCH_INTERVAL_SEC = 10.0;
const MIN_SEATED_WARMUP_SEC = 4.0;
const POST_ROAM_COOLDOWN_SEC = 6.5;
const HARD_MAX_ROAMERS = 3;

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

interface PolylineMetrics {
  cum: number[];
  total: number;
}

function buildPolylineMetrics(points: Vec3[]): PolylineMetrics {
  const cum = [0];
  for (let i = 1; i < points.length; i += 1) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][2] - points[i - 1][2];
    cum.push(cum[i - 1] + Math.hypot(dx, dz));
  }
  return { cum, total: cum[cum.length - 1] ?? 0 };
}

function samplePolyline(
  points: Vec3[],
  metrics: PolylineMetrics,
  u: number
): { x: number; y: number; z: number; yaw: number } {
  const clampedU = Math.max(0, Math.min(1, u));
  const s = clampedU * metrics.total;
  let seg = 0;
  while (seg < points.length - 2 && metrics.cum[seg + 1] < s) {
    seg += 1;
  }
  const a = points[seg];
  const b = points[Math.min(seg + 1, points.length - 1)];
  const segLen = (metrics.cum[seg + 1] ?? 0) - metrics.cum[seg] || 1;
  const k = Math.max(0, Math.min(1, (s - metrics.cum[seg]) / segLen));

  const x = a[0] + (b[0] - a[0]) * k;
  const y = a[1] + (b[1] - a[1]) * k;
  const z = a[2] + (b[2] - a[2]) * k;
  const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
  return { x, y, z, yaw };
}

function RoamingActorNode({
  trip,
  livePositionsRef,
  onComplete,
}: {
  trip: RoamingEmployeeTrip;
  livePositionsRef: MutableRefObject<Map<string, Vec3>>;
  onComplete: (roamKey: string, actorId: string) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const elapsedRef = useRef(0);
  const yawRef = useRef<number | null>(null);
  const finishedRef = useRef(false);
  const phaseRef = useRef<'outbound' | 'dwell' | 'inbound'>('outbound');
  const [isDwelling, setIsDwelling] = useState(false);

  const outboundMetrics = useMemo(() => buildPolylineMetrics(trip.outbound), [trip.outbound]);
  const inboundMetrics = useMemo(() => buildPolylineMetrics(trip.inbound), [trip.inbound]);
  const totalSec = trip.outboundSec + trip.dwellSec + trip.inboundSec;

  useEffect(() => {
    livePositionsRef.current.set(trip.actorId, trip.outbound[0]);
  }, [livePositionsRef, trip.actorId, trip.outbound]);

  useFrame((_, delta) => {
    const g = groupRef.current;
    if (!g || finishedRef.current) return;

    const dt = Math.min(delta, 0.1);
    elapsedRef.current += dt;
    const elapsed = elapsedRef.current;

    let px: number;
    let py: number;
    let pz: number;
    let targetYaw: number;

    if (elapsed < trip.outboundSec) {
      if (phaseRef.current !== 'outbound') {
        phaseRef.current = 'outbound';
        setIsDwelling(false);
      }
      const u = trip.outboundSec > 0 ? elapsed / trip.outboundSec : 1;
      const sample = samplePolyline(trip.outbound, outboundMetrics, u);
      px = sample.x;
      py = sample.y;
      pz = sample.z;
      targetYaw = sample.yaw;
    } else if (elapsed < trip.outboundSec + trip.dwellSec) {
      if (phaseRef.current !== 'dwell') {
        phaseRef.current = 'dwell';
        setIsDwelling(true);
      }
      const dwellT = elapsed - trip.outboundSec;
      px = trip.poiPos[0];
      py = trip.poiPos[1];
      pz = trip.poiPos[2];
      // Busy office glancing left & right at the coffee machine / copier / binders / colleague
      targetYaw = trip.lookYaw + Math.sin(dwellT * 2.2) * 0.34;
    } else if (elapsed < totalSec) {
      if (phaseRef.current !== 'inbound') {
        phaseRef.current = 'inbound';
        setIsDwelling(false);
      }
      const inT = elapsed - trip.outboundSec - trip.dwellSec;
      const u = trip.inboundSec > 0 ? inT / trip.inboundSec : 1;
      const sample = samplePolyline(trip.inbound, inboundMetrics, u);
      px = sample.x;
      py = sample.y;
      pz = sample.z;
      targetYaw = u > 0.94 ? CUBICLE_SEATED_YAW : sample.yaw;
    } else {
      finishedRef.current = true;
      const endPt = trip.inbound[trip.inbound.length - 1] ?? trip.outbound[0];
      livePositionsRef.current.delete(trip.actorId);
      g.position.set(endPt[0], endPt[1], endPt[2]);
      onComplete(trip.roamKey, trip.actorId);
      return;
    }

    g.position.set(px, py, pz);
    livePositionsRef.current.set(trip.actorId, [px, py, pz]);

    if (yawRef.current === null) {
      yawRef.current = targetYaw;
    } else {
      yawRef.current += shortestAngleDelta(yawRef.current, targetYaw) * Math.min(1, dt * 10);
    }
    g.rotation.y = yawRef.current;
  });

  return (
    <group ref={groupRef} position={trip.outbound[0]}>
      <BlockyCharacter
        scale={0.8}
        shirtColor={trip.shirtColor}
        username={trip.username}
        gender={trip.gender}
        appearanceSeed={trip.appearanceSeed}
        faceMood={isDwelling ? 'working' : 'happy'}
        animation={isDwelling ? 'idle' : 'walk'}
        hasLanyard
      />
    </group>
  );
}

/**
 * Pure client-side ambient AI controller:
 * - Runs lightweight timer checks inside `useFrame` (zero per-frame setState).
 * - Caps concurrent roamers at max 2–3 employees while the rest stay seated typing.
 * - Every 5–10s picks 1 settled employee to walk safely along cubicle aisles to a POI
 *   (Pantry Kopi, Mesin Fotokopi/Printer, Rak Arsip, or Lorong Tengah/Kubikel lain),
 *   pause 3–5s looking busy, and return to their own desk.
 */
export function OfficeRoamingController({
  cubicleEmployees,
  walkingActorIds,
  roamingTrips,
  setRoamingTrips,
  roamerLivePositionsRef,
}: OfficeRoamingControllerProps) {
  const nextDispatchAtRef = useRef<number>(randRange(5.0, 8.0));
  const seatedSinceByActorRef = useRef<Map<string, number>>(new Map());
  const cooldownUntilByActorRef = useRef<Map<string, number>>(new Map());
  const clockSecRef = useRef<number>(0);
  const lastPickedCategoryRef = useRef<RoamingPoiCategory | null>(null);
  const tripSeqRef = useRef<number>(0);

  // Latest props in refs so `useFrame` never triggers re-subscriptions or stale closures
  const latestRef = useRef({
    cubicleEmployees,
    walkingActorIds,
    roamingTrips,
  });
  latestRef.current = {
    cubicleEmployees,
    walkingActorIds,
    roamingTrips,
  };

  const handleTripComplete = useCallback(
    (roamKey: string, actorId: string) => {
      roamerLivePositionsRef.current.delete(actorId);
      cooldownUntilByActorRef.current.set(
        actorId,
        clockSecRef.current + POST_ROAM_COOLDOWN_SEC
      );
      setRoamingTrips((prev) => prev.filter((item) => item.roamKey !== roamKey));
    },
    [roamerLivePositionsRef, setRoamingTrips]
  );

  useFrame((state) => {
    const nowSec = state.clock.elapsedTime;
    clockSecRef.current = nowSec;

    const {
      cubicleEmployees: slots,
      walkingActorIds: walkingIds,
      roamingTrips: activeTrips,
    } = latestRef.current;

    // Track when each employee actually finishes walking in and settles into their seat
    const presentIds = new Set<string>();
    for (let i = 0; i < slots.length; i += 1) {
      const emp = slots[i];
      if (!emp) continue;
      presentIds.add(emp.id);
      if (!walkingIds.includes(emp.id) && !seatedSinceByActorRef.current.has(emp.id)) {
        seatedSinceByActorRef.current.set(emp.id, nowSec);
      }
    }

    // Prune tracking maps when employees are fired or replaced
    if (seatedSinceByActorRef.current.size > presentIds.size) {
      for (const trackedId of seatedSinceByActorRef.current.keys()) {
        if (!presentIds.has(trackedId)) {
          seatedSinceByActorRef.current.delete(trackedId);
          cooldownUntilByActorRef.current.delete(trackedId);
        }
      }
    }

    if (nowSec < nextDispatchAtRef.current) {
      return;
    }
    nextDispatchAtRef.current =
      nowSec + randRange(MIN_DISPATCH_INTERVAL_SEC, MAX_DISPATCH_INTERVAL_SEC);

    // Count settled staff (excluding brand-new arrivals still walking in)
    const activeRoamerIds = new Set(activeTrips.map((r) => r.actorId));
    const settledSlots: { slotIndex: number; employee: EmployeeSlot }[] = [];
    for (let idx = 0; idx < slots.length; idx += 1) {
      const emp = slots[idx];
      if (!emp || walkingIds.includes(emp.id)) continue;
      settledSlots.push({ slotIndex: idx, employee: emp });
    }

    if (settledSlots.length === 0) {
      return;
    }

    // Max 2–3 concurrent roamers (scales smoothly so most staff always remain seated typing)
    const dynamicCap =
      settledSlots.length <= 2
        ? 1
        : settledSlots.length <= 6
          ? 2
          : HARD_MAX_ROAMERS;

    if (activeTrips.length >= dynamicCap) {
      return;
    }

    // Filter eligible seated employees (settled >= 4s, not currently roaming)
    const warmedCandidates = settledSlots.filter(({ employee }) => {
      if (activeRoamerIds.has(employee.id)) return false;
      const seatedSince = seatedSinceByActorRef.current.get(employee.id) ?? nowSec;
      return nowSec - seatedSince >= MIN_SEATED_WARMUP_SEC;
    });

    if (warmedCandidates.length === 0) {
      return;
    }

    const restedCandidates = warmedCandidates.filter(({ employee }) => {
      const cooldownUntil = cooldownUntilByActorRef.current.get(employee.id) ?? 0;
      return nowSec >= cooldownUntil;
    });
    const candidatePool =
      restedCandidates.length > 0 ? restedCandidates : warmedCandidates;

    const picked =
      candidatePool[Math.floor(Math.random() * candidatePool.length)];
    if (!picked) return;

    // Build available POIs across the 4 office activity zones, avoiding already-occupied POIs
    const occupiedPoiIds = new Set(activeTrips.map((t) => t.poiId));
    const dynamicColleaguePois: RoamingPoi[] = [];
    for (const other of settledSlots) {
      if (
        other.slotIndex !== picked.slotIndex &&
        !activeRoamerIds.has(other.employee.id)
      ) {
        const visitPoi = buildColleagueVisitPoi(other.slotIndex);
        if (visitPoi) dynamicColleaguePois.push(visitPoi);
      }
    }

    const availablePois = [...STATIC_ROAMING_POIS, ...dynamicColleaguePois].filter(
      (poi) => !occupiedPoiIds.has(poi.id)
    );
    if (availablePois.length === 0) return;

    // Balance selection across categories (pantry, copier, archive, aisle_visit)
    const categories = Array.from(new Set(availablePois.map((p) => p.category)));
    const preferredCategories = categories.filter(
      (cat) => cat !== lastPickedCategoryRef.current
    );
    const chosenCategoryPool =
      preferredCategories.length > 0 ? preferredCategories : categories;
    const chosenCategory =
      chosenCategoryPool[Math.floor(Math.random() * chosenCategoryPool.length)];
    lastPickedCategoryRef.current = chosenCategory;

    const categoryPois = availablePois.filter((p) => p.category === chosenCategory);
    const chosenPoi =
      categoryPois[Math.floor(Math.random() * categoryPois.length)] ?? availablePois[0];

    const { outbound, inbound } = buildRoamingPathsForSlot(picked.slotIndex, chosenPoi);
    const outboundSec = Math.max(1.25, pathLength(outbound) / ROAM_WALK_SPEED);
    const dwellSec = randRange(3.0, 5.0);
    const inboundSec = Math.max(1.25, pathLength(inbound) / ROAM_WALK_SPEED);

    tripSeqRef.current += 1;
    const nextTrip: RoamingEmployeeTrip = {
      roamKey: `roam-${tripSeqRef.current}-${picked.employee.id}`,
      actorId: picked.employee.id,
      slotIndex: picked.slotIndex,
      username: picked.employee.username,
      shirtColor: picked.employee.shirtColor,
      gender: picked.employee.gender,
      appearanceSeed: picked.employee.appearanceSeed,
      poiId: chosenPoi.id,
      poiCategory: chosenPoi.category,
      outbound,
      inbound,
      poiPos: chosenPoi.pos,
      lookYaw: chosenPoi.lookYaw,
      outboundSec,
      dwellSec,
      inboundSec,
    };

    setRoamingTrips((prev) => [...prev, nextTrip]);
  });

  return (
    <group>
      {roamingTrips.map((trip) => (
        <RoamingActorNode
          key={trip.roamKey}
          trip={trip}
          livePositionsRef={roamerLivePositionsRef}
          onComplete={handleTripComplete}
        />
      ))}
    </group>
  );
}
