import { useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { Vec3 } from '../../scene/walkPaths';

interface WaypointWalkerProps {
  points: Vec3[];
  durationSec: number;
  /** Lets a late-mounted walker resume mid-path (e.g. after a re-render). */
  startElapsedSec?: number;
  /** Yaw to turn toward after arriving (e.g. face Bu HRD or the monitor). */
  finalYaw?: number;
  /** Optional actor ID + map ref to record live world position per frame without setState. */
  actorId?: string;
  livePositionsRef?: MutableRefObject<Map<string, Vec3>>;
  /** Invoked once when the walker reaches the final waypoint (u >= 1). */
  onArrived?: () => void;
  children: ReactNode;
}

function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Moves its children along a polyline at constant speed, entirely inside
 * useFrame (no React state per frame). The body faces the walking direction
 * via Math.atan2 and eases into `finalYaw` on arrival.
 */
export function WaypointWalker({
  points,
  durationSec,
  startElapsedSec = 0,
  finalYaw,
  actorId,
  livePositionsRef,
  onArrived,
  children,
}: WaypointWalkerProps) {
  const groupRef = useRef<THREE.Group>(null);
  const elapsedRef = useRef(startElapsedSec);
  const yawRef = useRef<number | null>(null);
  const arrivedFiredRef = useRef(false);
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;

  useEffect(() => {
    return () => {
      if (actorId && livePositionsRef) {
        livePositionsRef.current.delete(actorId);
      }
    };
  }, [actorId, livePositionsRef]);

  const path = useMemo(() => {
    const cum = [0];
    for (let i = 1; i < points.length; i += 1) {
      const dx = points[i][0] - points[i - 1][0];
      const dz = points[i][2] - points[i - 1][2];
      cum.push(cum[i - 1] + Math.hypot(dx, dz));
    }
    return { cum, total: cum[cum.length - 1] ?? 0 };
  }, [points]);

  useFrame((_, delta) => {
    const g = groupRef.current;
    if (!g || points.length === 0) return;

    const dt = Math.min(delta, 0.1);
    elapsedRef.current = Math.min(durationSec, elapsedRef.current + dt);
    const u = durationSec > 0 ? elapsedRef.current / durationSec : 1;
    const s = u * path.total;

    let seg = 0;
    while (seg < points.length - 2 && path.cum[seg + 1] < s) seg += 1;
    const a = points[seg];
    const b = points[Math.min(seg + 1, points.length - 1)];
    const segLen = (path.cum[seg + 1] ?? 0) - path.cum[seg] || 1;
    const k = Math.max(0, Math.min(1, (s - path.cum[seg]) / segLen));

    const px = a[0] + (b[0] - a[0]) * k;
    const py = a[1] + (b[1] - a[1]) * k;
    const pz = a[2] + (b[2] - a[2]) * k;
    g.position.set(px, py, pz);

    if (actorId && livePositionsRef) {
      livePositionsRef.current.set(actorId, [px, py, pz]);
    }

    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    let targetYaw = Math.atan2(dx, dz);
    if (u >= 1 && finalYaw !== undefined) targetYaw = finalYaw;

    if (yawRef.current === null) {
      yawRef.current = targetYaw;
    } else {
      yawRef.current += shortestAngleDelta(yawRef.current, targetYaw) * Math.min(1, dt * 12);
    }
    g.rotation.y = yawRef.current;

    if (u >= 1 && !arrivedFiredRef.current) {
      arrivedFiredRef.current = true;
      onArrivedRef.current?.();
    }
  });

  return (
    <group ref={groupRef} position={points[0]}>
      {children}
    </group>
  );
}
