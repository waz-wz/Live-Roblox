import * as THREE from 'three';

/**
 * Module-level caches for scene materials and geometries.
 * Identical colors/sizes resolve to the same GPU object across all meshes.
 * These are never disposed: the set is small and bounded by the scene design.
 * R3F does not dispose objects passed via the `material`/`geometry` props.
 */

interface StdMatOptions {
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
}

const stdCache = new Map<string, THREE.MeshStandardMaterial>();
const basicCache = new Map<string, THREE.MeshBasicMaterial>();
const geoCache = new Map<string, THREE.BufferGeometry>();

export function stdMat(color: string, opts: StdMatOptions = {}): THREE.MeshStandardMaterial {
  const { roughness = 1, metalness = 0, emissive = '#000000', emissiveIntensity = 1 } = opts;
  const key = `${color}|${roughness}|${metalness}|${emissive}|${emissiveIntensity}`;
  let mat = stdCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
    stdCache.set(key, mat);
  }
  return mat;
}

export function basicMat(color: string): THREE.MeshBasicMaterial {
  let mat = basicCache.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color });
    basicCache.set(color, mat);
  }
  return mat;
}

function cachedGeo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let geo = geoCache.get(key) as T | undefined;
  if (!geo) {
    geo = make();
    geoCache.set(key, geo);
  }
  return geo;
}

export function boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  return cachedGeo(`box|${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
}

export function planeGeo(w: number, h: number): THREE.PlaneGeometry {
  return cachedGeo(`plane|${w}|${h}`, () => new THREE.PlaneGeometry(w, h));
}

export function cylGeo(rTop: number, rBottom: number, h: number, seg: number): THREE.CylinderGeometry {
  return cachedGeo(
    `cyl|${rTop}|${rBottom}|${h}|${seg}`,
    () => new THREE.CylinderGeometry(rTop, rBottom, h, seg)
  );
}
