import * as THREE from 'three';
import type { CommissionerInfo } from '../types/game';

export type FaceMood =
  | 'applicant'
  | 'happy'
  | 'panic'
  | 'working'
  | 'intern'
  | 'hrd_calm'
  | 'hrd_annoyed'
  | 'hrd_angry'
  | 'hrd_ordal';

function finalizeTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function getInitials(name: string): string {
  const clean = name.replace(/^@/, '').trim();
  if (!clean) return 'SC';
  const parts = clean.split(/[_\s.-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export interface FaceStyle {
  /** Female faces get lashes + lip tint. */
  feminine?: boolean;
}

export function createFaceTexture(
  mood: FaceMood,
  skinColor = '#fcd5b0',
  eyesClosed = false,
  mouthOpen = false,
  style: FaceStyle = {}
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Skin base
  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle cheek blush for bright Roblox style
  if (mood === 'happy' || mood === 'hrd_ordal') {
    ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
    ctx.beginPath();
    ctx.ellipse(58, 152, 22, 12, 0, 0, Math.PI * 2);
    ctx.ellipse(198, 152, 22, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const isHrd = mood.startsWith('hrd_');

  // Eyes
  if (eyesClosed) {
    // Blink frame: closed eyes as short arcs at the same eye centers (82/174, y=118)
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    for (const cx of [82, 174]) {
      ctx.beginPath();
      ctx.arc(cx, 110, 14, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  } else if (mood === 'panic') {
    // Wide scared eyes
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(82, 118, 24, 0, Math.PI * 2);
    ctx.arc(174, 118, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(82, 118, 8, 0, Math.PI * 2);
    ctx.arc(174, 118, 8, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.ellipse(82, 118, 13, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(174, 118, 13, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eye catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(77, 111, 5, 0, Math.PI * 2);
    ctx.arc(169, 111, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyebrows
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';

  if (mood === 'hrd_angry' || mood === 'hrd_annoyed') {
    ctx.beginPath();
    ctx.moveTo(54, 78);
    ctx.lineTo(104, 96);
    ctx.moveTo(202, 78);
    ctx.lineTo(152, 96);
    ctx.stroke();
  } else if (mood === 'hrd_calm') {
    ctx.beginPath();
    ctx.moveTo(56, 84);
    ctx.lineTo(104, 90);
    ctx.moveTo(200, 84);
    ctx.lineTo(152, 90);
    ctx.stroke();
  } else if (mood === 'panic') {
    ctx.beginPath();
    ctx.moveTo(56, 86);
    ctx.lineTo(96, 72);
    ctx.moveTo(200, 86);
    ctx.lineTo(160, 72);
    ctx.stroke();
  } else if (mood === 'intern') {
    ctx.beginPath();
    ctx.moveTo(58, 92);
    ctx.lineTo(100, 82);
    ctx.moveTo(198, 92);
    ctx.lineTo(156, 82);
    ctx.stroke();
  }

  // HRD rectangular dark-rimmed glasses
  if (isHrd) {
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 7;
    ctx.fillStyle =
      mood === 'hrd_ordal' ? 'rgba(250, 204, 21, 0.22)' : 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(46, 94, 70, 44);
    ctx.strokeRect(46, 94, 70, 44);
    ctx.fillRect(140, 94, 70, 44);
    ctx.strokeRect(140, 94, 70, 44);
    ctx.beginPath();
    ctx.moveTo(116, 112);
    ctx.lineTo(140, 112);
    ctx.stroke();
  }

  // Eyelashes for feminine faces (only when eyes open)
  if (style.feminine && !eyesClosed && mood !== 'panic') {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(66, 104);
    ctx.lineTo(58, 96);
    ctx.moveTo(98, 104);
    ctx.lineTo(106, 96);
    ctx.moveTo(158, 104);
    ctx.lineTo(150, 96);
    ctx.moveTo(190, 104);
    ctx.lineTo(198, 96);
    ctx.stroke();
  }

  // Mouth
  const lipColor = style.feminine ? '#be123c' : '#18181b';
  ctx.strokeStyle = lipColor;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  if (mouthOpen) {
    // Talking frame: open mouth sized by mood
    const wide = mood === 'hrd_angry' || mood === 'panic';
    const happy = mood === 'happy' || mood === 'hrd_ordal';
    ctx.fillStyle = '#7f1d1d';
    ctx.strokeStyle = lipColor;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(128, 176, wide ? 34 : happy ? 30 : 24, wide ? 24 : 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Teeth + tongue
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(110, 162, 36, 7);
    ctx.fillStyle = '#f472b6';
    ctx.beginPath();
    ctx.ellipse(128, 187, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'happy' || mood === 'hrd_ordal') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(128, 166, 36, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (mood === 'panic') {
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(128, 184, 24, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (mood === 'hrd_angry') {
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.rect(86, 166, 84, 28);
    ctx.fill();
    ctx.stroke();
    // Gritted teeth line
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(92, 180);
    ctx.lineTo(164, 180);
    ctx.stroke();
  } else if (mood === 'hrd_annoyed' || mood === 'hrd_calm') {
    ctx.beginPath();
    ctx.moveTo(92, 180);
    ctx.quadraticCurveTo(128, 168, 164, 182);
    ctx.stroke();
  } else if (mood === 'intern') {
    ctx.beginPath();
    ctx.moveTo(96, 180);
    ctx.lineTo(160, 174);
    ctx.stroke();
  } else {
    // Applicant / working confident smile
    ctx.beginPath();
    ctx.arc(128, 162, 28, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  }

  // Extra detail: sweat drop for panic, anger vein for hrd_angry
  if (mood === 'panic') {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(214, 54);
    ctx.quadraticCurveTo(234, 88, 214, 102);
    ctx.quadraticCurveTo(194, 88, 214, 54);
    ctx.fill();
  }

  if (mood === 'hrd_angry') {
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(196, 42);
    ctx.lineTo(206, 56);
    ctx.lineTo(194, 68);
    ctx.moveTo(222, 44);
    ctx.lineTo(212, 58);
    ctx.lineTo(224, 70);
    ctx.stroke();
  }

  return finalizeTexture(canvas);
}

export function createSignTexture(options: {
  title: string;
  subtitle?: string;
  bg: string;
  fg: string;
  border?: string;
  width?: number;
  height?: number;
}): THREE.CanvasTexture {
  const width = options.width ?? 512;
  const height = options.height ?? 192;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = options.bg;
  ctx.fillRect(0, 0, width, height);

  if (options.border) {
    ctx.strokeStyle = options.border;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, width - 14, height - 14);
  }

  ctx.fillStyle = options.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (options.subtitle) {
    ctx.font = `900 ${Math.round(height * 0.34)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(options.title, width / 2, height * 0.41, width - 40);

    ctx.font = `700 ${Math.round(height * 0.16)}px system-ui, -apple-system, sans-serif`;
    ctx.globalAlpha = 0.88;
    ctx.fillText(options.subtitle, width / 2, height * 0.74, width - 40);
    ctx.globalAlpha = 1;
  } else {
    ctx.font = `900 ${Math.round(height * 0.40)}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(options.title, width / 2, height / 2, width - 40);
  }

  return finalizeTexture(canvas);
}

export function createCommissionerTexture(
  commissioner: CommissionerInfo | null
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;

  // Royal velvet & gold executive portrait backdrop
  const grad = ctx.createRadialGradient(256, 168, 18, 256, 180, 330);
  grad.addColorStop(0, commissioner ? '#991b1b' : '#1e293b');
  grad.addColorStop(0.6, commissioner ? '#450a0a' : '#0f172a');
  grad.addColorStop(1, '#07090f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 360);

  // Sunburst rays behind the medallion
  ctx.save();
  ctx.translate(256, 168);
  ctx.fillStyle = commissioner ? 'rgba(250, 204, 21, 0.20)' : 'rgba(148, 163, 184, 0.09)';
  for (let i = 0; i < 18; i++) {
    ctx.rotate((Math.PI * 2) / 18);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-16, -250);
    ctx.lineTo(16, -250);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Ornate triple gold inner border with corner rosettes
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 9;
  ctx.strokeRect(12, 12, 488, 336);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(24, 24, 464, 312);

  ctx.fillStyle = '#fde047';
  for (const [cx, cy] of [
    [24, 24],
    [488, 24],
    [24, 336],
    [488, 336],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top gold title plaque
  const plaqueGrad = ctx.createLinearGradient(52, 24, 460, 74);
  plaqueGrad.addColorStop(0, '#eab308');
  plaqueGrad.addColorStop(0.5, '#fef08a');
  plaqueGrad.addColorStop(1, '#ca8a04');
  ctx.fillStyle = plaqueGrad;
  ctx.fillRect(52, 24, 408, 46);
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 3;
  ctx.strokeRect(52, 24, 408, 46);

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 27px system-ui, -apple-system, sans-serif';
  ctx.fillText('👑 KOMISARIS UTAMA 👑', 256, 48);

  // Outer gold laurel ring around avatar medallion
  ctx.beginPath();
  ctx.arc(256, 162, 68, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ca8a04';
  ctx.stroke();

  // Avatar medallion
  const avatarGrad = ctx.createLinearGradient(196, 102, 316, 222);
  if (commissioner) {
    avatarGrad.addColorStop(0, '#f59e0b');
    avatarGrad.addColorStop(0.5, '#dc2626');
    avatarGrad.addColorStop(1, '#7f1d1d');
  } else {
    avatarGrad.addColorStop(0, '#334155');
    avatarGrad.addColorStop(1, '#1e293b');
  }

  ctx.fillStyle = avatarGrad;
  ctx.beginPath();
  ctx.arc(256, 162, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#fde047';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px system-ui, -apple-system, sans-serif';
  ctx.fillText(commissioner ? getInitials(commissioner.displayName) : '?', 256, 165);

  // Name & luxury coin status pill
  ctx.fillStyle = commissioner ? '#fef08a' : '#cbd5e1';
  ctx.font = '900 32px system-ui, -apple-system, sans-serif';
  const label = commissioner ? `@${commissioner.displayName}` : 'KURSI KOMISARIS KOSONG';
  ctx.fillText(label, 256, 258, 444);

  ctx.fillStyle = commissioner ? 'rgba(234, 179, 8, 0.22)' : 'rgba(51, 65, 85, 0.45)';
  ctx.fillRect(46, 286, 420, 38);
  ctx.strokeStyle = commissioner ? '#facc15' : '#475569';
  ctx.lineWidth = 2;
  ctx.strokeRect(46, 286, 420, 38);

  ctx.fillStyle = commissioner ? '#fde68a' : '#94a3b8';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  const sub = commissioner
    ? commissioner.badgeLabel ?? `KOMISARIS UTAMA SCBD • ${commissioner.totalCoins} COINS`
    : 'KIRIM BUKET / PHK MASSAL JADI KOMISARIS!';
  ctx.fillText(sub, 256, 306, 404);

  return finalizeTexture(canvas);
}

export function createCvCardTexture(
  username: string,
  comment: string,
  shirtColor: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 220;
  const ctx = canvas.getContext('2d')!;

  // White/dark crisp card
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 220);

  // Top colored stripe
  ctx.fillStyle = shirtColor;
  ctx.fillRect(0, 0, 512, 46);

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 212);

  // Badge label
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('CV PELAMAR • PT. MAJU MUNDUR SCBD', 20, 25);

  // Avatar circle
  ctx.fillStyle = shirtColor;
  ctx.beginPath();
  ctx.arc(70, 128, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(getInitials(username), 70, 131);

  // Username & comment
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 32px system-ui, -apple-system, sans-serif';
  ctx.fillText(`@${username}`, 132, 102, 355);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  const snippet = comment.length > 34 ? `${comment.slice(0, 33)}…` : comment;
  ctx.fillText(`"${snippet}"`, 132, 152, 355);

  return finalizeTexture(canvas);
}

export function createNameplateTexture(username: string, roleLabel: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 80);
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 74);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`@${username}`, 128, 30, 232);

  ctx.fillStyle = '#4ade80';
  ctx.font = '700 16px system-ui, -apple-system, sans-serif';
  ctx.fillText(roleLabel, 128, 58, 232);

  return finalizeTexture(canvas);
}

export function createFollowerNameplateTexture(username: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  // Royal SCBD blue-navy background with double blue-gold border
  const bgGrad = ctx.createLinearGradient(0, 0, 320, 96);
  bgGrad.addColorStop(0, '#0f172a');
  bgGrad.addColorStop(0.55, '#1e3a8a');
  bgGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 320, 96);

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 7;
  ctx.strokeRect(3.5, 3.5, 313, 89);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(10, 10, 300, 76);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 27px system-ui, -apple-system, sans-serif';
  const cleanName = username.replace(/^@+/, '');
  ctx.fillText(`⭐ @${cleanName}`, 160, 36, 286);

  ctx.fillStyle = '#fde047';
  ctx.font = '800 17px system-ui, -apple-system, sans-serif';
  ctx.fillText('ANAK BARU SCBD', 160, 68, 286);

  return finalizeTexture(canvas);
}

// ---------------------------------------------------------------------------
// Static procedural textures. Cached at module level and never disposed:
// the set is small and bounded (a few palettes), shared by every mesh.
// ---------------------------------------------------------------------------
const staticTexCache = new Map<string, THREE.CanvasTexture>();

function cachedTex(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let tex = staticTexCache.get(key);
  if (!tex) {
    tex = make();
    staticTexCache.set(key, tex);
  }
  return tex;
}

export function getFaceTexture(
  mood: FaceMood,
  skinColor = '#fcd5b0',
  eyesClosed = false,
  mouthOpen = false,
  style: FaceStyle = {}
): THREE.CanvasTexture {
  const femKey = style.feminine ? '1' : '0';
  const eyeKey = eyesClosed ? '1' : '0';
  const mouthKey = mouthOpen ? '1' : '0';
  return cachedTex(`face|${mood}|${skinColor}|${eyeKey}|${mouthKey}|${femKey}`, () =>
    createFaceTexture(mood, skinColor, eyesClosed, mouthOpen, style)
  );
}

/** Simple kawung/parang-style batik tile. */
export function getBatikTexture(base: string, ink: string): THREE.CanvasTexture {
  return cachedTex(`batik|${base}|${ink}`, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 128, 128);

    // Kawung: four petals around each grid point
    ctx.fillStyle = ink;
    for (let gx = 0; gx <= 128; gx += 32) {
      for (let gy = 0; gy <= 128; gy += 32) {
        for (let k = 0; k < 4; k++) {
          const a = (Math.PI / 2) * k + Math.PI / 4;
          ctx.beginPath();
          ctx.ellipse(gx + Math.cos(a) * 8, gy + Math.sin(a) * 8, 7, 3.5, a, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Diagonal parang bands
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 3;
    for (let o = -128; o < 256; o += 32) {
      ctx.beginPath();
      ctx.moveTo(o + 16, 0);
      ctx.lineTo(o + 16 + 128, 128);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Gold dots
    ctx.fillStyle = '#fbbf24';
    for (let gx = 16; gx < 128; gx += 32) {
      for (let gy = 16; gy < 128; gy += 32) {
        ctx.beginPath();
        ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = finalizeTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.4, 1.4);
    return tex;
  });
}

/** Dusk-to-night SCBD skyline with lit skyscraper windows & glass sheen. */
export function getSkylineTexture(): THREE.CanvasTexture {
  return cachedTex('skyline_scbd_v2', () => {
    const W = 768;
    const H = 768;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // Rich Jakarta SCBD twilight-to-night sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b1026');
    sky.addColorStop(0.32, '#1e1b4b');
    sky.addColorStop(0.58, '#4c1d95');
    sky.addColorStop(0.80, '#c2410c');
    sky.addColorStop(1, '#fbbf24');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Crisp stars in upper twilight sky
    let seed = 19;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 75; i++) {
      const sz = rnd() > 0.75 ? 3 : 2;
      ctx.fillRect(rnd() * W, rnd() * H * 0.42, sz, sz);
    }

    // Warm sunset glow orb on horizon
    const glow = ctx.createRadialGradient(W * 0.62, H * 0.74, 10, W * 0.62, H * 0.74, 240);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.75)');
    glow.addColorStop(0.5, 'rgba(249, 115, 22, 0.32)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Three depth layers of SCBD skyscrapers
    const layers = [
      { color: '#2e1065', trim: '#4c1d95', minH: 0.30, maxH: 0.56, lit: 0.24, step: 72 },
      { color: '#17153b', trim: '#38bdf8', minH: 0.42, maxH: 0.74, lit: 0.42, step: 86 },
      { color: '#090d1a', trim: '#facc15', minH: 0.48, maxH: 0.84, lit: 0.54, step: 96 },
    ];

    for (const layer of layers) {
      let x = -12;
      while (x < W) {
        const w = layer.step * (0.72 + rnd() * 0.55);
        const h = H * (layer.minH + rnd() * (layer.maxH - layer.minH));
        const top = H - h;

        ctx.fillStyle = layer.color;
        ctx.fillRect(x, top, w, h);

        // Crown neon accent strip on SCBD towers
        ctx.fillStyle = layer.trim;
        ctx.fillRect(x + 3, top + 3, w - 6, 4);

        // Spire + red aviation beacon on tall towers
        if (h > H * 0.68) {
          ctx.fillStyle = '#475569';
          ctx.fillRect(x + w / 2 - 2, top - 34, 4, 34);
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(x + w / 2, top - 36, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Illuminated office window grid
        for (let wy = top + 16; wy < H - 14; wy += 16) {
          for (let wx = x + 8; wx < x + w - 12; wx += 13) {
            if (rnd() < layer.lit) {
              const r = rnd();
              ctx.fillStyle = r < 0.62 ? '#fef08a' : r < 0.86 ? '#7dd3fc' : '#f9a8d4';
              ctx.fillRect(wx, wy, 7, 9);
            }
          }
        }

        x += w + 8 + rnd() * 14;
      }
    }

    // Subtle diagonal glass reflection streaks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(W * 0.12, 0);
    ctx.lineTo(W * 0.48, H);
    ctx.moveTo(W * 0.58, 0);
    ctx.lineTo(W * 0.94, H);
    ctx.stroke();

    return finalizeTexture(canvas);
  });
}

/** Wide panoramic dusk/night SCBD skyline for the giant back window. */
export function getPanoramaSkylineTexture(): THREE.CanvasTexture {
  return cachedTex('skyline_panorama_v1', () => {
    const W = 1536;
    const H = 896;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b1026');
    sky.addColorStop(0.3, '#1e1b4b');
    sky.addColorStop(0.55, '#5b21b6');
    sky.addColorStop(0.78, '#ea580c');
    sky.addColorStop(1, '#fcd34d');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    let seed = 41;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 140; i++) {
      const sz = rnd() > 0.8 ? 3 : 2;
      ctx.fillRect(rnd() * W, rnd() * H * 0.4, sz, sz);
    }

    const glow = ctx.createRadialGradient(W * 0.68, H * 0.76, 10, W * 0.68, H * 0.76, 360);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.8)');
    glow.addColorStop(0.5, 'rgba(249, 115, 22, 0.3)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const layers = [
      { color: '#2e1065', trim: '#7c3aed', minH: 0.26, maxH: 0.5, lit: 0.22, step: 70 },
      { color: '#17153b', trim: '#38bdf8', minH: 0.36, maxH: 0.66, lit: 0.4, step: 84 },
      { color: '#090d1a', trim: '#facc15', minH: 0.42, maxH: 0.8, lit: 0.52, step: 96 },
    ];

    for (const layer of layers) {
      let x = -12;
      while (x < W) {
        const w = layer.step * (0.7 + rnd() * 0.6);
        const h = H * (layer.minH + rnd() * (layer.maxH - layer.minH));
        const top = H - h;
        ctx.fillStyle = layer.color;
        ctx.fillRect(x, top, w, h);
        ctx.fillStyle = layer.trim;
        ctx.fillRect(x + 3, top + 3, w - 6, 4);

        if (h > H * 0.62) {
          ctx.fillStyle = '#475569';
          ctx.fillRect(x + w / 2 - 2, top - 38, 4, 38);
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(x + w / 2, top - 40, 5, 0, Math.PI * 2);
          ctx.fill();
        }

        for (let wy = top + 16; wy < H - 12; wy += 16) {
          for (let wx = x + 8; wx < x + w - 12; wx += 13) {
            if (rnd() < layer.lit) {
              const r = rnd();
              ctx.fillStyle = r < 0.62 ? '#fef08a' : r < 0.86 ? '#7dd3fc' : '#f9a8d4';
              ctx.fillRect(wx, wy, 7, 9);
            }
          }
        }
        x += w + 8 + rnd() * 14;
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(W * 0.08, 0);
    ctx.lineTo(W * 0.3, H);
    ctx.moveTo(W * 0.55, 0);
    ctx.lineTo(W * 0.77, H);
    ctx.stroke();

    return finalizeTexture(canvas);
  });
}

/** Light oak plank flooring for the open-plan hall. */
export function getWoodFloorTexture(): THREE.CanvasTexture {
  return cachedTex('wood_floor_v1', () => {
    const S = 512;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    const tones = ['#e7c9a0', '#dfbd8f', '#ecd3ad', '#d9b483', '#e3c496'];
    const rows = 8;
    const rowH = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = r % 2 === 0 ? 0 : -S * 0.35;
      while (x < S) {
        const plankW = S * (0.45 + rnd() * 0.35);
        ctx.fillStyle = tones[Math.floor(rnd() * tones.length)];
        ctx.fillRect(x, r * rowH, plankW, rowH);

        ctx.strokeStyle = 'rgba(146, 64, 14, 0.12)';
        ctx.lineWidth = 1.5;
        for (let g = 0; g < 3; g++) {
          const gy = r * rowH + 8 + rnd() * (rowH - 16);
          ctx.beginPath();
          ctx.moveTo(x + 6, gy);
          ctx.quadraticCurveTo(x + plankW / 2, gy + (rnd() - 0.5) * 6, x + plankW - 6, gy);
          ctx.stroke();
        }

        ctx.fillStyle = 'rgba(120, 53, 15, 0.35)';
        ctx.fillRect(x + plankW - 2, r * rowH, 2, rowH);
        x += plankW;
      }
      ctx.fillStyle = 'rgba(120, 53, 15, 0.4)';
      ctx.fillRect(0, r * rowH, S, 2);
    }

    const tex = finalizeTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 3);
    return tex;
  });
}

/** Modern architectural porcelain floor tile texture (subtle grout & warm sheen). */
export function getOfficeFloorTexture(): THREE.CanvasTexture {
  return cachedTex('office_floor_v1', () => {
    const S = 256;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, S, S);

    // Subtle alternating porcelain tile sheen (2x2 tiles per repeat)
    const half = S / 2;
    ctx.fillStyle = '#e8eef5';
    ctx.fillRect(0, 0, half, half);
    ctx.fillRect(half, half, half, half);

    // Soft diagonal marble vein hint
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(18, 42);
    ctx.lineTo(96, 110);
    ctx.moveTo(148, 162);
    ctx.lineTo(234, 218);
    ctx.stroke();

    // Clean architectural grout lines
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, S - 3, S - 3);
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, S);
    ctx.moveTo(0, half);
    ctx.lineTo(S, half);
    ctx.stroke();

    const tex = finalizeTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 4);
    return tex;
  });
}

/** Executive SCBD area rug texture under the HRD interview station. */
export function getOfficeRugTexture(): THREE.CanvasTexture {
  return cachedTex('office_rug_v1', () => {
    const W = 512;
    const H = 320;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(0.5, '#1e3a5f');
    grad.addColorStop(1, '#172554');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle woven geometric diamond grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = 2;
    for (let x = -H; x < W + H; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + H, H);
      ctx.moveTo(x + H, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    // Double gold & cyan executive border
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, W - 24, H - 24);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    return finalizeTexture(canvas);
  });
}

/** Yellow/black hazard stripe strip with an optional caption. */
export function getHazardTexture(label?: string): THREE.CanvasTexture {
  return cachedTex(`hazard|${label ?? ''}`, () => {
    const W = 1024;
    const H = 96;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0a0a0a';
    for (let x = -H; x < W + H; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x + 32, H);
      ctx.lineTo(x + 32 + H, 0);
      ctx.lineTo(x + H, 0);
      ctx.closePath();
      ctx.fill();
    }
    if (label) {
      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(W * 0.17, 12, W * 0.66, H - 24);
      ctx.fillStyle = '#facc15';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 46px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, W / 2, H / 2 + 2, W * 0.62);
    }
    return finalizeTexture(canvas);
  });
}

/** Glowing neon lettering on a transparent background. */
export function getNeonTexture(text: string, color: string): THREE.CanvasTexture {
  return cachedTex(`neon|${text}|${color}`, () => {
    const W = 1024;
    const H = 160;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 92px system-ui, -apple-system, sans-serif';
    ctx.shadowColor = color;
    ctx.shadowBlur = 28;
    ctx.fillStyle = color;
    ctx.fillText(text, W / 2, H / 2, W - 40);
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, W / 2, H / 2, W - 40);
    return finalizeTexture(canvas);
  });
}
