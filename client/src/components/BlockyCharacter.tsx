import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ENABLE_CIGARETTE_PROP } from '../config/hrdBreakConfig';
import { stdMat } from '../lib/sharedResources';
import { getBatikTexture, getFaceTexture, type FaceMood } from '../lib/textures';
import { useGameStore } from '../store/gameStore';

import type { ApplicantGender } from '../types/game';

export type CharacterAnimation =
  | 'idle'
  | 'walk'
  | 'seated'
  | 'typing'
  | 'sweeping'
  | 'panic'
  | 'dangling'
  | 'flattened'
  | 'hrd_idle'
  | 'hrd_slam'
  | 'hrd_double_slam'
  | 'hrd_sigh'
  | 'hrd_grab_drink'
  | 'hrd_chill'
  | 'hrd_bouquet_shock'
  | 'hrd_bouquet_thanks'
  | 'hrd_bouquet_kiss';

export type LanyardTheme = 'green' | 'blue_gold';

export interface BlockyCharacterProps {
  shirtColor: string;
  pantsColor?: string;
  skinColor?: string;
  hairColor?: string;
  faceMood: FaceMood;
  animation?: CharacterAnimation;
  hasLanyard?: boolean;
  lanyardTheme?: LanyardTheme;
  hasBroom?: boolean;
  hasCoffeeCup?: boolean;
  hasCigarette?: boolean;
  isHrd?: boolean;
  scale?: number;
  actionTick?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  /** Fallback look seed when `appearanceSeed` is omitted. */
  username?: string;
  /** Unique per-comment seed from server so every comment gets a distinct character look. */
  appearanceSeed?: string;
  /** Drives 120ms open-mouth lip-flap while this character talks. */
  isSpeaking?: boolean;
  /** Gender resolved by server (`'male' | 'female'`). */
  gender?: ApplicantGender;
  /** Jalan gembira jingkrak-jingkrak untuk karyawan yang DITERIMA (ACCEPTED / HIRED / ORDAL). */
  happyWalk?: boolean;
  /** Blush rona pipi merah muda saat Bu HRD salting menerima gift buket. */
  hasBlush?: boolean;
}

type VisualGender = ApplicantGender;

/**
 * 10 distinct office & comedy SCBD outfits:
 * 0: White dress shirt + tie (male) / blouse + ribbon bow (female)
 * 1: Executive blazer + inner blouse/shirt + lapel
 * 2: Startup hoodie + green lanyard ID badge
 * 3: Procedural Batik SCBD shirt (`CanvasTexture`)
 * 4: Knit V-neck vest over crisp white shirt
 * 5: Soft pastel/neutral office cardigan over white top
 * 6: Smart-casual collared Polo shirt with placket
 * 7: Casual graphic tee
 * 8: Indigo denim jacket with chest pockets over white tee
 * 9: Iconic green-black Ojol driver jacket with reflective stripes
 */
const OUTFIT_COUNT = 10;

interface CharacterLook {
  gender: VisualGender;
  hairStyle: number;
  outfit: number;
  tint: number;
  hijabIdx: number;
  skinColor: string;
  feminine: boolean;
}

const SKIN_TONES = [
  '#fde2c4', // cerah
  '#fcd5b0', // kuning langsat
  '#f3be91', // sawo matang terang
  '#e0a370', // sawo matang hangat
  '#c68652', // cokelat Nusantara
];

// Bounded cache keyed by per-comment `appearanceSeed` so a character keeps their
// exact appearance while speaking, walking into a cubicle, or flying off-stage,
// while enforcing anti-repeat on outfit & hairstyle across consecutive turns.
const MAX_LOOK_CACHE = 240;
const resolvedLookCache = new Map<string, CharacterLook>();
let lastApplicantOutfitId = -1;
let lastApplicantHairStyleId = -1;

function resolveApplicantLook(params: {
  seedInput: string;
  gender?: VisualGender;
  explicitSkinColor?: string;
}): CharacterLook {
  const cacheKey = `${params.gender ?? 'auto'}|${params.seedInput}|${params.explicitSkinColor ?? ''}`;
  const existing = resolvedLookCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const seed = hashString(params.seedInput);
  const visualGender: VisualGender =
    params.gender ?? ((seed & 1) === 0 ? 'female' : 'male');

  let hairStyle = (seed >>> 1) & 3; // 0..3
  let outfit = (seed >>> 3) % OUTFIT_COUNT; // 0..9

  // Anti-repeat: 2 consecutive applicants never share the exact same outfit or hairstyle ID
  if (outfit === lastApplicantOutfitId) {
    outfit = (outfit + 1 + ((seed >>> 14) % (OUTFIT_COUNT - 1))) % OUTFIT_COUNT;
  }
  if (hairStyle === lastApplicantHairStyleId) {
    hairStyle = (hairStyle + 1 + ((seed >>> 18) % 3)) % 4;
  }

  lastApplicantOutfitId = outfit;
  lastApplicantHairStyleId = hairStyle;

  const skinColor =
    params.explicitSkinColor ?? SKIN_TONES[(seed >>> 7) % SKIN_TONES.length];

  const resolved: CharacterLook = {
    gender: visualGender,
    hairStyle,
    outfit,
    tint: (seed >>> 10) & 3,
    hijabIdx: (seed >>> 12) % HIJAB_COLORS.length,
    skinColor,
    feminine: visualGender === 'female',
  };

  if (resolvedLookCache.size >= MAX_LOOK_CACHE) {
    const oldestKey = resolvedLookCache.keys().next().value;
    if (oldestKey !== undefined) {
      resolvedLookCache.delete(oldestKey);
    }
  }
  resolvedLookCache.set(cacheKey, resolved);
  return resolved;
}

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final avalanche mix so adjacent usernames distribute evenly across bits
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function sharedMat(color: string, roughness: number): THREE.MeshStandardMaterial {
  return stdMat(color, { roughness });
}

const GEO = {
  leg: new THREE.BoxGeometry(0.24, 0.56, 0.24),
  shoe: new THREE.BoxGeometry(0.25, 0.1, 0.3),
  torso: new THREE.BoxGeometry(0.56, 0.58, 0.3),
  shirtFront: new THREE.BoxGeometry(0.22, 0.48, 0.02),
  placket: new THREE.BoxGeometry(0.06, 0.22, 0.022),
  tie: new THREE.BoxGeometry(0.07, 0.36, 0.022),
  tieKnot: new THREE.BoxGeometry(0.09, 0.07, 0.026),
  bow: new THREE.BoxGeometry(0.12, 0.075, 0.024),
  collar: new THREE.BoxGeometry(0.3, 0.07, 0.024),
  collarWing: new THREE.BoxGeometry(0.13, 0.065, 0.026),
  jacketPanel: new THREE.BoxGeometry(0.16, 0.54, 0.03),
  vestSide: new THREE.BoxGeometry(0.15, 0.52, 0.026),
  vestBottom: new THREE.BoxGeometry(0.57, 0.12, 0.315),
  pocket: new THREE.BoxGeometry(0.1, 0.1, 0.036),
  hood: new THREE.BoxGeometry(0.52, 0.18, 0.18),
  kangarooPocket: new THREE.BoxGeometry(0.34, 0.16, 0.025),
  ojolYoke: new THREE.BoxGeometry(0.575, 0.16, 0.315),
  ojolStripeH: new THREE.BoxGeometry(0.58, 0.045, 0.318),
  stripe: new THREE.BoxGeometry(0.05, 0.44, 0.034),
  teeGraphic: new THREE.BoxGeometry(0.24, 0.14, 0.02),
  lanyardStrap: new THREE.BoxGeometry(0.045, 0.28, 0.02),
  badge: new THREE.BoxGeometry(0.16, 0.2, 0.02),
  badgeStripe: new THREE.BoxGeometry(0.12, 0.05, 0.01),
  arm: new THREE.BoxGeometry(0.2, 0.48, 0.2),
  cuff: new THREE.BoxGeometry(0.21, 0.1, 0.21),
  hand: new THREE.BoxGeometry(0.18, 0.12, 0.18),
  broomHandle: new THREE.CylinderGeometry(0.032, 0.032, 1.35, 8),
  broomCollar: new THREE.BoxGeometry(0.44, 0.1, 0.12),
  broomBristles: new THREE.BoxGeometry(0.48, 0.22, 0.14),
  // HRD Break Props (SCBD Coffee Cup + Blocky Cigarette)
  cupBody: new THREE.CylinderGeometry(0.068, 0.052, 0.17, 10),
  cupSleeve: new THREE.CylinderGeometry(0.066, 0.059, 0.075, 10),
  cupLid: new THREE.CylinderGeometry(0.073, 0.071, 0.024, 10),
  cigFilter: new THREE.BoxGeometry(0.032, 0.032, 0.055),
  cigPaper: new THREE.BoxGeometry(0.03, 0.03, 0.12),
  cigEmber: new THREE.BoxGeometry(0.032, 0.032, 0.022),
  head: new THREE.BoxGeometry(0.46, 0.46, 0.46),
  blush: new THREE.SphereGeometry(0.056, 10, 8),
  // Hair & Headwear shared geometries
  hairCap: new THREE.BoxGeometry(0.49, 0.13, 0.49),
  hairPartMain: new THREE.BoxGeometry(0.33, 0.15, 0.5),
  hairPartSide: new THREE.BoxGeometry(0.14, 0.11, 0.48),
  hairSwoop: new THREE.BoxGeometry(0.28, 0.08, 0.08),
  hairBack: new THREE.BoxGeometry(0.48, 0.32, 0.08),
  hairBackShort: new THREE.BoxGeometry(0.47, 0.18, 0.07),
  hairFadeSide: new THREE.BoxGeometry(0.04, 0.18, 0.44),
  hairTopFade: new THREE.BoxGeometry(0.44, 0.16, 0.45),
  hairSide: new THREE.BoxGeometry(0.08, 0.36, 0.14),
  hairBobSide: new THREE.BoxGeometry(0.09, 0.36, 0.44),
  hairBobBack: new THREE.BoxGeometry(0.5, 0.36, 0.1),
  hairLongSide: new THREE.BoxGeometry(0.1, 0.58, 0.18),
  hairLongBack: new THREE.BoxGeometry(0.48, 0.62, 0.1),
  ponytailTie: new THREE.BoxGeometry(0.12, 0.1, 0.08),
  ponytailTail: new THREE.BoxGeometry(0.16, 0.38, 0.14),
  hrdBun: new THREE.BoxGeometry(0.22, 0.22, 0.18),
  spiky: new THREE.ConeGeometry(0.075, 0.21, 4),
  capCrown: new THREE.BoxGeometry(0.51, 0.16, 0.5),
  capVisor: new THREE.BoxGeometry(0.44, 0.04, 0.22),
  capButton: new THREE.BoxGeometry(0.07, 0.04, 0.07),
  hijabTop: new THREE.BoxGeometry(0.53, 0.14, 0.53),
  hijabSide: new THREE.BoxGeometry(0.075, 0.5, 0.48),
  hijabBack: new THREE.BoxGeometry(0.53, 0.54, 0.1),
  hijabChin: new THREE.BoxGeometry(0.48, 0.09, 0.14),
  hijabDrape: new THREE.BoxGeometry(0.44, 0.16, 0.34),
};

// Module-level batik material cache so textured batik never leaks per render.
const batikMats = new Map<string, THREE.MeshStandardMaterial>();
function batikMat(base: string, ink: string): THREE.MeshStandardMaterial {
  const key = `${base}|${ink}`;
  let mat = batikMats.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ map: getBatikTexture(base, ink), roughness: 0.78 });
    batikMats.set(key, mat);
  }
  return mat;
}

const BLUSH_MAT = new THREE.MeshStandardMaterial({
  color: '#ff4d94',
  emissive: '#ff3b8d',
  emissiveIntensity: 0.45,
  roughness: 0.4,
  transparent: true,
  opacity: 0.88,
});

const HIP_Y = 0.56;
const SHOULDER_Y = 0.54;
const HEAD_CENTER_Y = 0.84;
const BLINK_DURATION = 0.12;
const LIP_FLAP_STEP = 0.12; // ~120 ms mouth toggle

const HIJAB_COLORS = [
  '#f8fafc', // broken white
  '#fce7f3', // dusty pink pastel
  '#e0e7ff', // soft lavender pastel
  '#dcfce7', // sage mint pastel
  '#fef3c7', // warm cream
  '#e2e8f0', // cool pearl grey
];

const HAIR_COLORS = ['#18181b', '#291d16', '#5c2d16', '#1e293b'];
const BATIK_PALETTES: [string, string][] = [
  ['#fde68a', '#78350f'],
  ['#fed7aa', '#7c2d12'],
  ['#dbeafe', '#1e3a8a'],
  ['#fce7f3', '#831843'],
];
const CARDIGAN_COLORS = ['#fbcfe8', '#c7d2fe', '#bbf7d0', '#fde68a'];
const VEST_COLORS = ['#312e81', '#065f46', '#7c2d12', '#334155'];
const BLAZER_COLORS = ['#1e293b', '#334155', '#3f3f46', '#1e1b4b'];

function nextBlinkDelay(): number {
  return 2 + Math.random() * 3;
}

type CharMats = Record<string, THREE.MeshStandardMaterial>;

function CharacterHair({
  look,
  isHrd,
  mats,
}: {
  look: CharacterLook;
  isHrd: boolean;
  mats: CharMats;
}) {
  // Ibu HRD signature sleek bun + side bangs
  if (isHrd) {
    return (
      <group>
        <mesh position={[0, 0.25, -0.01]} geometry={GEO.hairCap} material={mats.hair} />
        <mesh position={[0, 0.06, -0.22]} geometry={GEO.hairBobBack} material={mats.hair} />
        <mesh position={[-0.23, 0.04, 0.04]} geometry={GEO.hairSide} material={mats.hair} />
        <mesh position={[0.23, 0.04, 0.04]} geometry={GEO.hairSide} material={mats.hair} />
        <mesh position={[0, 0.16, -0.32]} geometry={GEO.hrdBun} material={mats.hair} />
      </group>
    );
  }

  // FEMALE HAIRSTYLES (0: Long down, 1: Ponytail, 2: Short Bob, 3: Neat Blocky Hijab)
  if (look.gender === 'female') {
    if (look.hairStyle === 3) {
      // Hijab blocky framing face cleanly without covering eyes/mouth (+Z front)
      return (
        <group>
          <mesh position={[0, 0.25, -0.01]} geometry={GEO.hijabTop} material={mats.hijab} />
          <mesh position={[-0.245, 0.01, -0.02]} geometry={GEO.hijabSide} material={mats.hijab} />
          <mesh position={[0.245, 0.01, -0.02]} geometry={GEO.hijabSide} material={mats.hijab} />
          <mesh position={[0, 0.0, -0.23]} geometry={GEO.hijabBack} material={mats.hijab} />
          <mesh position={[0, -0.235, 0.15]} geometry={GEO.hijabChin} material={mats.hijab} />
          <mesh position={[0, -0.29, 0.01]} geometry={GEO.hijabDrape} material={mats.hijab} />
        </group>
      );
    }

    if (look.hairStyle === 0) {
      // Long flowing hair
      return (
        <group>
          <mesh position={[0, 0.25, -0.01]} geometry={GEO.hairCap} material={mats.hair} />
          <mesh position={[-0.12, 0.22, 0.23]} rotation={[0, 0, 0.12]} geometry={GEO.hairSwoop} material={mats.hair} />
          <mesh position={[-0.24, -0.07, 0.04]} geometry={GEO.hairLongSide} material={mats.hair} />
          <mesh position={[0.24, -0.07, 0.04]} geometry={GEO.hairLongSide} material={mats.hair} />
          <mesh position={[0, -0.08, -0.23]} geometry={GEO.hairLongBack} material={mats.hair} />
        </group>
      );
    }

    if (look.hairStyle === 1) {
      // High ponytail with hair tie
      return (
        <group>
          <mesh position={[0, 0.25, -0.01]} geometry={GEO.hairCap} material={mats.hair} />
          <mesh position={[0, 0.07, -0.22]} geometry={GEO.hairBack} material={mats.hair} />
          <mesh position={[-0.23, 0.06, 0.1]} geometry={GEO.hairSide} material={mats.hair} />
          <mesh position={[0.23, 0.06, 0.1]} geometry={GEO.hairSide} material={mats.hair} />
          <mesh position={[0, 0.17, -0.27]} geometry={GEO.ponytailTie} material={mats.tie} />
          <mesh position={[0, 0.0, -0.34]} rotation={[0.18, 0, 0]} geometry={GEO.ponytailTail} material={mats.hair} />
        </group>
      );
    }

    // look.hairStyle === 2: Neat SCBD short bob
    return (
      <group>
        <mesh position={[0, 0.25, -0.01]} geometry={GEO.hairCap} material={mats.hair} />
        <mesh position={[0.1, 0.22, 0.23]} rotation={[0, 0, -0.1]} geometry={GEO.hairSwoop} material={mats.hair} />
        <mesh position={[-0.24, 0.03, -0.01]} geometry={GEO.hairBobSide} material={mats.hair} />
        <mesh position={[0.24, 0.03, -0.01]} geometry={GEO.hairBobSide} material={mats.hair} />
        <mesh position={[0, 0.03, -0.22]} geometry={GEO.hairBobBack} material={mats.hair} />
      </group>
    );
  }

  // MALE HAIRSTYLES (0: Neat side-part, 1: Spiky/messy startup, 2: Fade cut, 3: Streetwear Cap)
  if (look.hairStyle === 3) {
    return (
      <group>
        <mesh position={[0, 0.12, -0.22]} geometry={GEO.hairBackShort} material={mats.hair} />
        <mesh position={[0, 0.25, -0.01]} geometry={GEO.capCrown} material={mats.cap} />
        <mesh position={[0, 0.19, 0.29]} rotation={[0.08, 0, 0]} geometry={GEO.capVisor} material={mats.cap} />
        <mesh position={[0, 0.34, -0.01]} geometry={GEO.capButton} material={mats.shirtWhite} />
      </group>
    );
  }

  if (look.hairStyle === 0) {
    // Neat side-part (belah pinggir rapi)
    return (
      <group>
        <mesh position={[0.08, 0.26, 0]} geometry={GEO.hairPartMain} material={mats.hair} />
        <mesh position={[-0.17, 0.24, 0]} geometry={GEO.hairPartSide} material={mats.hairAccent} />
        <mesh position={[0.09, 0.22, 0.24]} rotation={[0, 0, -0.12]} geometry={GEO.hairSwoop} material={mats.hair} />
        <mesh position={[0, 0.09, -0.22]} geometry={GEO.hairBack} material={mats.hair} />
      </group>
    );
  }

  if (look.hairStyle === 1) {
    // Spiky / messy startup dev hair
    return (
      <group>
        <mesh position={[0, 0.24, -0.01]} geometry={GEO.hairCap} material={mats.hair} />
        <mesh position={[0, 0.09, -0.22]} geometry={GEO.hairBack} material={mats.hair} />
        <mesh position={[-0.15, 0.36, 0.06]} rotation={[0.2, 0, 0.32]} geometry={GEO.spiky} material={mats.hair} />
        <mesh position={[0, 0.39, 0.02]} rotation={[0.15, 0, 0]} geometry={GEO.spiky} material={mats.hairAccent} />
        <mesh position={[0.15, 0.36, 0.05]} rotation={[0.18, 0, -0.3]} geometry={GEO.spiky} material={mats.hair} />
        <mesh position={[-0.07, 0.35, -0.12]} rotation={[-0.25, 0, 0.15]} geometry={GEO.spiky} material={mats.hair} />
        <mesh position={[0.09, 0.35, -0.11]} rotation={[-0.25, 0, -0.15]} geometry={GEO.spiky} material={mats.hairAccent} />
      </group>
    );
  }

  // look.hairStyle === 2: Clean fade cut (textured high top + shaved fade sides)
  return (
    <group>
      <mesh position={[0, 0.27, 0.01]} geometry={GEO.hairTopFade} material={mats.hair} />
      <mesh position={[-0.232, 0.1, -0.01]} geometry={GEO.hairFadeSide} material={mats.hairAccent} />
      <mesh position={[0.232, 0.1, -0.01]} geometry={GEO.hairFadeSide} material={mats.hairAccent} />
      <mesh position={[0, 0.12, -0.22]} geometry={GEO.hairBackShort} material={mats.hairAccent} />
    </group>
  );
}

function LanyardAccessory({ mats, frontZ }: { mats: CharMats; frontZ: number }) {
  return (
    <group position={[0, 0.31, frontZ]}>
      <mesh position={[-0.08, 0.13, 0]} rotation={[0, 0, -0.32]} geometry={GEO.lanyardStrap} material={mats.lanyard} />
      <mesh position={[0.08, 0.13, 0]} rotation={[0, 0, 0.32]} geometry={GEO.lanyardStrap} material={mats.lanyard} />
      <mesh position={[0, -0.06, 0.012]} geometry={GEO.badge} material={mats.badge} />
      <mesh position={[0, -0.015, 0.024]} geometry={GEO.badgeStripe} material={mats.badgeStripe} />
    </group>
  );
}

function CharacterOutfit({
  look,
  isHrd,
  hasLanyard,
  mats,
}: {
  look: CharacterLook;
  isHrd: boolean;
  hasLanyard: boolean;
  mats: CharMats;
}) {
  const frontZ = 0.156;

  // HRD or Outfit 1: Executive Blazer + Shirt/Blouse + Tie (male) or Ribbon Bow (female)
  if (isHrd || look.outfit === 1) {
    const wearBow = look.gender === 'female';
    return (
      <group>
        <group position={[0, 0.3, frontZ]}>
          <mesh geometry={GEO.shirtFront} material={mats.shirtWhite} />
          <mesh position={[-0.19, -0.01, 0.012]} geometry={GEO.jacketPanel} material={mats.body} />
          <mesh position={[0.19, -0.01, 0.012]} geometry={GEO.jacketPanel} material={mats.body} />
          {wearBow ? (
            <group position={[0, 0.16, 0.018]}>
              <mesh position={[-0.055, 0, 0]} rotation={[0, 0, 0.25]} geometry={GEO.bow} material={mats.tie} />
              <mesh position={[0.055, 0, 0]} rotation={[0, 0, -0.25]} geometry={GEO.bow} material={mats.tie} />
            </group>
          ) : (
            <group>
              <mesh position={[0, 0.19, 0.018]} geometry={GEO.tieKnot} material={mats.tie} />
              <mesh position={[0, -0.01, 0.016]} geometry={GEO.tie} material={mats.tie} />
            </group>
          )}
          <mesh position={[-0.08, 0.24, 0.016]} rotation={[0, 0, -0.22]} geometry={GEO.collarWing} material={mats.shirtWhite} />
          <mesh position={[0.08, 0.24, 0.016]} rotation={[0, 0, 0.22]} geometry={GEO.collarWing} material={mats.shirtWhite} />
        </group>
        {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.025} />}
      </group>
    );
  }

  // Outfit 0: Crisp White Dress Shirt + Tie (male) / Blouse + Ribbon Bow (female)
  if (look.outfit === 0) {
    return (
      <group>
        <group position={[0, 0.3, frontZ]}>
          <mesh position={[-0.08, 0.24, 0.01]} rotation={[0, 0, -0.22]} geometry={GEO.collarWing} material={mats.accent} />
          <mesh position={[0.08, 0.24, 0.01]} rotation={[0, 0, 0.22]} geometry={GEO.collarWing} material={mats.accent} />
          {look.gender === 'male' ? (
            <group>
              <mesh position={[0, 0.19, 0.014]} geometry={GEO.tieKnot} material={mats.tie} />
              <mesh position={[0, -0.02, 0.012]} geometry={GEO.tie} material={mats.tie} />
            </group>
          ) : (
            <group position={[0, 0.16, 0.014]}>
              <mesh position={[-0.055, 0, 0]} rotation={[0, 0, 0.28]} geometry={GEO.bow} material={mats.tie} />
              <mesh position={[0.055, 0, 0]} rotation={[0, 0, -0.28]} geometry={GEO.bow} material={mats.tie} />
              <mesh position={[0, -0.14, -0.004]} geometry={GEO.placket} material={mats.accent} />
            </group>
          )}
        </group>
        {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.02} />}
      </group>
    );
  }

  // Outfit 2: Startup Hoodie + Kangaroo Pocket + Lanyard ID
  if (look.outfit === 2) {
    return (
      <group>
        <mesh position={[0, 0.5, -0.16]} geometry={GEO.hood} material={mats.accent} />
        <mesh position={[0, 0.14, frontZ]} geometry={GEO.kangarooPocket} material={mats.accent} />
        <LanyardAccessory mats={mats} frontZ={frontZ + 0.012} />
      </group>
    );
  }

  // Outfit 3: Procedural Batik SCBD Shirt
  if (look.outfit === 3) {
    return (
      <group>
        <group position={[0, 0.3, frontZ]}>
          <mesh position={[0, 0.24, 0.01]} geometry={GEO.collar} material={mats.accent} />
          <mesh position={[0, -0.02, 0.008]} geometry={GEO.placket} material={mats.accent} />
        </group>
        {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.018} />}
      </group>
    );
  }

  // Outfit 4: Knit V-Neck Vest over White Shirt + Tie
  if (look.outfit === 4) {
    return (
      <group>
        <mesh position={[0, 0.07, 0]} geometry={GEO.vestBottom} material={mats.accent} />
        <group position={[0, 0.3, frontZ]}>
          <mesh geometry={GEO.shirtFront} material={mats.shirtWhite} />
          <mesh position={[-0.19, 0, 0.01]} geometry={GEO.vestSide} material={mats.accent} />
          <mesh position={[0.19, 0, 0.01]} geometry={GEO.vestSide} material={mats.accent} />
          <mesh position={[0, 0.16, 0.015]} geometry={GEO.tieKnot} material={mats.tie} />
          <mesh position={[-0.08, 0.24, 0.015]} rotation={[0, 0, -0.2]} geometry={GEO.collarWing} material={mats.shirtWhite} />
          <mesh position={[0.08, 0.24, 0.015]} rotation={[0, 0, 0.2]} geometry={GEO.collarWing} material={mats.shirtWhite} />
        </group>
        {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.022} />}
      </group>
    );
  }

  // Outfit 5: Soft Office Cardigan over White Inner Top
  if (look.outfit === 5) {
    return (
      <group>
        <group position={[0, 0.3, frontZ]}>
          <mesh geometry={GEO.shirtFront} material={mats.shirtWhite} />
          <mesh position={[-0.19, -0.01, 0.012]} geometry={GEO.jacketPanel} material={mats.body} />
          <mesh position={[0.19, -0.01, 0.012]} geometry={GEO.jacketPanel} material={mats.body} />
          <mesh position={[0, 0.23, 0.01]} geometry={GEO.collar} material={mats.accent} />
        </group>
        {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.022} />}
      </group>
    );
  }

  // Outfit 6: Smart-Casual Polo Shirt
  if (look.outfit === 6) {
    return (
      <group>
        <group position={[0, 0.3, frontZ]}>
          <mesh position={[-0.08, 0.24, 0.01]} rotation={[0, 0, -0.2]} geometry={GEO.collarWing} material={mats.accent} />
          <mesh position={[0.08, 0.24, 0.01]} rotation={[0, 0, 0.2]} geometry={GEO.collarWing} material={mats.accent} />
          <mesh position={[0, 0.12, 0.01]} geometry={GEO.placket} material={mats.shirtWhite} />
        </group>
        {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.02} />}
      </group>
    );
  }

  // Outfit 7: Casual Graphic T-Shirt
  if (look.outfit === 7) {
    return (
      <group>
        <mesh position={[0, 0.35, frontZ]} geometry={GEO.teeGraphic} material={mats.shirtWhite} />
        {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.016} />}
      </group>
    );
  }

  // Outfit 8: Indigo Denim Jacket over White Tee
  if (look.outfit === 8) {
    return (
      <group>
        <group position={[0, 0.3, frontZ]}>
          <mesh geometry={GEO.shirtFront} material={mats.shirtWhite} />
          <mesh position={[-0.19, -0.01, 0.012]} geometry={GEO.jacketPanel} material={mats.accent} />
          <mesh position={[0.19, -0.01, 0.012]} geometry={GEO.jacketPanel} material={mats.accent} />
          <mesh position={[-0.19, 0.09, 0.024]} geometry={GEO.pocket} material={mats.body} />
          <mesh position={[0.19, 0.09, 0.024]} geometry={GEO.pocket} material={mats.body} />
          <mesh position={[0, 0.24, 0.014]} geometry={GEO.collar} material={mats.accent} />
        </group>
        {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.028} />}
      </group>
    );
  }

  // Outfit 9: Iconic Green-Black Ojol Driver Jacket with Reflective Stripes
  return (
    <group>
      <mesh position={[0, 0.49, 0]} geometry={GEO.ojolYoke} material={mats.ojolBlack} />
      <mesh position={[0, 0.39, 0]} geometry={GEO.ojolStripeH} material={mats.stripe} />
      <group position={[0, 0.3, frontZ]}>
        <mesh position={[0, -0.01, 0.008]} geometry={GEO.placket} material={mats.ojolBlack} />
        <mesh position={[-0.19, -0.03, 0.01]} geometry={GEO.jacketPanel} material={mats.body} />
        <mesh position={[0.19, -0.03, 0.01]} geometry={GEO.jacketPanel} material={mats.body} />
        <mesh position={[-0.13, -0.03, 0.02]} geometry={GEO.stripe} material={mats.stripe} />
        <mesh position={[0.13, -0.03, 0.02]} geometry={GEO.stripe} material={mats.stripe} />
        <mesh position={[0, 0.24, 0.016]} geometry={GEO.collar} material={mats.ojolBlack} />
      </group>
      {hasLanyard && <LanyardAccessory mats={mats} frontZ={frontZ + 0.03} />}
    </group>
  );
}

export function BlockyCharacter({
  shirtColor,
  pantsColor = '#1e293b',
  skinColor,
  hairColor,
  faceMood,
  animation = 'idle',
  hasLanyard = false,
  lanyardTheme = 'green',
  hasBroom = false,
  hasCoffeeCup = false,
  hasCigarette = false,
  isHrd = false,
  scale = 1,
  actionTick = 0,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  username,
  appearanceSeed,
  isSpeaking = false,
  gender,
  happyWalk = false,
  hasBlush = false,
}: BlockyCharacterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const torsoMeshRef = useRef<THREE.Mesh>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const slamProgressRef = useRef(0);
  const kissStartRef = useRef<number | null>(null);
  const shockStartRef = useRef<number | null>(null);
  const blinkRef = useRef({ next: nextBlinkDelay(), closedUntil: 0, closed: false });

  const look = useMemo<CharacterLook>(() => {
    if (isHrd) {
      return {
        gender: 'female',
        hairStyle: 2,
        outfit: 1,
        tint: 0,
        hijabIdx: 0,
        skinColor: skinColor ?? '#fcd5b0',
        feminine: true,
      };
    }
    const seedInput =
      (appearanceSeed ?? '').trim() ||
      (username ?? '').trim().toLowerCase() ||
      `${shirtColor}|${hairColor ?? ''}`;
    return resolveApplicantLook({
      seedInput,
      gender,
      explicitSkinColor: skinColor,
    });
  }, [appearanceSeed, username, shirtColor, hairColor, skinColor, gender, isHrd]);

  const effectiveSkin = look.skinColor;
  const effectiveHair = isHrd
    ? '#09090b'
    : hairColor ?? HAIR_COLORS[look.tint % HAIR_COLORS.length];
  const hijabColor = HIJAB_COLORS[look.hijabIdx];

  // Cached procedural face frames ({eyes open/closed} x {mouth closed/open}).
  // Stored in module-level cache in `textures.ts` so textures are built once per combo
  // and never rebuilt inside `useFrame`.
  const faceTextures = useMemo(
    () => ({
      openClosed: getFaceTexture(faceMood, effectiveSkin, false, false, { feminine: look.feminine }),
      openTalking: getFaceTexture(faceMood, effectiveSkin, false, true, { feminine: look.feminine }),
      closedClosed: getFaceTexture(faceMood, effectiveSkin, true, false, { feminine: look.feminine }),
      closedTalking: getFaceTexture(faceMood, effectiveSkin, true, true, { feminine: look.feminine }),
    }),
    [faceMood, effectiveSkin, look.feminine]
  );

  const faceMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ map: faceTextures.openClosed, roughness: 0.65 }),
    [faceTextures]
  );

  useEffect(() => {
    blinkRef.current.closed = false;
    return () => {
      faceMaterial.dispose();
    };
  }, [faceMaterial]);

  const mats = useMemo<CharMats>(() => {
    let bodyColor = shirtColor;
    let sleeveColor = shirtColor;
    let accentColor = '#dc2626';
    let tieColor = look.gender === 'female' ? '#e11d48' : '#dc2626';

    if (isHrd) {
      bodyColor = '#1f2937';
      sleeveColor = '#1f2937';
      accentColor = '#dc2626';
      tieColor = '#ef4444';
    } else {
      switch (look.outfit) {
        case 0: // White shirt / blouse + tie or ribbon bow
          bodyColor = '#f8fafc';
          sleeveColor = '#f8fafc';
          accentColor = '#e2e8f0';
          tieColor = shirtColor;
          break;
        case 1: // Executive blazer
          bodyColor = BLAZER_COLORS[look.tint];
          sleeveColor = BLAZER_COLORS[look.tint];
          accentColor = shirtColor;
          tieColor = shirtColor;
          break;
        case 2: // Startup hoodie + lanyard
          bodyColor = shirtColor;
          sleeveColor = shirtColor;
          accentColor = '#1e293b';
          break;
        case 3: { // Procedural Batik
          const [, ink] = BATIK_PALETTES[look.tint];
          accentColor = ink;
          break;
        }
        case 4: // Knit vest over white shirt (white sleeves!)
          bodyColor = VEST_COLORS[look.tint];
          sleeveColor = '#f8fafc';
          accentColor = VEST_COLORS[look.tint];
          tieColor = shirtColor;
          break;
        case 5: // Pastel/neutral cardigan
          bodyColor = CARDIGAN_COLORS[look.tint];
          sleeveColor = CARDIGAN_COLORS[look.tint];
          accentColor = '#f8fafc';
          break;
        case 6: // Polo shirt
          bodyColor = shirtColor;
          sleeveColor = shirtColor;
          accentColor = '#0f172a';
          break;
        case 7: // Casual graphic tee
          bodyColor = shirtColor;
          sleeveColor = shirtColor;
          accentColor = '#f8fafc';
          break;
        case 8: // Denim jacket
          bodyColor = '#2563eb';
          sleeveColor = '#2563eb';
          accentColor = '#1d4ed8';
          break;
        case 9: // Ojol green-black jacket
          bodyColor = '#16a34a';
          sleeveColor = '#15803d';
          accentColor = '#111827';
          break;
      }
    }

    const [batikBase, batikInk] = BATIK_PALETTES[look.tint];
    const isBatik = !isHrd && look.outfit === 3;
    const resolvedPants =
      !isHrd && look.outfit === 9
        ? '#09090b'
        : !isHrd && look.outfit === 8
          ? '#1e293b'
          : pantsColor;

    return {
      pants: sharedMat(resolvedPants, 0.8),
      shoe: sharedMat('#09090b', 0.7),
      body: isBatik ? batikMat(batikBase, batikInk) : sharedMat(bodyColor, 0.65),
      sleeve: isBatik ? batikMat(batikBase, batikInk) : sharedMat(sleeveColor, 0.65),
      accent: sharedMat(accentColor, 0.6),
      ojolBlack: sharedMat('#111827', 0.65),
      skin: sharedMat(effectiveSkin, 0.7),
      hair: sharedMat(effectiveHair, 0.85),
      hairAccent: sharedMat(HAIR_COLORS[(look.tint + 1) % HAIR_COLORS.length], 0.85),
      hijab: sharedMat(hijabColor, 0.88),
      cap: sharedMat(shirtColor, 0.65),
      stripe: sharedMat('#fef08a', 0.35),
      shirtWhite: sharedMat('#f8fafc', 0.5),
      tie: sharedMat(tieColor, 0.45),
      lanyard: sharedMat(lanyardTheme === 'blue_gold' ? '#2563eb' : '#22c55e', 0.38),
      badge: sharedMat(lanyardTheme === 'blue_gold' ? '#facc15' : '#ffffff', 0.32),
      badgeStripe: sharedMat(lanyardTheme === 'blue_gold' ? '#1e3a8a' : '#16a34a', 0.38),
      broomHandle: sharedMat('#92400e', 0.85),
      broomCollar: sharedMat('#b45309', 0.8),
      broomBristles: sharedMat('#facc15', 0.9),
      cupSleeve: sharedMat('#b45309', 0.72),
      cupLid: sharedMat('#18181b', 0.45),
      cigFilter: sharedMat('#f59e0b', 0.7),
      cigEmber: stdMat('#ef4444', {
        roughness: 0.3,
        emissive: '#ff2626',
        emissiveIntensity: 1.45,
      }),
    };
  }, [
    pantsColor,
    effectiveSkin,
    shirtColor,
    effectiveHair,
    hijabColor,
    look.outfit,
    look.tint,
    look.gender,
    lanyardTheme,
    isHrd,
  ]);

  // Head box materials: [+X, -X, +Y, -Y, +Z (front face), -Z]
  const headMaterials = useMemo(
    () => [mats.skin, mats.skin, mats.skin, mats.skin, faceMaterial, mats.skin],
    [mats.skin, faceMaterial]
  );

  useEffect(() => {
    if (
      animation === 'hrd_slam' ||
      animation === 'hrd_double_slam' ||
      actionTick > 0
    ) {
      slamProgressRef.current = 1;
    }
  }, [animation, actionTick]);

  const phaseOffset = useMemo(
    () => (hashString(appearanceSeed || username || `${shirtColor}|${effectiveHair}`) % 1000) * 0.0067,
    [appearanceSeed, username, shirtColor, effectiveHair]
  );

  const isAngry = faceMood === 'hrd_angry';

  useFrame((state, delta) => {
    const now = state.clock.elapsedTime;
    const t = now + phaseOffset;
    const root = rootRef.current;
    const torso = torsoRef.current;
    const torsoMesh = torsoMeshRef.current;
    const head = headRef.current;
    const lArm = leftArmRef.current;
    const rArm = rightArmRef.current;
    const lLeg = leftLegRef.current;
    const rLeg = rightLegRef.current;

    if (!root || !torso || !torsoMesh || !head || !lArm || !rArm || !lLeg || !rLeg) return;

    // --- Blink + ~120ms Lip-Flap: swap pre-cached face texture --------------
    const blink = blinkRef.current;
    if (blink.closed && now >= blink.closedUntil) {
      blink.closed = false;
      blink.next = now + nextBlinkDelay();
    } else if (!blink.closed && now >= blink.next) {
      blink.closed = true;
      blink.closedUntil = now + BLINK_DURATION;
    }
    const mouthOpen = isSpeaking && Math.floor(now / LIP_FLAP_STEP) % 2 === 0;
    const faceFrame = blink.closed
      ? mouthOpen
        ? faceTextures.closedTalking
        : faceTextures.closedClosed
      : mouthOpen
        ? faceTextures.openTalking
        : faceTextures.openClosed;
    if (faceMaterial.map !== faceFrame) {
      faceMaterial.map = faceFrame;
      faceMaterial.needsUpdate = true;
    }

    // --- Breathing + lively speaking head/hand gesture ----------------------
    const breathRate = animation === 'panic' ? 7 : isAngry ? 3.6 : 2.1;
    const breath = Math.sin(t * breathRate);
    torsoMesh.scale.set(1 + breath * 0.012, 1 + breath * 0.018, 1 + breath * 0.02);
    const talkNod = isSpeaking ? Math.sin(now * 13) * 0.035 : 0;
    const headBob = breath * 0.008 + (isSpeaking ? Math.abs(Math.sin(now * 11)) * 0.01 : 0);

    root.position.y = position[1];
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    head.position.y = HEAD_CENTER_Y + headBob;

    // --- GACHA CHAOS: DISCO_PULANG (Synchronized 128-BPM Office Dance) -------
    const activeChaosType =
      useGameStore.getState().chaosVisual?.type ??
      useGameStore.getState().activeChaos?.type ??
      null;
    if (
      activeChaosType === 'DISCO_PULANG' &&
      animation !== 'panic' &&
      animation !== 'dangling' &&
      animation !== 'flattened'
    ) {
      const beat = now * (128 / 60) * Math.PI * 2;
      const halfBeat = beat * 0.5;
      const nod = Math.abs(Math.sin(beat));
      const sway = Math.sin(halfBeat);
      const isSeatedPose =
        animation === 'typing' ||
        animation === 'seated' ||
        animation === 'hrd_idle' ||
        animation === 'hrd_slam' ||
        animation === 'hrd_double_slam' ||
        animation === 'hrd_sigh' ||
        animation === 'hrd_bouquet_shock' ||
        animation === 'hrd_bouquet_thanks' ||
        animation === 'hrd_bouquet_kiss';

      if (isSeatedPose) {
        // Seated disco groove: energetic head nod, shoulder roll/shimmy & alternating disco hands up
        lLeg.rotation.set(-1.42 + nod * 0.1, 0, 0);
        rLeg.rotation.set(-1.42 + (1 - nod) * 0.1, 0, 0);
        torso.rotation.set(0.06 + nod * 0.1, sway * 0.22, -sway * 0.14);
        lArm.rotation.set(-1.65 - sway * 0.55, 0.15, 0.28 + nod * 0.15);
        rArm.rotation.set(-1.65 + sway * 0.55, -0.15, -0.28 - nod * 0.15);
        head.rotation.set(-0.08 + nod * 0.28, -sway * 0.24, sway * 0.16);
      } else {
        // Standing/roaming disco dance: rhythmic knee bounce, hip/shoulder shimmy & disco hands
        root.position.y = position[1] + nod * 0.11;
        lLeg.rotation.set(sway * 0.34, 0, -0.08);
        rLeg.rotation.set(-sway * 0.34, 0, 0.08);
        torso.rotation.set(0.05 + nod * 0.09, sway * 0.26, -sway * 0.15);
        lArm.rotation.set(-1.75 - sway * 0.62, 0.18, 0.32 + nod * 0.16);
        rArm.rotation.set(-1.75 + sway * 0.62, -0.18, -0.32 - nod * 0.16);
        head.rotation.set(-0.06 + nod * 0.26, -sway * 0.22, sway * 0.16);
      }
      return;
    }

    if (animation === 'hrd_double_slam') {
      // Heavy two-handed blackout desk slam ("BRAK!") + angry shake
      lLeg.rotation.set(-1.42, 0, 0);
      rLeg.rotation.set(-1.42, 0, 0);
      if (slamProgressRef.current > 0) {
        slamProgressRef.current = Math.max(0, slamProgressRef.current - delta * 2.1);
        // Wind up high (1.0 -> 0.72), then slam hard down onto desk (0.72 -> 0.0)
        const p = 1 - slamProgressRef.current;
        const slamArc =
          p < 0.28
            ? -2.35 * (p / 0.28)
            : -2.35 + 1.55 * Math.min(1, (p - 0.28) / 0.22);
        lArm.rotation.set(-0.45 + slamArc * 0.55, 0.08, 0.14);
        rArm.rotation.set(-0.45 + slamArc * 0.55, -0.08, -0.14);
        torso.rotation.x = p >= 0.28 && p <= 0.65 ? 0.32 : -0.12;
        head.rotation.x = p >= 0.28 && p <= 0.65 ? 0.24 : -0.1;
      } else {
        const tremble = Math.sin(now * 26) * 0.08;
        lArm.rotation.set(-0.82 + tremble, 0, 0.18);
        rArm.rotation.set(-0.82 - tremble, 0, -0.18);
        torso.rotation.x = 0.14;
        head.rotation.z = Math.sin(now * 16) * 0.1;
      }
      return;
    }

    if (animation === 'walk') {
      if (happyWalk) {
        // Jalan gembira jingkrak-jingkrak untuk karyawan yang DITERIMA (ACCEPTED / HIRED / ORDAL)
        const hopPhase = t * 8.5;
        const hopY = Math.abs(Math.sin(hopPhase)) * 0.35; // 0 = tepat menapak lantai (baseFloorY)
        const legSwing = Math.sin(hopPhase) * 0.65;       // selaras ritme loncatan
        const armWave = Math.sin(t * 10) * 0.22;          // lambaian ceria ringan
        const bodySway = Math.sin(t * 6) * 0.08;          // goyangan kiri-kanan tipis
        root.position.y = position[1] + hopY;             // tidak melayang / tenggelam
        lLeg.rotation.set(legSwing, 0, 0);
        rLeg.rotation.set(-legSwing, 0, 0);
        lArm.rotation.set(-2.8, 0, 0.3 + armWave);        // kedua tangan di atas kepala (V)
        rArm.rotation.set(-2.8, 0, -0.3 - armWave);
        torso.rotation.set(0, 0, bodySway);
        head.rotation.set(0, 0, bodySway * 0.5);
      } else {
        // Rhythmic blocky walk: legs swing opposite to arms; if carrying coffee cup, right arm holds it steady
        const stepPhase = t * 9.5;
        const stride = Math.sin(stepPhase);
        lLeg.rotation.set(stride * 0.62, 0, 0);
        rLeg.rotation.set(-stride * 0.62, 0, 0);
        lArm.rotation.set(-stride * 0.52, 0, 0.07);
        if (hasCoffeeCup) {
          rArm.rotation.set(-0.78 + stride * 0.1, -0.15, -0.08);
        } else {
          rArm.rotation.set(stride * 0.52, 0, -0.07);
        }
        root.position.y = position[1] + Math.abs(Math.cos(stepPhase)) * 0.05;
        torso.rotation.set(0.06, stride * 0.07, 0);
        head.rotation.y = -stride * 0.05;
        head.rotation.x = -0.03;
      }
    } else if (animation === 'typing') {
      lLeg.rotation.set(-1.42, 0, 0);
      rLeg.rotation.set(-1.42, 0, 0);
      torso.rotation.x = 0.14;
      lArm.rotation.set(-1.05 + Math.sin(t * 16) * 0.2, 0, 0.12);
      rArm.rotation.set(-1.05 + Math.cos(t * 16) * 0.2, 0, -0.12);
      head.rotation.y = Math.sin(t * 2.1) * 0.12;
      head.rotation.x = 0.08;
      const stretch = Math.max(0, Math.sin(t * 0.7) - 0.92) * 12.5;
      if (stretch > 0) {
        torso.rotation.x = 0.14 - stretch * 0.22;
        head.rotation.x = 0.08 - stretch * 0.25;
      }
    } else if (animation === 'seated') {
      const bounce = Math.max(0, Math.sin(t * 9)) * 0.06;
      const talkGesture = isSpeaking ? Math.sin(now * 8.5) * 0.16 : 0;
      lLeg.rotation.set(-1.42 + bounce, 0, 0);
      rLeg.rotation.set(-1.42, 0, 0);
      lArm.rotation.set(-0.38 - talkGesture, 0, 0.1);
      rArm.rotation.set(-0.38 + talkGesture * 0.8 + Math.sin(t * 1.3) * 0.04, 0, -0.1);
      head.rotation.y = Math.sin(t * 1.4) * 0.14;
      head.rotation.x = Math.sin(t * 0.9) * 0.04 + talkNod;
      torso.rotation.x = Math.sin(t * 2.2) * 0.03;
    } else if (animation === 'sweeping') {
      lLeg.rotation.set(Math.sin(t * 3.5) * 0.12, 0, 0);
      rLeg.rotation.set(-Math.sin(t * 3.5) * 0.12, 0, 0);
      torso.rotation.y = Math.sin(t * 3.5) * 0.28;
      torso.rotation.x = 0.12;
      lArm.rotation.set(-0.75, 0.2, 0.15);
      rArm.rotation.set(-0.88 + Math.sin(t * 3.5) * 0.25, -0.2, -0.15);
      head.rotation.y = Math.sin(t * 3.5) * 0.15;
      head.rotation.x = 0.06 + Math.max(0, Math.sin(t * 0.5)) * 0.12;
    } else if (animation === 'panic') {
      lLeg.rotation.set(Math.sin(t * 22) * 0.7, 0, -0.2);
      rLeg.rotation.set(-Math.sin(t * 22) * 0.7, 0, 0.2);
      lArm.rotation.set(-2.5 + Math.sin(t * 24) * 0.4, 0, 0.4);
      rArm.rotation.set(-2.5 + Math.cos(t * 24) * 0.4, 0, -0.4);
      head.rotation.z = Math.sin(t * 18) * 0.22;
    } else if (animation === 'dangling') {
      // Grabbed by Crane Hook: rhythmic, fluid sine-wave kicking legs & flailing arms
      const kick = Math.sin(t * 24);
      const kickAlt = Math.cos(t * 24);
      lLeg.rotation.set(kick * 0.88, 0, -0.16 + kickAlt * 0.14);
      rLeg.rotation.set(-kick * 0.88, 0, 0.16 - kickAlt * 0.14);
      lArm.rotation.set(-1.9 + Math.sin(t * 18) * 0.38, 0, 0.48 + Math.cos(t * 18) * 0.14);
      rArm.rotation.set(-1.9 + Math.cos(t * 18) * 0.38, 0, -0.48 - Math.sin(t * 18) * 0.14);
      torso.rotation.z = Math.sin(t * 11) * 0.11;
      head.rotation.z = Math.cos(t * 14) * 0.18;
      head.rotation.x = -0.14 + Math.sin(t * 12) * 0.06;
    } else if (animation === 'flattened') {
      // Squashed pancake under Giant DITOLAK Stamp: limbs splayed wide with soft elastic twitch
      const twitch = Math.sin(t * 16) * 0.06;
      lLeg.rotation.set(-0.22, 0, -0.62 - twitch);
      rLeg.rotation.set(-0.22, 0, 0.62 + twitch);
      lArm.rotation.set(-0.18, 0, 1.32 + twitch);
      rArm.rotation.set(-0.18, 0, -1.32 - twitch);
      head.rotation.y = twitch * 1.2;
    } else if (animation === 'hrd_idle' || animation === 'hrd_slam') {
      lLeg.rotation.set(-1.42, 0, 0);
      rLeg.rotation.set(-1.42, 0, 0);
      const tapRate = isAngry ? 14 : 6;
      const tap = Math.max(0, Math.sin(t * tapRate)) * (isAngry ? 0.12 : 0.06);
      const roastWave = isSpeaking ? Math.sin(now * 9.5) * 0.18 : 0;
      lArm.rotation.set(-0.55 - tap - roastWave, 0, 0.14);
      if (slamProgressRef.current > 0) {
        slamProgressRef.current = Math.max(0, slamProgressRef.current - delta * 2.6);
        const slamWave = Math.sin(slamProgressRef.current * Math.PI);
        rArm.rotation.set(-1.2 - slamWave * 0.9, 0, -0.15);
        torso.rotation.x = slamWave * 0.22;
      } else {
        rArm.rotation.set(-0.55 + roastWave * 0.75, 0, -0.14);
        torso.rotation.x = Math.sin(t * 2.4) * 0.04 + (isAngry ? 0.08 : 0);
      }
      head.rotation.y = Math.sin(t * 1.1) * 0.1;
      head.rotation.x = talkNod;
      head.rotation.z = Math.max(0, Math.sin(t * 0.6) - 0.7) * 0.35;
    } else if (animation === 'hrd_sigh') {
      // Seated at desk wiping forehead & sighing tiredly while announcing break
      lLeg.rotation.set(-1.42, 0, 0);
      rLeg.rotation.set(-1.42, 0, 0);
      const wipe = Math.sin(now * 5.2);
      lArm.rotation.set(-2.05 + wipe * 0.08, 0.34, 0.38 + wipe * 0.14);
      rArm.rotation.set(-0.48 + (isSpeaking ? Math.sin(now * 8.5) * 0.14 : 0), 0, -0.14);
      torso.rotation.x = 0.08 + Math.sin(now * 2.2) * 0.04;
      head.rotation.x = 0.1 + talkNod;
      head.rotation.z = wipe * 0.1;
    } else if (animation === 'hrd_grab_drink') {
      // Standing at Pantry Kopi reaching forward to grab a fresh coffee cup
      lLeg.rotation.set(0, 0, 0);
      rLeg.rotation.set(0, 0, 0);
      const reach = 0.5 + 0.5 * Math.sin(now * 4.2);
      lArm.rotation.set(-0.22, 0, 0.08);
      rArm.rotation.set(-0.85 - reach * 0.45, -0.16, -0.08);
      torso.rotation.x = 0.12 * reach;
      head.rotation.x = 0.14;
      head.rotation.y = -0.1;
    } else if (animation === 'hrd_chill') {
      // Relaxing at Balkon SCBD: alternates smooth periodic coffee sip & casual puff
      lLeg.rotation.set(-0.04, 0, -0.05);
      rLeg.rotation.set(0.04, 0, 0.05);
      const cycle = now % 5.6;
      // Right hand sip window: 0.4s .. 2.4s
      const sipRaw =
        cycle >= 0.4 && cycle <= 2.4 ? Math.sin(((cycle - 0.4) / 2.0) * Math.PI) : 0;
      const sip = sipRaw * sipRaw * (3 - 2 * sipRaw);
      // Left hand puff window: 3.1s .. 4.9s (only when cigarette prop is enabled)
      const puffRaw =
        ENABLE_CIGARETTE_PROP && hasCigarette && cycle >= 3.1 && cycle <= 4.9
          ? Math.sin(((cycle - 3.1) / 1.8) * Math.PI)
          : 0;
      const puff = puffRaw * puffRaw * (3 - 2 * puffRaw);

      rArm.rotation.set(
        -0.72 - sip * 1.12,
        -0.16 - sip * 0.32,
        -0.08 + sip * 0.14
      );
      lArm.rotation.set(
        (ENABLE_CIGARETTE_PROP && hasCigarette ? -0.45 : -0.12) - puff * 1.35,
        0.1 + puff * 0.36,
        0.08 - puff * 0.12
      );
      torso.rotation.x = -0.03 - sip * 0.06;
      torso.rotation.y = Math.sin(now * 0.8) * 0.08;
      head.rotation.x = -0.06 - sip * 0.18 - puff * 0.08;
      head.rotation.y = Math.sin(now * 0.65) * 0.16;
    } else if (animation === 'hrd_bouquet_shock') {
      // Fase Terkejut (Salting): tetap duduk di kursi, badan terperanjat/mundur tipis, kedua tangan di dekat dada/pipi
      kissStartRef.current = null;
      if (shockStartRef.current === null) {
        shockStartRef.current = now;
      }
      const elapsed = Math.max(0, now - shockStartRef.current);
      const pop = elapsed < 0.36 ? Math.sin((elapsed / 0.36) * Math.PI) : 0;
      const shySway = Math.sin(now * 4.2);
      lLeg.rotation.set(-1.42, 0, 0);
      rLeg.rotation.set(-1.42, 0, 0);
      root.position.y = position[1] + pop * 0.07;
      torso.rotation.set(-0.14 - pop * 0.08, shySway * 0.07, -shySway * 0.04);
      lArm.rotation.set(-1.76 - pop * 0.14 + Math.sin(now * 7.5) * 0.04, 0.52, 0.08);
      rArm.rotation.set(-1.76 - pop * 0.14 - Math.sin(now * 7.5) * 0.04, -0.52, -0.08);
      head.rotation.set(-0.08 - pop * 0.06, shySway * 0.06, 0.11 * Math.sin(now * 3.6));
    } else if (animation === 'hrd_bouquet_thanks') {
      // Fase Ucapan Terima Kasih: mengangguk ramah sambil berbicara lembut, kedua tangan hangat di depan dada
      shockStartRef.current = null;
      kissStartRef.current = null;
      const nod = Math.sin(now * 5.2);
      const gentleSway = Math.sin(now * 2.6);
      lLeg.rotation.set(-1.42, 0, 0);
      rLeg.rotation.set(-1.42, 0, 0);
      torso.rotation.set(0.06 + Math.max(0, nod) * 0.05, gentleSway * 0.06, gentleSway * 0.03);
      lArm.rotation.set(-1.38 + Math.sin(now * 4.8) * 0.08, 0.44, 0.06);
      rArm.rotation.set(-1.38 - Math.sin(now * 4.8) * 0.08, -0.44, -0.06);
      head.rotation.set(0.11 + nod * 0.1 + talkNod, gentleSway * 0.08, gentleSway * 0.07);
    } else if (animation === 'hrd_bouquet_kiss') {
      // Fase Kecupan Manis (Flying Kiss): tangan kanan menyentuh bibir lalu diarahkan ke depan kamera dengan anggukan manis
      shockStartRef.current = null;
      if (kissStartRef.current === null) {
        kissStartRef.current = now;
      }
      const elapsed = Math.max(0, now - kissStartRef.current);
      lLeg.rotation.set(-1.42, 0, 0);
      rLeg.rotation.set(-1.42, 0, 0);
      lArm.rotation.set(-1.18, 0.36, 0.08);

      if (elapsed < 0.38) {
        const u = elapsed / 0.38;
        const ease = 1 - Math.pow(1 - u, 3);
        rArm.rotation.set(
          -1.38 + (-1.92 - -1.38) * ease,
          -0.44 + (-0.72 - -0.44) * ease,
          -0.06
        );
        torso.rotation.set(-0.04 * ease, -0.04 * ease, 0);
        head.rotation.set(-0.07 * ease, 0, -0.09 * ease);
      } else {
        const blowT = Math.min(1, (elapsed - 0.38) / 0.62);
        const ease = 1 - Math.pow(1 - blowT, 3);
        const nodArc = Math.sin(Math.min(1, (elapsed - 0.38) / 0.58) * Math.PI);
        rArm.rotation.set(
          -1.92 + (-1.52 - -1.92) * ease,
          -0.72 + (-0.1 - -0.72) * ease,
          -0.06 - 0.08 * ease
        );
        torso.rotation.set(0.1 * nodArc, 0.04 * ease, 0.03 * ease);
        head.rotation.set(0.18 * nodArc, 0.04 * ease, 0.08 * (1 - ease));
      }
    } else {
      shockStartRef.current = null;
      kissStartRef.current = null;
      lLeg.rotation.set(0, 0, 0);
      rLeg.rotation.set(0, 0, 0);
      lArm.rotation.set(Math.sin(t * 2) * 0.06, 0, 0.06);
      rArm.rotation.set(-Math.sin(t * 2) * 0.06, 0, -0.06);
      torso.rotation.z = Math.sin(t * 0.8) * 0.025;
      head.rotation.y = Math.sin(t * 0.9) * 0.12;
      head.rotation.x = talkNod;
    }
  });

  const isOjolSleeve = !isHrd && look.outfit === 9;

  return (
    <group ref={rootRef} position={position} rotation={rotation} scale={scale}>
      <group ref={leftLegRef} position={[-0.14, HIP_Y, 0]}>
        <mesh castShadow position={[0, -0.28, 0]} geometry={GEO.leg} material={mats.pants} />
        <mesh castShadow position={[0, -0.53, 0.03]} geometry={GEO.shoe} material={mats.shoe} />
      </group>
      <group ref={rightLegRef} position={[0.14, HIP_Y, 0]}>
        <mesh castShadow position={[0, -0.28, 0]} geometry={GEO.leg} material={mats.pants} />
        <mesh castShadow position={[0, -0.53, 0.03]} geometry={GEO.shoe} material={mats.shoe} />
      </group>

      <group ref={torsoRef} position={[0, HIP_Y, 0]}>
        <mesh
          ref={torsoMeshRef}
          castShadow
          position={[0, 0.29, 0]}
          geometry={GEO.torso}
          material={mats.body}
        />
        <CharacterOutfit look={look} isHrd={isHrd} hasLanyard={hasLanyard} mats={mats} />

        <group ref={leftArmRef} position={[-0.39, SHOULDER_Y, 0]}>
          <mesh castShadow position={[0, -0.22, 0]} geometry={GEO.arm} material={mats.sleeve} />
          {isOjolSleeve && (
            <mesh position={[0, -0.38, 0]} geometry={GEO.cuff} material={mats.ojolBlack} />
          )}
          <mesh position={[0, -0.49, 0]} geometry={GEO.hand} material={mats.skin} />
          {ENABLE_CIGARETTE_PROP && hasCigarette && (
            <group position={[0.02, -0.52, 0.11]} rotation={[0.25, -0.15, 0]}>
              <mesh position={[0, 0, 0.02]} geometry={GEO.cigFilter} material={mats.cigFilter} />
              <mesh position={[0, 0, 0.105]} geometry={GEO.cigPaper} material={mats.shirtWhite} />
              <mesh position={[0, 0, 0.175]} geometry={GEO.cigEmber} material={mats.cigEmber} />
            </group>
          )}
        </group>
        <group ref={rightArmRef} position={[0.39, SHOULDER_Y, 0]}>
          <mesh castShadow position={[0, -0.22, 0]} geometry={GEO.arm} material={mats.sleeve} />
          {isOjolSleeve && (
            <mesh position={[0, -0.38, 0]} geometry={GEO.cuff} material={mats.ojolBlack} />
          )}
          <mesh position={[0, -0.49, 0]} geometry={GEO.hand} material={mats.skin} />
          {hasCoffeeCup && (
            <group position={[-0.02, -0.5, 0.13]} rotation={[0.75, 0, 0]}>
              <mesh geometry={GEO.cupBody} material={mats.shirtWhite} />
              <mesh position={[0, -0.005, 0]} geometry={GEO.cupSleeve} material={mats.cupSleeve} />
              <mesh position={[0, 0.095, 0]} geometry={GEO.cupLid} material={mats.cupLid} />
            </group>
          )}
          {hasBroom && (
            <group position={[0, -0.5, 0.15]} rotation={[0.55, 0, 0.1]}>
              <mesh position={[0, -0.15, 0]} geometry={GEO.broomHandle} material={mats.broomHandle} />
              <mesh position={[0, -0.82, 0]} geometry={GEO.broomCollar} material={mats.broomCollar} />
              <mesh position={[0, -0.96, 0]} geometry={GEO.broomBristles} material={mats.broomBristles} />
            </group>
          )}
        </group>

        <group ref={headRef} position={[0, HEAD_CENTER_Y, 0]}>
          <mesh castShadow geometry={GEO.head} material={headMaterials} />
          <CharacterHair look={look} isHrd={isHrd} mats={mats} />
          {hasBlush && (
            <group>
              <mesh
                position={[-0.142, -0.042, 0.232]}
                scale={[0.82, 0.56, 0.22]}
                geometry={GEO.blush}
                material={BLUSH_MAT}
              />
              <mesh
                position={[0.142, -0.042, 0.232]}
                scale={[0.82, 0.56, 0.22]}
                geometry={GEO.blush}
                material={BLUSH_MAT}
              />
            </group>
          )}
        </group>
      </group>
    </group>
  );
}
