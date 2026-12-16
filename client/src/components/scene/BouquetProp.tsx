import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// Procedural pink rose bouquet + blush meshes for bouquet salting animation.
// ponytail: zero .glb, InstancedMesh petals pooled, no setState in useFrame.

const PETAL_COUNT = 6;

export function BouquetProp({ visible = true, onDesk = false }: { visible?: boolean; onDesk?: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const blushLRef = useRef<THREE.Mesh>(null);
  const blushRRef = useRef<THREE.Mesh>(null);

  const petalGeo = useMemo(() => {
    // low-poly petal: squashed sphere with pink material vertex color approximation via meshStandardMaterial flatShading
    return new THREE.SphereGeometry(0.07, 8, 6);
  }, []);

  useFrame((state) => {
    if (!groupRef.current) return;
    const t = state.clock.getElapsedTime();
    // gentle bob when held, static when on desk
    if (!onDesk) {
      groupRef.current.position.y = 1.25 + Math.sin(t * 3) * 0.03;
      groupRef.current.rotation.y = Math.sin(t * 1.5) * 0.15;
    }
    // blush pulse during salting (visible only when bouquet visible)
    const blushScale = visible ? 1 + Math.sin(t * 6) * 0.08 : 0;
    if (blushLRef.current) blushLRef.current.scale.setScalar(blushScale);
    if (blushRRef.current) blushRRef.current.scale.setScalar(blushScale);
  });

  if (!visible) return null;

  const petals = Array.from({ length: PETAL_COUNT }, (_, i) => {
    const angle = (i / PETAL_COUNT) * Math.PI * 2;
    const r = 0.09;
    return {
      key: i,
      position: [Math.cos(angle) * r, 0.18 + (i % 2) * 0.04, Math.sin(angle) * r] as [number, number, number],
      rotation: [0.3 * Math.sin(angle), angle, 0.3 * Math.cos(angle)] as [number, number, number],
    };
  });

  return (
    <group ref={groupRef} position={[0, 1.25, 0]}>
      {/* Blue cone wrapper */}
      <mesh position={[0, 0.02, 0]} rotation={[0, 0, Math.PI]}>
        <coneGeometry args={[0.16, 0.28, 12]} />
        <meshStandardMaterial color="#3b82f6" roughness={0.6} flatShading />
      </mesh>

      {/* Pink petals (instanced-like, pooled via shared geo) */}
      {petals.map((p) => (
        <mesh
          key={p.key}
          geometry={petalGeo}
          position={p.position}
          rotation={p.rotation}
          scale={[1, 0.6, 1]}
        >
          <meshStandardMaterial color="#ec4899" roughness={0.55} flatShading />
        </mesh>
      ))}

      {/* Center rose bud */}
      <mesh position={[0, 0.26, 0]}>
        <sphereGeometry args={[0.09, 10, 8]} />
        <meshStandardMaterial color="#f472b6" roughness={0.5} flatShading />
      </mesh>

      {/* Pink ribbon bow (torus + two loops) */}
      <mesh position={[0, -0.08, 0.12]} rotation={[0.2, 0, 0.3]}>
        <torusGeometry args={[0.05, 0.02, 8, 16]} />
        <meshStandardMaterial color="#f9a8d4" roughness={0.5} />
      </mesh>
      <mesh position={[-0.06, -0.06, 0.13]} rotation={[0, 0, 0.6]}>
        <torusGeometry args={[0.045, 0.018, 8, 16]} />
        <meshStandardMaterial color="#f9a8d4" roughness={0.5} />
      </mesh>
      <mesh position={[0.06, -0.06, 0.13]} rotation={[0, 0, -0.6]}>
        <torusGeometry args={[0.045, 0.018, 8, 16]} />
        <meshStandardMaterial color="#f9a8d4" roughness={0.5} />
      </mesh>

      {/* Blush meshes: 2 small pink flattened spheres on cheeks (visible only during salting) */}
      <mesh ref={blushLRef} position={[-0.14, 0.02, 0.09]} scale={[1, 0.7, 0.35]}>
        <sphereGeometry args={[0.055, 8, 6]} />
        <meshStandardMaterial color="#fda4af" roughness={0.9} transparent opacity={0.9} />
      </mesh>
      <mesh ref={blushRRef} position={[0.14, 0.02, 0.09]} scale={[1, 0.7, 0.35]}>
        <sphereGeometry args={[0.055, 8, 6]} />
        <meshStandardMaterial color="#fda4af" roughness={0.9} transparent opacity={0.9} />
      </mesh>
    </group>
  );
}

/**
 * Blush meshes standalone (for HRD head during salting, rendered at HRD_CHAR_POS face).
 * Render inside HrdStation or near HRD position when bouquetVisual is playing/banner.
 */
export function BouquetBlush() {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!groupRef.current) return;
    const t = state.clock.getElapsedTime();
    const s = 1 + Math.sin(t * 5) * 0.06;
    groupRef.current.scale.setScalar(s);
  });

  return (
    <group ref={groupRef}>
      <mesh position={[-0.14, 1.62, 0.12]} scale={[1, 0.65, 0.3]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshStandardMaterial color="#fda4af" roughness={0.9} transparent opacity={0.95} />
      </mesh>
      <mesh position={[0.14, 1.62, 0.12]} scale={[1, 0.65, 0.3]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshStandardMaterial color="#fda4af" roughness={0.9} transparent opacity={0.95} />
      </mesh>
    </group>
  );
}
