import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/gameStore';
import {
  ACTION_HOLD_HALL,
  ACTION_HOLD_REJECT,
  ACTION_HOLD_WALK,
  CAM_ACTION_HALL_FOV,
  CAM_ACTION_HALL_POS,
  CAM_ACTION_HALL_TARGET,
  CAM_ACTION_REJECT_FOV,
  CAM_ACTION_REJECT_POS,
  CAM_ACTION_REJECT_TARGET,
  CAM_ACTION_WALK_FOV,
  CAM_ACTION_WALK_POS,
  CAM_ACTION_WALK_TARGET,
  CAM_APPLICANT_FOV,
  CAM_APPLICANT_POS,
  CAM_APPLICANT_TARGET,
  CAM_BOUQUET_FOV,
  CAM_BOUQUET_POS,
  CAM_BOUQUET_TARGET,
  CAM_HRD_BALCONY_FOV,
  CAM_HRD_BALCONY_POS,
  CAM_HRD_BALCONY_TARGET,
  CAM_HRD_BREAK_WALK_FOV,
  CAM_HRD_BREAK_WALK_POS,
  CAM_HRD_BREAK_WALK_TARGET,
  CAM_HRD_FOV,
  CAM_HRD_POS,
  CAM_HRD_TARGET,
  CAM_INTERVIEW_STAGE_FOV,
  CAM_INTERVIEW_STAGE_POS,
  CAM_INTERVIEW_STAGE_TARGET,
  CUBICLE_SLOTS,
} from '../../scene/layoutConstants';
import type { StageFxType, TurnOutcomeType } from '../../types/game';

export interface ShakeSignal {
  id: string;
  intensity: number;
}

export type CameraMode =
  | 'INTERVIEW_STAGE'
  | 'CLOSEUP_APPLICANT'
  | 'CLOSEUP_HRD'
  | 'HRD_BREAK_WALK'
  | 'HRD_BALCONY'
  | 'BOUQUET'
  | 'SPILL_CUBICLE'
  | 'ACTION_FOCUS';

export type ActionFocusKind = 'REJECT' | 'WALK_HALL' | 'HALL_CHAOS';

interface CameraShotPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

function resolveActionFocusFromFx(
  fxType: StageFxType
): { kind: ActionFocusKind; holdSec: number } | null {
  switch (fxType) {
    case 'rejected_trapdoor':
    case 'rejected_eject':
    case 'rejected_giant_fist':
    case 'rejected_cv_crush':
    case 'rejected_crane_hook':
    case 'rejected_tornado_spin':
    case 'rejected_ufo_abduct':
    case 'rejected_bowling_strike':
      return { kind: 'REJECT', holdSec: ACTION_HOLD_REJECT };
    case 'hired':
    case 'ordal':
    case 'magang_unpaid':
      return { kind: 'WALK_HALL', holdSec: ACTION_HOLD_WALK };
    case 'spill_aib':
    case 'phk_massal':
      return { kind: 'HALL_CHAOS', holdSec: ACTION_HOLD_HALL };
    default:
      return null;
  }
}

function resolveActionFocusFromOutcome(outcome?: TurnOutcomeType | null): ActionFocusKind {
  switch (outcome) {
    case 'REJECTED_TRAPDOOR':
    case 'REJECTED_EJECT':
    case 'REJECTED_GIANT_FIST':
    case 'REJECTED_CV_CRUSH':
    case 'REJECTED_CRANE_HOOK':
    case 'REJECTED_TORNADO_SPIN':
    case 'REJECTED_UFO_ABDUCT':
    case 'REJECTED_BOWLING_STRIKE':
      return 'REJECT';
    case 'SPILL_AIB':
    case 'PHK_MASSAL':
      return 'HALL_CHAOS';
    case 'HIRED':
    case 'ORDAL_HIRED':
    case 'MAGANG_UNPAID':
    default:
      return 'WALK_HALL';
  }
}

/**
 * Active TTS speaker derived from `dialogueBanner` and `activeTurn`.
 * Returns null during PREPARING, OUTCOME, or Idle so lip-flap and close-up
 * cameras stop immediately when outcome physics/stamps trigger.
 */
export function useActiveSpeaker(): 'APPLICANT' | 'HRD' | null {
  return useGameStore((s) => {
    if (!s.dialogueBanner) return null;
    if (s.dialogueBanner.speaker === 'SYSTEM') return null; // interkom pengumuman: mulut HRD diam
    if (s.activeTurn?.phase === 'OUTCOME' || s.activeTurn?.phase === 'PREPARING') {
      return null;
    }
    return s.dialogueBanner.speaker;
  });
}

/**
 * Shared reactive camera mode selector so scene props (e.g. CV card visibility)
 * stay synchronized with the active camera angle.
 *
 * - `INTERVIEW_STAGE`: Default during Idle, Applicant walk-in, PREPARING, and turn pauses.
 * - `CLOSEUP_APPLICANT`: While Applicant TTS is speaking (including `ORDAL`).
 * - `CLOSEUP_HRD`: While Ibu HRD TTS is speaking (including friendly `ORDAL`).
 * - `ACTION_FOCUS`: While outcome / gift FX executes (`REJECT`, `WALK_HALL`, `HALL_CHAOS`).
 */
export function useDesiredCameraMode(): CameraMode {
  return useGameStore((s) => {
    // Dedicated camera angles for the HRD Periodic Break cycle (zero white ceiling)
    if (s.hrdBreakVisual) {
      switch (s.hrdBreakVisual.phase) {
        case 'ANNOUNCE_BREAK':
        case 'RETURN_ANNOUNCE':
          return 'CLOSEUP_HRD';
        case 'WALK_TO_BALCONY':
        case 'CHILL_AT_BALCONY':
          return 'HRD_BALCONY';
        case 'WALK_TO_PANTRY':
        case 'TAKE_DRINK':
        case 'WALK_BACK_TO_DESK':
          return 'HRD_BREAK_WALK';
      }
    }

    // Bouquet Salting: sorot close-up normal ke Bu HRD selama fase terkejut, makasih, & flying kiss (tanpa zoom-out)
    if (s.bouquetVisual && s.bouquetVisual.phase !== 'idle') {
      return 'CLOSEUP_HRD';
    }

    // Spill Aib Intercom: focus directly onto target cubicle employee (or hall if Karma Cepu)
    if (s.spillCameraFocus !== null) {
      return s.spillCameraFocus.cubicleIndex >= 0 ? 'SPILL_CUBICLE' : 'ACTION_FOCUS';
    }

    const phase = s.activeTurn?.phase;

    // Immediately pull back out of CLOSEUP_HRD during preOutcomeZoom (~300ms before trap starts)
    // and keep ACTION_FOCUS throughout the OUTCOME animation so traps are never clipped.
    if (s.preOutcomeZoom || phase === 'OUTCOME') return 'ACTION_FOCUS';
    if (!s.dialogueBanner) return 'INTERVIEW_STAGE';

    if (s.dialogueBanner.speaker === 'SYSTEM') {
      return 'INTERVIEW_STAGE';
    }

    if (s.dialogueBanner.speaker === 'APPLICANT') {
      if (!s.currentApplicant) return 'INTERVIEW_STAGE';
      const isSeated = s.seatedApplicantId === s.currentApplicant.id;
      return isSeated ? 'CLOSEUP_APPLICANT' : 'INTERVIEW_STAGE';
    }

    return 'CLOSEUP_HRD';
  });
}

function computeCubicleFocusShot(cubicleIndex: number): CameraShotPreset {
  const slot = CUBICLE_SLOTS[cubicleIndex];
  if (!slot) {
    return ACTION_SHOTS.HALL_CHAOS;
  }
  const [cx, , cz] = slot;
  return {
    pos: new THREE.Vector3(cx * 0.68, 3.05, cz + 3.55),
    target: new THREE.Vector3(cx, 0.96, cz + 0.05),
    fov: 42,
  };
}

const BASE_SHOTS: Record<
  Exclude<CameraMode, 'ACTION_FOCUS' | 'SPILL_CUBICLE'>,
  CameraShotPreset
> = {
  INTERVIEW_STAGE: {
    pos: new THREE.Vector3(...CAM_INTERVIEW_STAGE_POS),
    target: new THREE.Vector3(...CAM_INTERVIEW_STAGE_TARGET),
    fov: CAM_INTERVIEW_STAGE_FOV,
  },
  CLOSEUP_APPLICANT: {
    pos: new THREE.Vector3(...CAM_APPLICANT_POS),
    target: new THREE.Vector3(...CAM_APPLICANT_TARGET),
    fov: CAM_APPLICANT_FOV,
  },
  CLOSEUP_HRD: {
    pos: new THREE.Vector3(...CAM_HRD_POS),
    target: new THREE.Vector3(...CAM_HRD_TARGET),
    fov: CAM_HRD_FOV,
  },
  HRD_BREAK_WALK: {
    pos: new THREE.Vector3(...CAM_HRD_BREAK_WALK_POS),
    target: new THREE.Vector3(...CAM_HRD_BREAK_WALK_TARGET),
    fov: CAM_HRD_BREAK_WALK_FOV,
  },
  HRD_BALCONY: {
    pos: new THREE.Vector3(...CAM_HRD_BALCONY_POS),
    target: new THREE.Vector3(...CAM_HRD_BALCONY_TARGET),
    fov: CAM_HRD_BALCONY_FOV,
  },
  BOUQUET: {
    pos: new THREE.Vector3(...CAM_BOUQUET_POS),
    target: new THREE.Vector3(...CAM_BOUQUET_TARGET),
    fov: CAM_BOUQUET_FOV,
  },
};

const ACTION_SHOTS: Record<ActionFocusKind, CameraShotPreset> = {
  REJECT: {
    pos: new THREE.Vector3(...CAM_ACTION_REJECT_POS),
    target: new THREE.Vector3(...CAM_ACTION_REJECT_TARGET),
    fov: CAM_ACTION_REJECT_FOV,
  },
  WALK_HALL: {
    pos: new THREE.Vector3(...CAM_ACTION_WALK_POS),
    target: new THREE.Vector3(...CAM_ACTION_WALK_TARGET),
    fov: CAM_ACTION_WALK_FOV,
  },
  HALL_CHAOS: {
    pos: new THREE.Vector3(...CAM_ACTION_HALL_POS),
    target: new THREE.Vector3(...CAM_ACTION_HALL_TARGET),
    fov: CAM_ACTION_HALL_FOV,
  },
};

export function CameraRig({ shakeSignal }: { shakeSignal: ShakeSignal | null }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const desiredMode = useDesiredCameraMode();
  const activeSpeaker = useActiveSpeaker();
  const lastFxEvent = useGameStore((s) => s.lastFxEvent);
  const activeTurnId = useGameStore((s) => s.activeTurn?.turnId ?? null);
  const activeOutcome = useGameStore((s) => s.activeTurn?.outcome);
  const preOutcomeZoom = useGameStore((s) => s.preOutcomeZoom);
  const activeBreakId = useGameStore((s) => s.hrdBreakVisual?.breakId ?? null);
  const spillCameraFocus = useGameStore((s) => s.spillCameraFocus);
  const isBouquetCameraActive = useGameStore((s) =>
    Boolean(s.bouquetVisual && s.bouquetVisual.phase !== 'idle')
  );
  const stageCleanupNonce = useGameStore((s) => s.stageCleanupNonce);

  const shakeRef = useRef(0);
  const lastSignalIdRef = useRef<string | null>(null);
  const lastFxIdRef = useRef<string | null>(lastFxEvent?.id ?? null);
  const lastUnlockedTurnIdRef = useRef<string | null>(null);
  const prevBouquetActiveRef = useRef(false);
  const prevSpillFocusRef = useRef(false);
  const actionHoldUntilRef = useRef(0);
  const actionKindRef = useRef<ActionFocusKind>('WALK_HALL');
  const clockRef = useRef(0);

  const curPos = useRef(new THREE.Vector3(...CAM_INTERVIEW_STAGE_POS));
  const curTarget = useRef(new THREE.Vector3(...CAM_INTERVIEW_STAGE_TARGET));
  const curFov = useRef(CAM_INTERVIEW_STAGE_FOV);

  useEffect(() => {
    camera.position.copy(curPos.current);
    camera.lookAt(curTarget.current);
  }, [camera]);

  useEffect(() => {
    if (shakeSignal && shakeSignal.id !== lastSignalIdRef.current) {
      lastSignalIdRef.current = shakeSignal.id;
      shakeRef.current = Math.max(shakeRef.current, shakeSignal.intensity);
    }
  }, [shakeSignal]);

  // As soon as walk-in finishes and active TTS speaker begins for a new turn,
  // release any leftover ACTION_FOCUS hold timer from the previous turn's outcome.
  useEffect(() => {
    if (activeTurnId && activeSpeaker && activeTurnId !== lastUnlockedTurnIdRef.current) {
      lastUnlockedTurnIdRef.current = activeTurnId;
      actionHoldUntilRef.current = 0;
    }
  }, [activeTurnId, activeSpeaker]);

  // Clear any leftover ACTION_FOCUS hold & shake immediately on stage CLEANUP / Skip / HRD Break
  useEffect(() => {
    if (stageCleanupNonce > 0) {
      actionHoldUntilRef.current = 0;
      shakeRef.current = 0;
    }
  }, [stageCleanupNonce]);

  useEffect(() => {
    if (activeBreakId) {
      actionHoldUntilRef.current = 0;
    }
  }, [activeBreakId]);

  // Saat sequence buket selesai, pastikan tidak ada hold wide/action yang menahan kamera
  // agar CameraRig langsung kembali melacak activeSpeaker / INTERVIEW_STAGE secara normal.
  useEffect(() => {
    if (prevBouquetActiveRef.current && !isBouquetCameraActive) {
      actionHoldUntilRef.current = 0;
    }
    prevBouquetActiveRef.current = isBouquetCameraActive;
  }, [isBouquetCameraActive]);

  // Saat fokus kamera kubikel spill_aib selesai, bersihkan hold kamera agar kembali normal.
  useEffect(() => {
    const hasFocus = spillCameraFocus !== null;
    if (prevSpillFocusRef.current && !hasFocus) {
      actionHoldUntilRef.current = 0;
    }
    prevSpillFocusRef.current = hasFocus;
  }, [spillCameraFocus]);

  // Outcomes & manual FX test buttons -> enter dedicated ACTION_FOCUS sub-shot
  // (Non-blocking background FX such as Spill Aib during an active interview NEVER hijack the camera)
  useEffect(() => {
    if (!lastFxEvent || lastFxEvent.id === lastFxIdRef.current) return;
    lastFxIdRef.current = lastFxEvent.id;
    if (lastFxEvent.nonBlocking) return;
    const resolved = resolveActionFocusFromFx(lastFxEvent.type);
    if (resolved) {
      actionKindRef.current = resolved.kind;
      actionHoldUntilRef.current = Math.max(
        actionHoldUntilRef.current,
        clockRef.current + resolved.holdSec
      );
    }
  }, [lastFxEvent]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    clockRef.current = t;
    const dt = Math.min(delta, 0.1);

    const holdActive = t < actionHoldUntilRef.current;
    const mode: CameraMode =
      spillCameraFocus !== null
        ? spillCameraFocus.cubicleIndex >= 0
          ? 'SPILL_CUBICLE'
          : 'ACTION_FOCUS'
        : isBouquetCameraActive
          ? 'CLOSEUP_HRD'
          : holdActive
            ? 'ACTION_FOCUS'
            : desiredMode;

    let shot: CameraShotPreset;
    let lambda = 5.4;

    if (mode === 'SPILL_CUBICLE') {
      shot = computeCubicleFocusShot(spillCameraFocus?.cubicleIndex ?? 0);
      lambda = 5.8;
    } else if (mode === 'ACTION_FOCUS') {
      const kind =
        spillCameraFocus !== null && spillCameraFocus.cubicleIndex < 0
          ? 'HALL_CHAOS'
          : holdActive
            ? actionKindRef.current
            : resolveActionFocusFromOutcome(preOutcomeZoom ?? activeOutcome);
      shot = ACTION_SHOTS[kind];
      // Fast zoom-out damping (lambda 13) so coming out of CLOSEUP_HRD settles >98%
      // within ~300ms before the 3D reject trap / outcome animation begins.
      lambda = preOutcomeZoom ? 13.5 : kind === 'REJECT' ? 11.5 : 6.4;
    } else {
      shot = BASE_SHOTS[mode];
      lambda =
        mode === 'HRD_BREAK_WALK' || mode === 'HRD_BALCONY' || mode === 'BOUQUET'
          ? 4.6
          : mode === 'INTERVIEW_STAGE'
            ? 6.5
            : 5.8;
    }

    const p = curPos.current;
    const tg = curTarget.current;

    p.x = THREE.MathUtils.damp(p.x, shot.pos.x, lambda, dt);
    p.y = THREE.MathUtils.damp(p.y, shot.pos.y, lambda, dt);
    p.z = THREE.MathUtils.damp(p.z, shot.pos.z, lambda, dt);
    tg.x = THREE.MathUtils.damp(tg.x, shot.target.x, lambda, dt);
    tg.y = THREE.MathUtils.damp(tg.y, shot.target.y, lambda, dt);
    tg.z = THREE.MathUtils.damp(tg.z, shot.target.z, lambda, dt);

    const nextFov = THREE.MathUtils.damp(curFov.current, shot.fov, lambda, dt);
    if (Math.abs(nextFov - camera.fov) > 0.001) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    curFov.current = nextFov;

    // Subtle breathing handheld drift on close-ups keeps portrait framing lively.
    const isCloseup = mode === 'CLOSEUP_APPLICANT' || mode === 'CLOSEUP_HRD';
    const drift = isCloseup ? 0.016 : 0;
    let sx = Math.sin(t * 0.95) * drift;
    let sy = Math.cos(t * 0.75) * drift;
    let sz = 0;

    // Layer camera shake (`hrd_rage`, `phk_massal`, 6 reject impacts) with smooth exponential decay.
    if (shakeRef.current > 0.003) {
      const amp = shakeRef.current * (isCloseup ? 0.5 : 1);
      sx += Math.sin(t * 46) * amp;
      sy += Math.cos(t * 52) * amp * 0.72;
      sz += Math.sin(t * 38) * amp * 0.38;
      shakeRef.current *= Math.exp(-5.6 * dt);
    } else {
      shakeRef.current = 0;
    }

    camera.position.set(p.x + sx, p.y + sy, p.z + sz);
    camera.lookAt(tg);
  });

  return null;
}
