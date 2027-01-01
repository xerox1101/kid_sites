import * as THREE from 'three';
import type {
  AnimalArchetype,
  AnimalEntity,
  AnimalSpecies,
  AnimalTeam,
  FaceMood,
  ForestArchetype,
  PowerUpPickup,
  PowerUpType,
  Projectile,
  TeamMode,
  TierConfig,
} from './types';
import type { ForestWorld, LoadedModels } from './world';
import { ACORN_SHIELD_MAX, AMMO_CONFIGS, ARENA_HALF_SIZE, BIOMES, GRAVITY, POWERUP_CONFIGS } from './config';
import { buildProceduralAnimalModel } from './biomeAnimals';

// Shared contact-shadow material
const contactShadowMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  uniforms: { uOpacity: { value: 0.42 } },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uOpacity;
    varying vec2 vUv;
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      float alpha = (1.0 - smoothstep(0.15, 1.0, d)) * uOpacity;
      gl_FragColor = vec4(0.03, 0.06, 0.04, alpha);
    }
  `,
});

const contactShadowGeo = new THREE.PlaneGeometry(1.6, 1.6);
contactShadowGeo.rotateX(-Math.PI / 2);

// Cache the 6 expressive cartoon face textures so all animals share them cleanly!
const faceTextures: Partial<Record<FaceMood, THREE.CanvasTexture>> = {};

function getFaceTexture(mood: FaceMood): THREE.CanvasTexture {
  if (faceTextures[mood]) return faceTextures[mood]!;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  if (mood === 'puffy_panic') {
    // Bright puffy rosy red panicked cheeks + dizzy spiral eyes + open O-mouth
    ctx.fillStyle = 'rgba(255, 62, 86, 0.92)';
    ctx.beginPath();
    ctx.arc(64, 152, 46, 0, Math.PI * 2);
    ctx.arc(192, 152, 46, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(128, 128, 20, 128, 128, 118);
    grad.addColorStop(0, 'rgba(255, 80, 95, 0.45)');
    grad.addColorStop(1, 'rgba(255, 40, 60, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    for (const [ex, ey, r] of [[84, 96, 36], [172, 92, 42]]) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#221418';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(ex, ey, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#1b1418';
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let t = 0; t < 18; t++) {
        const ang = t * 0.72;
        const rad = t * 1.45;
        const px = ex + Math.cos(ang) * rad;
        const py = ey + Math.sin(ang) * rad;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = '#331118';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(46, 54);
    ctx.lineTo(104, 42);
    ctx.moveTo(210, 54);
    ctx.lineTo(152, 42);
    ctx.stroke();

    ctx.fillStyle = '#4a0c18';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(128, 184, 28, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ff6b8b';
    ctx.beginPath();
    ctx.ellipse(134, 204, 16, 12, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5ee2ff';
    for (const [sx, sy] of [[28, 72], [228, 66]]) {
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mood === 'hit') {
    // Funny squinted > < eyes + puffed rosy cheeks + dizzy wavy mouth
    ctx.fillStyle = 'rgba(255, 86, 112, 0.82)';
    ctx.beginPath();
    ctx.arc(62, 152, 34, 0, Math.PI * 2);
    ctx.arc(194, 152, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#1b1418';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(52, 80); ctx.lineTo(104, 104); ctx.lineTo(52, 128);
    ctx.moveTo(204, 80); ctx.lineTo(152, 104); ctx.lineTo(204, 128);
    ctx.stroke();

    // Wavy grimace mouth
    ctx.strokeStyle = '#3d1019';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(86, 180);
    ctx.quadraticCurveTo(106, 162, 128, 180);
    ctx.quadraticCurveTo(150, 198, 170, 178);
    ctx.stroke();
  } else if (mood === 'laugh') {
    // Cheeky laughing ^ ^ eyes + wide mischievous grin + playful rosy cheeks!
    ctx.fillStyle = 'rgba(255, 130, 148, 0.65)';
    ctx.beginPath();
    ctx.arc(58, 144, 24, 0, Math.PI * 2);
    ctx.arc(198, 144, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#1d1418';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(84, 108, 28, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(172, 108, 28, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Big open laughing grin
    ctx.fillStyle = '#52111d';
    ctx.strokeStyle = '#1d1418';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 152, 40, 0.05 * Math.PI, 0.95 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cheeky pink tongue
    ctx.fillStyle = '#ff6b8b';
    ctx.beginPath();
    ctx.ellipse(128, 182, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'surprised') {
    // Huge startled O_O eyes + tiny pupils + high raised brows + shocked O mouth!
    for (const [ex, ey] of [[82, 102], [174, 102]]) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1c1518';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(ex, ey, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1c1518';
      ctx.beginPath();
      ctx.arc(ex, ey, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 4, ey - 4, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // High startled arched eyebrows
    ctx.strokeStyle = '#241818';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(82, 62, 24, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(174, 62, 24, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    // Shocked O-mouth
    ctx.fillStyle = '#42101a';
    ctx.strokeStyle = '#1c1518';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(128, 182, 20, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Cute friendly cartoon eyes (bright white highlights)
    for (const [ex, ey] of [[84, 102], [172, 102]]) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1c1518';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 26, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1c1518';
      ctx.beginPath();
      ctx.arc(ex, ey + 3, 15, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 6, ey - 6, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (mood === 'alert') {
      ctx.strokeStyle = '#241818';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(56, 66); ctx.lineTo(106, 78);
      ctx.moveTo(200, 66); ctx.lineTo(150, 78);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255, 128, 150, 0.45)';
    ctx.beginPath();
    ctx.arc(58, 146, 18, 0, Math.PI * 2);
    ctx.arc(198, 146, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#241818';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(128, 154, 24, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  faceTextures[mood] = tex;
  return tex;
}

function updateHpBarCanvas(
  canvas: HTMLCanvasElement,
  tex: THREE.CanvasTexture,
  species: AnimalSpecies,
  team: AnimalTeam,
  hp: number,
  maxHp: number,
  shieldHp = 0,
  shieldMax = ACORN_SHIELD_MAX
): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const isAlly = team === 'ally';
  ctx.fillStyle = isAlly ? 'rgba(8, 42, 58, 0.88)' : 'rgba(46, 16, 14, 0.85)';
  ctx.strokeStyle = isAlly ? '#38e6ff' : '#ff5a47';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isAlly ? '#c6f8ff' : '#ffece6';
  ctx.font = 'bold 24px "Varela Round", sans-serif';
  ctx.textAlign = 'center';
  const label = isAlly ? `🔵 ${species.name} (Ally)` : `🔴 ${species.name}`;
  ctx.fillText(label, canvas.width / 2, 36);

  const bx = 22;
  const by = 46;
  const bw = canvas.width - 44;
  const bh = shieldHp > 0 ? 16 : 22;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 8);
  ctx.fill();

  const ratio = Math.max(0, Math.min(1, hp / maxHp));
  const fillCol = isAlly
    ? '#38e6ff'
    : ratio > 0.55
      ? '#52e067'
      : ratio > 0.28
        ? '#ffd038'
        : '#ff475e';
  if (ratio > 0.01) {
    ctx.fillStyle = fillCol;
    ctx.beginPath();
    ctx.roundRect(bx + 2, by + 2, (bw - 4) * ratio, bh - 4, 6);
    ctx.fill();
  }

  // Cyan Acorn Shield bar beneath HP when AI has an active shield
  if (shieldHp > 0) {
    const sy = by + bh + 3;
    const sh = 8;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.roundRect(bx, sy, bw, sh, 4);
    ctx.fill();
    const sRatio = Math.max(0, Math.min(1, shieldHp / Math.max(1, shieldMax)));
    ctx.fillStyle = '#4be0ff';
    ctx.beginPath();
    ctx.roundRect(bx + 1, sy + 1, (bw - 2) * sRatio, sh - 2, 3);
    ctx.fill();
  }

  tex.needsUpdate = true;
}

function drawEmoteCanvas(
  canvas: HTMLCanvasElement,
  tex: THREE.CanvasTexture,
  text: string,
  borderCol: string
): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(255, 253, 242, 0.96)';
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(10, 8, canvas.width - 20, canvas.height - 24, 24);
  ctx.fill();
  ctx.stroke();

  // Speech bubble pointer triangle
  ctx.fillStyle = 'rgba(255, 253, 242, 0.96)';
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 12, canvas.height - 18);
  ctx.lineTo(canvas.width / 2 + 12, canvas.height - 18);
  ctx.lineTo(canvas.width / 2, canvas.height - 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#241818';
  ctx.font = 'bold 34px "Varela Round", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, (canvas.height - 14) / 2 + 2);

  tex.needsUpdate = true;
}

export function showAnimalEmote(
  animal: AnimalEntity,
  text: string,
  borderCol = '#ff6b4a',
  duration = 1.35
): void {
  drawEmoteCanvas(animal.emoteCanvas, animal.emoteTex, text, borderCol);
  animal.emoteTimer = duration;
  animal.emoteSprite.visible = true;
}

interface SpeciesRigMetrics {
  facePos: [number, number, number];
  faceScale: number;
  bandanaRadius: number;
  bandanaPos: [number, number, number];
  bibPos: [number, number, number];
  tailStripZ: number;
  flagPos: [number, number, number];
  entityHeight: number;
  shieldY: number;
  shieldScale: number;
  shadowScale: number;
}

const DEFAULT_RIG: SpeciesRigMetrics = {
  facePos: [0, 0.05, 0.34],
  faceScale: 0.85,
  bandanaRadius: 0.28,
  bandanaPos: [0, -0.20, -0.05],
  bibPos: [0, -0.29, 0.12],
  tailStripZ: -0.32,
  flagPos: [0, 0.82, -0.18],
  entityHeight: 1.72,
  shieldY: 0.78,
  shieldScale: 1.0,
  shadowScale: 1.0,
};

const RIG_METRICS: Partial<Record<AnimalArchetype, SpeciesRigMetrics>> = {
  fox: {
    facePos: [0, 0.06, 0.33],
    faceScale: 0.80,
    bandanaRadius: 0.24,
    bandanaPos: [0, -0.18, -0.12],
    bibPos: [0, -0.27, 0.06],
    tailStripZ: -0.36,
    flagPos: [0, 0.92, -0.10],
    entityHeight: 1.65,
    shieldY: 0.78,
    shieldScale: 1.05,
    shadowScale: 1.05,
  },
  rabbit: {
    facePos: [0, 0.04, 0.33],
    faceScale: 0.82,
    bandanaRadius: 0.27,
    bandanaPos: [0, -0.20, -0.04],
    bibPos: [0, -0.29, 0.14],
    tailStripZ: -0.32,
    flagPos: [0, 0.86, -0.22],
    entityHeight: 1.92,
    shieldY: 0.78,
    shieldScale: 1.0,
    shadowScale: 0.95,
  },
  squirrel: {
    facePos: [0, 0.04, 0.30],
    faceScale: 0.76,
    bandanaRadius: 0.24,
    bandanaPos: [0, -0.18, -0.04],
    bibPos: [0, -0.26, 0.12],
    tailStripZ: -0.28,
    flagPos: [0, 0.88, -0.08],
    entityHeight: 1.68,
    shieldY: 0.78,
    shieldScale: 1.0,
    shadowScale: 0.9,
  },
  deer: {
    facePos: [0, 0.05, 0.29],
    faceScale: 0.68,
    bandanaRadius: 0.20,
    bandanaPos: [0, -0.22, -0.14],
    bibPos: [0, -0.32, 0.02],
    tailStripZ: -0.34,
    flagPos: [0, 1.32, -0.10],
    entityHeight: 2.68,
    shieldY: 1.25,
    shieldScale: 1.32,
    shadowScale: 1.15,
  },
  raccoon: {
    facePos: [0, 0.06, 0.36],
    faceScale: 0.82,
    bandanaRadius: 0.28,
    bandanaPos: [0, -0.20, -0.08],
    bibPos: [0, -0.28, 0.10],
    tailStripZ: -0.34,
    flagPos: [0, 0.90, -0.12],
    entityHeight: 1.32,
    shieldY: 0.68,
    shieldScale: 1.02,
    shadowScale: 1.05,
  },
  bear: {
    facePos: [0, 0.07, 0.44],
    faceScale: 1.0,
    bandanaRadius: 0.36,
    bandanaPos: [0, -0.24, -0.12],
    bibPos: [0, -0.35, 0.12],
    tailStripZ: -0.44,
    flagPos: [0, 1.28, -0.10],
    entityHeight: 1.70,
    shieldY: 0.92,
    shieldScale: 1.25,
    shadowScale: 1.25,
  },
  owl: {
    facePos: [0, 0.04, 0.37],
    faceScale: 0.86,
    bandanaRadius: 0.31,
    bandanaPos: [0, -0.24, -0.02],
    bibPos: [0, -0.34, 0.18],
    tailStripZ: -0.34,
    flagPos: [0, 1.08, -0.26],
    entityHeight: 1.78,
    shieldY: 0.88,
    shieldScale: 1.05,
    shadowScale: 0.98,
  },
  badger: {
    facePos: [0, 0.06, 0.38],
    faceScale: 0.78,
    bandanaRadius: 0.28,
    bandanaPos: [0, -0.14, -0.12],
    bibPos: [0, -0.21, 0.08],
    tailStripZ: -0.38,
    flagPos: [0, 0.74, -0.12],
    entityHeight: 1.05,
    shieldY: 0.56,
    shieldScale: 1.0,
    shadowScale: 1.12,
  },
  hedgehog: {
    facePos: [0, 0.04, 0.27],
    faceScale: 0.72,
    bandanaRadius: 0.24,
    bandanaPos: [0, -0.13, -0.06],
    bibPos: [0, -0.20, 0.10],
    tailStripZ: -0.28,
    flagPos: [0, 0.78, -0.10],
    entityHeight: 1.05,
    shieldY: 0.52,
    shieldScale: 0.96,
    shadowScale: 1.02,
  },
  chipmunk: {
    facePos: [0, 0.03, 0.28],
    faceScale: 0.72,
    bandanaRadius: 0.22,
    bandanaPos: [0, -0.16, -0.04],
    bibPos: [0, -0.24, 0.10],
    tailStripZ: -0.26,
    flagPos: [0, 0.74, -0.08],
    entityHeight: 1.18,
    shieldY: 0.58,
    shieldScale: 0.88,
    shadowScale: 0.85,
  },
  beaver: {
    facePos: [0, 0.05, 0.35],
    faceScale: 0.84,
    bandanaRadius: 0.30,
    bandanaPos: [0, -0.18, -0.08],
    bibPos: [0, -0.27, 0.12],
    tailStripZ: -0.36,
    flagPos: [0, 0.86, -0.12],
    entityHeight: 1.15,
    shieldY: 0.62,
    shieldScale: 1.02,
    shadowScale: 1.10,
  },
  skunk: {
    facePos: [0, 0.04, 0.29],
    faceScale: 0.74,
    bandanaRadius: 0.23,
    bandanaPos: [0, -0.15, -0.08],
    bibPos: [0, -0.23, 0.08],
    tailStripZ: -0.30,
    flagPos: [0, 0.78, -0.06],
    entityHeight: 1.82,
    shieldY: 0.72,
    shieldScale: 1.02,
    shadowScale: 1.0,
  },
  porcupine: {
    facePos: [0, 0.04, 0.33],
    faceScale: 0.80,
    bandanaRadius: 0.29,
    bandanaPos: [0, -0.17, -0.08],
    bibPos: [0, -0.26, 0.12],
    tailStripZ: -0.34,
    flagPos: [0, 1.02, -0.06],
    entityHeight: 1.30,
    shieldY: 0.70,
    shieldScale: 1.15,
    shadowScale: 1.12,
  },
  moose: {
    facePos: [0, 0.08, 0.35],
    faceScale: 0.76,
    bandanaRadius: 0.28,
    bandanaPos: [0, -0.14, -0.28],
    bibPos: [0, -0.26, -0.18],
    tailStripZ: -0.54,
    flagPos: [0, 1.56, -0.18],
    entityHeight: 2.55,
    shieldY: 1.28,
    shieldScale: 1.38,
    shadowScale: 1.35,
  },
  wolf: {
    facePos: [0, 0.06, 0.35],
    faceScale: 0.82,
    bandanaRadius: 0.28,
    bandanaPos: [0, -0.18, -0.12],
    bibPos: [0, -0.28, 0.08],
    tailStripZ: -0.38,
    flagPos: [0, 1.14, -0.12],
    entityHeight: 1.78,
    shieldY: 0.92,
    shieldScale: 1.12,
    shadowScale: 1.12,
  },
  lynx: {
    facePos: [0, 0.05, 0.32],
    faceScale: 0.80,
    bandanaRadius: 0.25,
    bandanaPos: [0, -0.18, -0.08],
    bibPos: [0, -0.28, 0.10],
    tailStripZ: -0.32,
    flagPos: [0, 1.06, -0.10],
    entityHeight: 1.78,
    shieldY: 0.88,
    shieldScale: 1.05,
    shadowScale: 1.04,
  },
  boar: {
    facePos: [0, 0.07, 0.38],
    faceScale: 0.86,
    bandanaRadius: 0.32,
    bandanaPos: [0, -0.18, -0.12],
    bibPos: [0, -0.28, 0.10],
    tailStripZ: -0.40,
    flagPos: [0, 1.14, -0.10],
    entityHeight: 1.36,
    shieldY: 0.74,
    shieldScale: 1.12,
    shadowScale: 1.14,
  },
  turkey: {
    facePos: [0, 0.04, 0.24],
    faceScale: 0.66,
    bandanaRadius: 0.18,
    bandanaPos: [0, -0.22, -0.02],
    bibPos: [0, -0.31, 0.11],
    tailStripZ: -0.22,
    flagPos: [0, 1.05, -0.02],
    entityHeight: 1.56,
    shieldY: 0.82,
    shieldScale: 1.12,
    shadowScale: 1.10,
  },
  duck: {
    facePos: [0, 0.04, 0.28],
    faceScale: 0.72,
    bandanaRadius: 0.19,
    bandanaPos: [0, -0.22, -0.02],
    bibPos: [0, -0.31, 0.11],
    tailStripZ: -0.22,
    flagPos: [0, 0.82, -0.12],
    entityHeight: 1.40,
    shieldY: 0.72,
    shieldScale: 1.0,
    shadowScale: 0.98,
  },
  frog: {
    facePos: [0, 0.06, 0.36],
    faceScale: 0.88,
    bandanaRadius: 0.32,
    bandanaPos: [0, -0.14, -0.04],
    bibPos: [0, -0.22, 0.16],
    tailStripZ: -0.34,
    flagPos: [0, 0.66, -0.18],
    entityHeight: 1.08,
    shieldY: 0.54,
    shieldScale: 1.0,
    shadowScale: 1.08,
  },
  // ===== DESERT =====
  coyote: {
    facePos: [0, 0.05, 0.27],
    faceScale: 0.72,
    bandanaRadius: 0.22,
    bandanaPos: [0, -0.18, -0.08],
    bibPos: [0, -0.27, 0.06],
    tailStripZ: -0.28,
    flagPos: [0, 1.04, -0.10],
    entityHeight: 1.56,
    shieldY: 0.80,
    shieldScale: 1.08,
    shadowScale: 1.05,
  },
  roadrunner: {
    facePos: [0, 0.04, 0.23],
    faceScale: 0.62,
    bandanaRadius: 0.15,
    bandanaPos: [0, -0.20, -0.04],
    bibPos: [0, -0.28, 0.08],
    tailStripZ: -0.20,
    flagPos: [0, 0.98, -0.12],
    entityHeight: 1.56,
    shieldY: 0.78,
    shieldScale: 1.0,
    shadowScale: 0.96,
  },
  rattlesnake: {
    facePos: [0, 0.04, 0.31],
    faceScale: 0.68,
    bandanaRadius: 0.17,
    bandanaPos: [0, -0.18, -0.06],
    bibPos: [0, -0.26, 0.08],
    tailStripZ: -0.22,
    flagPos: [0, 0.84, -0.18],
    entityHeight: 1.46,
    shieldY: 0.68,
    shieldScale: 1.05,
    shadowScale: 1.12,
  },
  armadillo: {
    facePos: [0, 0.04, 0.26],
    faceScale: 0.66,
    bandanaRadius: 0.20,
    bandanaPos: [0, -0.14, -0.10],
    bibPos: [0, -0.22, 0.06],
    tailStripZ: -0.26,
    flagPos: [0, 0.84, -0.10],
    entityHeight: 1.08,
    shieldY: 0.56,
    shieldScale: 1.05,
    shadowScale: 1.08,
  },
  tortoise: {
    facePos: [0, 0.04, 0.25],
    faceScale: 0.64,
    bandanaRadius: 0.18,
    bandanaPos: [0, -0.12, -0.12],
    bibPos: [0, -0.20, 0.06],
    tailStripZ: -0.24,
    flagPos: [0, 0.94, -0.08],
    entityHeight: 1.12,
    shieldY: 0.58,
    shieldScale: 1.12,
    shadowScale: 1.18,
  },
  jackrabbit: {
    facePos: [0, 0.04, 0.27],
    faceScale: 0.72,
    bandanaRadius: 0.21,
    bandanaPos: [0, -0.18, -0.06],
    bibPos: [0, -0.26, 0.10],
    tailStripZ: -0.26,
    flagPos: [0, 0.90, -0.14],
    entityHeight: 1.72,
    shieldY: 0.78,
    shieldScale: 1.02,
    shadowScale: 0.98,
  },
  scorpion: {
    facePos: [0, 0.08, 0.25],
    faceScale: 0.64,
    bandanaRadius: 0.21,
    bandanaPos: [0, -0.06, -0.14],
    bibPos: [0, -0.14, 0.06],
    tailStripZ: -0.28,
    flagPos: [0, 0.76, -0.10],
    entityHeight: 1.38,
    shieldY: 0.62,
    shieldScale: 1.16,
    shadowScale: 1.24,
  },
  camel: {
    facePos: [0, 0.04, 0.29],
    faceScale: 0.66,
    bandanaRadius: 0.19,
    bandanaPos: [0, -0.18, -0.10],
    bibPos: [0, -0.28, 0.06],
    tailStripZ: -0.26,
    flagPos: [0, 1.66, -0.10],
    entityHeight: 1.98,
    shieldY: 1.05,
    shieldScale: 1.30,
    shadowScale: 1.22,
  },
  meerkat: {
    facePos: [0, 0.04, 0.24],
    faceScale: 0.68,
    bandanaRadius: 0.18,
    bandanaPos: [0, -0.18, -0.02],
    bibPos: [0, -0.26, 0.12],
    tailStripZ: -0.22,
    flagPos: [0, 0.94, -0.14],
    entityHeight: 1.48,
    shieldY: 0.72,
    shieldScale: 0.94,
    shadowScale: 0.88,
  },
  vulture: {
    facePos: [0, 0.04, 0.24],
    faceScale: 0.64,
    bandanaRadius: 0.17,
    bandanaPos: [0, -0.18, -0.06],
    bibPos: [0, -0.26, 0.08],
    tailStripZ: -0.22,
    flagPos: [0, 1.12, -0.14],
    entityHeight: 1.62,
    shieldY: 0.84,
    shieldScale: 1.08,
    shadowScale: 1.04,
  },
  // ===== OCEAN =====
  dolphin: {
    facePos: [0, 0.08, 0.27],
    faceScale: 0.68,
    bandanaRadius: 0.24,
    bandanaPos: [0, -0.10, -0.20],
    bibPos: [0, -0.20, -0.04],
    tailStripZ: -0.34,
    flagPos: [0, 1.16, -0.20],
    entityHeight: 1.54,
    shieldY: 0.88,
    shieldScale: 1.18,
    shadowScale: 1.18,
  },
  shark: {
    facePos: [0, 0.08, 0.34],
    faceScale: 0.76,
    bandanaRadius: 0.30,
    bandanaPos: [0, -0.10, -0.24],
    bibPos: [0, -0.22, -0.04],
    tailStripZ: -0.40,
    flagPos: [0, 1.24, -0.26],
    entityHeight: 1.72,
    shieldY: 0.92,
    shieldScale: 1.26,
    shadowScale: 1.28,
  },
  octopus: {
    facePos: [0, -0.02, 0.37],
    faceScale: 0.82,
    bandanaRadius: 0.28,
    bandanaPos: [0, -0.28, 0.0],
    bibPos: [0, -0.36, 0.16],
    tailStripZ: -0.32,
    flagPos: [0, 1.38, -0.12],
    entityHeight: 1.62,
    shieldY: 0.82,
    shieldScale: 1.14,
    shadowScale: 1.22,
  },
  sea_turtle: {
    facePos: [0, 0.04, 0.25],
    faceScale: 0.62,
    bandanaRadius: 0.17,
    bandanaPos: [0, -0.10, -0.12],
    bibPos: [0, -0.18, 0.04],
    tailStripZ: -0.22,
    flagPos: [0, 0.88, -0.06],
    entityHeight: 1.14,
    shieldY: 0.62,
    shieldScale: 1.18,
    shadowScale: 1.26,
  },
  clownfish: {
    facePos: [0, 0.04, 0.22],
    faceScale: 0.58,
    bandanaRadius: 0.16,
    bandanaPos: [0, -0.16, -0.18],
    bibPos: [0, -0.24, -0.06],
    tailStripZ: -0.28,
    flagPos: [0, 1.14, -0.10],
    entityHeight: 1.44,
    shieldY: 0.80,
    shieldScale: 1.02,
    shadowScale: 1.02,
  },
  crab: {
    facePos: [0, 0.04, 0.43],
    faceScale: 0.72,
    bandanaRadius: 0.24,
    bandanaPos: [0, -0.14, 0.02],
    bibPos: [0, -0.20, 0.24],
    tailStripZ: -0.26,
    flagPos: [0, 0.68, -0.08],
    entityHeight: 1.06,
    shieldY: 0.54,
    shieldScale: 1.16,
    shadowScale: 1.24,
  },
  stingray: {
    facePos: [0, 0.08, 0.24],
    faceScale: 0.66,
    bandanaRadius: 0.22,
    bandanaPos: [0, -0.08, -0.14],
    bibPos: [0, -0.14, 0.04],
    tailStripZ: -0.28,
    flagPos: [0, 0.88, -0.12],
    entityHeight: 1.22,
    shieldY: 0.72,
    shieldScale: 1.30,
    shadowScale: 1.45,
  },
  seahorse: {
    facePos: [0, 0.04, 0.24],
    faceScale: 0.62,
    bandanaRadius: 0.16,
    bandanaPos: [0, -0.18, -0.04],
    bibPos: [0, -0.26, 0.08],
    tailStripZ: -0.20,
    flagPos: [0, 1.02, -0.18],
    entityHeight: 1.56,
    shieldY: 0.78,
    shieldScale: 0.96,
    shadowScale: 0.88,
  },
  pufferfish: {
    facePos: [0, 0.06, 0.51],
    faceScale: 0.84,
    bandanaRadius: 0.30,
    bandanaPos: [0, -0.34, 0.0],
    bibPos: [0, -0.42, 0.22],
    tailStripZ: -0.34,
    flagPos: [0, 1.26, -0.06],
    entityHeight: 1.48,
    shieldY: 0.82,
    shieldScale: 1.12,
    shadowScale: 1.06,
  },
  seal: {
    facePos: [0, 0.04, 0.29],
    faceScale: 0.74,
    bandanaRadius: 0.24,
    bandanaPos: [0, -0.18, -0.08],
    bibPos: [0, -0.26, 0.08],
    tailStripZ: -0.30,
    flagPos: [0, 0.86, -0.14],
    entityHeight: 1.36,
    shieldY: 0.66,
    shieldScale: 1.14,
    shadowScale: 1.18,
  },
  // ===== ARCTIC TUNDRA =====
  polar_bear: {
    facePos: [0, 0.06, 0.36],
    faceScale: 0.88,
    bandanaRadius: 0.32,
    bandanaPos: [0, -0.22, -0.12],
    bibPos: [0, -0.32, 0.10],
    tailStripZ: -0.38,
    flagPos: [0, 1.34, -0.10],
    entityHeight: 1.72,
    shieldY: 0.94,
    shieldScale: 1.26,
    shadowScale: 1.26,
  },
  arctic_fox: {
    facePos: [0, 0.05, 0.27],
    faceScale: 0.74,
    bandanaRadius: 0.22,
    bandanaPos: [0, -0.18, -0.08],
    bibPos: [0, -0.26, 0.08],
    tailStripZ: -0.28,
    flagPos: [0, 0.96, -0.10],
    entityHeight: 1.48,
    shieldY: 0.76,
    shieldScale: 1.02,
    shadowScale: 1.02,
  },
  penguin: {
    facePos: [0, 0.04, 0.26],
    faceScale: 0.70,
    bandanaRadius: 0.22,
    bandanaPos: [0, -0.20, 0.0],
    bibPos: [0, -0.28, 0.14],
    tailStripZ: -0.24,
    flagPos: [0, 1.04, -0.20],
    entityHeight: 1.54,
    shieldY: 0.78,
    shieldScale: 1.0,
    shadowScale: 0.96,
  },
  walrus: {
    facePos: [0, 0.08, 0.34],
    faceScale: 0.82,
    bandanaRadius: 0.30,
    bandanaPos: [0, -0.22, -0.12],
    bibPos: [0, -0.32, 0.10],
    tailStripZ: -0.36,
    flagPos: [0, 1.02, -0.14],
    entityHeight: 1.52,
    shieldY: 0.78,
    shieldScale: 1.28,
    shadowScale: 1.28,
  },
  snowy_owl: {
    facePos: [0, 0.04, 0.31],
    faceScale: 0.78,
    bandanaRadius: 0.24,
    bandanaPos: [0, -0.22, 0.0],
    bibPos: [0, -0.30, 0.14],
    tailStripZ: -0.26,
    flagPos: [0, 1.08, -0.22],
    entityHeight: 1.60,
    shieldY: 0.82,
    shieldScale: 1.04,
    shadowScale: 1.0,
  },
  caribou: {
    facePos: [0, 0.05, 0.31],
    faceScale: 0.68,
    bandanaRadius: 0.22,
    bandanaPos: [0, -0.20, -0.10],
    bibPos: [0, -0.30, 0.06],
    tailStripZ: -0.28,
    flagPos: [0, 1.32, -0.10],
    entityHeight: 2.26,
    shieldY: 1.12,
    shieldScale: 1.24,
    shadowScale: 1.16,
  },
  musk_ox: {
    facePos: [0, 0.06, 0.36],
    faceScale: 0.84,
    bandanaRadius: 0.32,
    bandanaPos: [0, -0.22, -0.12],
    bibPos: [0, -0.32, 0.10],
    tailStripZ: -0.38,
    flagPos: [0, 1.36, -0.10],
    entityHeight: 1.64,
    shieldY: 0.90,
    shieldScale: 1.26,
    shadowScale: 1.26,
  },
  narwhal: {
    facePos: [0, 0.08, 0.32],
    faceScale: 0.74,
    bandanaRadius: 0.28,
    bandanaPos: [0, -0.12, -0.22],
    bibPos: [0, -0.22, -0.02],
    tailStripZ: -0.36,
    flagPos: [0, 1.22, -0.18],
    entityHeight: 1.52,
    shieldY: 0.88,
    shieldScale: 1.22,
    shadowScale: 1.22,
  },
  arctic_hare: {
    facePos: [0, 0.04, 0.28],
    faceScale: 0.74,
    bandanaRadius: 0.22,
    bandanaPos: [0, -0.18, -0.04],
    bibPos: [0, -0.26, 0.12],
    tailStripZ: -0.26,
    flagPos: [0, 0.92, -0.16],
    entityHeight: 1.68,
    shieldY: 0.78,
    shieldScale: 1.0,
    shadowScale: 0.98,
  },
  puffin: {
    facePos: [0, 0.04, 0.26],
    faceScale: 0.68,
    bandanaRadius: 0.20,
    bandanaPos: [0, -0.18, 0.0],
    bibPos: [0, -0.26, 0.14],
    tailStripZ: -0.22,
    flagPos: [0, 1.00, -0.20],
    entityHeight: 1.48,
    shieldY: 0.74,
    shieldScale: 0.98,
    shadowScale: 0.94,
  },
};

function addTeamGear(
  rig: SpeciesRigMetrics,
  team: AnimalTeam,
  headPivot: THREE.Object3D,
  modelRoot: THREE.Object3D
): { teamFlag: THREE.Object3D; extraMaterials: THREE.MeshStandardMaterial[] } {
  const extraMaterials: THREE.MeshStandardMaterial[] = [];

  // Bright, unmistakable 3D Team Identification Gear on BOTH teams:
  // Blue/Teal Ranger Bandana + Pennant Flag for Allies vs Red/Orange Rival Bandana + Pennant Flag for Enemies!
  const isAlly = team === 'ally';
  const teamBandanaMat = new THREE.MeshStandardMaterial({
    color: isAlly ? 0x00d4ff : 0xff3b24,
    emissive: isAlly ? 0x0082b3 : 0xb81a0c,
    emissiveIntensity: 0.45,
    roughness: 0.42,
    transparent: true,
    opacity: 1,
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x8c5a32,
    roughness: 0.78,
    transparent: true,
    opacity: 1,
  });
  const finialMat = new THREE.MeshStandardMaterial({
    color: isAlly ? 0x9ef6ff : 0xffd24c,
    emissive: isAlly ? 0x26c6ff : 0xff8c1a,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    transparent: true,
    opacity: 1,
  });
  extraMaterials.push(teamBandanaMat, poleMat, finialMat);

  // 1. Neck bandana collar tailored to species neck radius
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(rig.bandanaRadius, 0.068, 8, 18), teamBandanaMat);
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.set(rig.bandanaPos[0], rig.bandanaPos[1], rig.bandanaPos[2]);
  headPivot.add(scarf);

  // 2. Front triangular bandana bib hugging the chest
  const bib = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.26, 4), teamBandanaMat);
  bib.rotation.x = Math.PI + 0.14;
  bib.rotation.y = Math.PI * 0.25;
  bib.scale.set(1.05, 1.0, 0.32);
  bib.position.set(rig.bibPos[0], rig.bibPos[1], rig.bibPos[2]);
  headPivot.add(bib);

  // 3. Twin knotted bandana tails behind the neck
  for (const sgn of [-1, 1]) {
    const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.22, 0.036), teamBandanaMat);
    tailStrip.position.set(sgn * 0.095, rig.bandanaPos[1] - 0.02, rig.tailStripZ);
    tailStrip.rotation.z = sgn * 0.42;
    tailStrip.rotation.x = 0.32;
    headPivot.add(tailStrip);
  }

  // 4. Mini waving team pennant flag mounted on the back (visible over logs & grass from afar!)
  const flagGroup = new THREE.Group();
  flagGroup.position.set(rig.flagPos[0], rig.flagPos[1], rig.flagPos[2]);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 1.05, 6), poleMat);
  pole.position.y = 0.52;
  flagGroup.add(pole);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), finialMat);
  finial.position.y = 1.06;
  flagGroup.add(finial);

  const pennantPivot = new THREE.Group();
  pennantPivot.position.set(0, 0.84, 0);
  const pennant = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.56, 3), teamBandanaMat);
  pennant.rotation.x = -Math.PI * 0.5;
  pennant.scale.set(0.18, 1.0, 1.0);
  pennant.position.set(0, 0, -0.28);
  pennantPivot.add(pennant);
  flagGroup.add(pennantPivot);
  modelRoot.add(flagGroup);

  return { teamFlag: pennantPivot, extraMaterials };
}

const shieldBubbleGeo = new THREE.SphereGeometry(0.95, 16, 12);
const powerUpAuraGeo = new THREE.RingGeometry(0.75, 1.08, 22);
powerUpAuraGeo.rotateX(-Math.PI / 2);
const powerUpHaloGeo = new THREE.TorusGeometry(0.58, 0.065, 8, 22);
powerUpHaloGeo.rotateX(Math.PI / 2);
const powerUpOrbGeo = new THREE.SphereGeometry(0.11, 8, 6);

function drawPowerUpBadgeCanvas(
  canvas: HTMLCanvasElement,
  tex: THREE.CanvasTexture,
  tokens: Array<{ emoji: string; label: string; color: string }>
): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (tokens.length === 0) {
    tex.needsUpdate = true;
    return;
  }

  ctx.fillStyle = 'rgba(12, 22, 18, 0.9)';
  ctx.strokeStyle = tokens[0].color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 8, canvas.width - 16, canvas.height - 16, 20);
  ctx.fill();
  ctx.stroke();

  const text = tokens.map((t) => `${t.emoji} ${t.label}`).join('  ');
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px "Varela Round", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);
  tex.needsUpdate = true;
}

export function createAnimalEntity(
  id: number,
  species: AnimalSpecies,
  team: AnimalTeam,
  tier: TierConfig,
  teamMode: TeamMode,
  models: LoadedModels,
  scene: THREE.Scene,
  x: number,
  z: number,
  groundY: number
): AnimalEntity {
  const root = new THREE.Group();
  root.position.set(x, groundY, z);

  const forestModel = (models.animals as Partial<Record<ForestArchetype, THREE.Group>>)[
    species.archetype as ForestArchetype
  ];
  const isGlbModel = Boolean(forestModel);
  const modelRoot = forestModel ? forestModel.clone() : buildProceduralAnimalModel(species.archetype);
  modelRoot.scale.setScalar(species.scale);

  const furMat = new THREE.MeshStandardMaterial({
    color: species.furHex,
    roughness: 0.66,
    vertexColors: isGlbModel,
    transparent: true,
    opacity: 1,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: species.bellyHex,
    roughness: 0.72,
    vertexColors: isGlbModel,
    transparent: true,
    opacity: 1,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: species.accentHex,
    roughness: 0.52,
    vertexColors: isGlbModel,
    transparent: true,
    opacity: 1,
  });

  const legs: THREE.Object3D[] = [];
  const ears: THREE.Object3D[] = [];
  let tail: THREE.Object3D | null = null;
  let headObj: THREE.Object3D | null = null;
  const headChildrenToReparent: THREE.Object3D[] = [];
  const detailMatClones = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const detailMaterials: THREE.MeshStandardMaterial[] = [];

  modelRoot.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      const origMat = m.material as THREE.MeshStandardMaterial;
      if (origMat.name === 'AnimalBelly') {
        m.material = bellyMat;
      } else if (origMat.name === 'AnimalAccent') {
        m.material = accentMat;
      } else if (origMat.name.startsWith('Detail_')) {
        let cloned = detailMatClones.get(origMat);
        if (!cloned) {
          cloned = origMat.clone();
          cloned.transparent = true;
          cloned.opacity = 1;
          detailMatClones.set(origMat, cloned);
          detailMaterials.push(cloned);
        }
        m.material = cloned;
      } else {
        m.material = furMat;
      }
    }
    if (child.name === 'Head') headObj = child;
    if (
      child.name === 'Snout' ||
      child.name === 'Nose' ||
      child.name === 'Dewlap' ||
      child.name === 'AntlerL' ||
      child.name === 'AntlerR' ||
      child.name === 'EarL' ||
      child.name === 'EarR' ||
      child.name.startsWith('HeadAccent_')
    ) {
      headChildrenToReparent.push(child);
    }
    if (child.name === 'EarL' || child.name === 'EarR') ears.push(child);
    if (child.name.startsWith('Leg') || child.name.startsWith('Wing')) legs.push(child);
    if (child.name === 'Tail') tail = child;
  });

  const headPivot = new THREE.Group();
  const hPos = headObj ? (headObj as THREE.Object3D).position.clone() : new THREE.Vector3(0, 0.95, 0.4);
  headPivot.position.copy(hPos);
  modelRoot.add(headPivot);

  if (headObj) {
    const ho = headObj as THREE.Object3D;
    ho.position.sub(hPos);
    headPivot.add(ho);
  }
  const isDescendantOf = (obj: THREE.Object3D, ancestor: THREE.Object3D | null): boolean => {
    if (!ancestor) return false;
    let cur = obj.parent;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  };
  for (const hc of headChildrenToReparent) {
    if (isDescendantOf(hc, headObj)) continue;
    hc.position.sub(hPos);
    headPivot.add(hc);
  }

  const rig = RIG_METRICS[species.archetype] ?? DEFAULT_RIG;
  const faceMat = new THREE.MeshBasicMaterial({
    map: getFaceTexture('happy'),
    transparent: true,
    depthWrite: false,
  });
  const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), faceMat);
  facePlane.position.set(rig.facePos[0], rig.facePos[1], rig.facePos[2]);
  facePlane.scale.setScalar(rig.faceScale);
  headPivot.add(facePlane);

  const { teamFlag, extraMaterials } = addTeamGear(rig, team, headPivot, modelRoot);
  root.add(modelRoot);

  // Translucent cyan Acorn Shield bubble (shown when AI picks up Acorn Shield)
  const shieldBubble = new THREE.Mesh(
    shieldBubbleGeo,
    new THREE.MeshBasicMaterial({
      color: 0x38d9ff,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
    })
  );
  shieldBubble.position.set(0, rig.shieldY, 0);
  shieldBubble.scale.setScalar(rig.shieldScale);
  shieldBubble.visible = false;
  modelRoot.add(shieldBubble);

  // Ground power-up aura ring (shown when AI has any power-up)
  const powerUpAura = new THREE.Mesh(
    powerUpAuraGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffc824,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  powerUpAura.position.y = 0.08;
  powerUpAura.scale.setScalar(species.scale * rig.shadowScale);
  powerUpAura.visible = false;
  root.add(powerUpAura);

  // Spinning glowing overhead halo ring for powered-up AI animals!
  const entityHeight = rig.entityHeight * species.scale;
  const powerUpHalo = new THREE.Mesh(
    powerUpHaloGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffc824,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  powerUpHalo.position.set(0, entityHeight + 0.28, 0);
  powerUpHalo.visible = false;
  root.add(powerUpHalo);

  // 3 bright orbiting 3D energy orbs circling the animal when powered up!
  const powerUpOrbs = new THREE.Group();
  powerUpOrbs.position.set(0, rig.shieldY * species.scale, 0);
  powerUpOrbs.visible = false;
  const powerUpOrbMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const orb = new THREE.Mesh(
      powerUpOrbGeo,
      new THREE.MeshBasicMaterial({ color: 0xffc824 })
    );
    const orbitR = 0.92 * species.scale;
    orb.position.set(Math.cos(ang) * orbitR, Math.sin(ang * 2) * 0.18, Math.sin(ang) * orbitR);
    powerUpOrbs.add(orb);
    powerUpOrbMeshes.push(orb);
  }
  root.add(powerUpOrbs);

  const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadow.position.y = 0.04;
  contactShadow.scale.setScalar(species.scale * rig.shadowScale);
  root.add(contactShadow);

  // In Forest Squad mode, player, allies, and enemy animals share equalized base HP!
  const maxHp =
    teamMode === 'squad'
      ? tier.squadMaxHp
      : team === 'ally'
        ? Math.max(95, tier.animalMaxHp)
        : tier.animalMaxHp;

  // Floating 3D Life Bar sprite
  const hpBarCanvas = document.createElement('canvas');
  hpBarCanvas.width = 256;
  hpBarCanvas.height = 84;
  const hpBarTex = new THREE.CanvasTexture(hpBarCanvas);
  hpBarTex.colorSpace = THREE.SRGBColorSpace;
  updateHpBarCanvas(hpBarCanvas, hpBarTex, species, team, maxHp, maxHp, 0, ACORN_SHIELD_MAX);

  const hpBarSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: hpBarTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    })
  );
  hpBarSprite.position.set(0, entityHeight + 0.82, 0);
  hpBarSprite.scale.set(1.9, 0.62, 1);
  root.add(hpBarSprite);

  // Persistent floating Power-Up Badge Sprite above the HP bar when AI has active bonus modes!
  const powerUpBadgeCanvas = document.createElement('canvas');
  powerUpBadgeCanvas.width = 320;
  powerUpBadgeCanvas.height = 68;
  const powerUpBadgeTex = new THREE.CanvasTexture(powerUpBadgeCanvas);
  powerUpBadgeTex.colorSpace = THREE.SRGBColorSpace;
  const powerUpBadgeSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: powerUpBadgeTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    })
  );
  powerUpBadgeSprite.position.set(0, entityHeight + 1.42, 0);
  powerUpBadgeSprite.scale.set(2.25, 0.48, 1);
  powerUpBadgeSprite.visible = false;
  root.add(powerUpBadgeSprite);

  // Floating Cartoon Emote Bubble sprite (for laughs, surprise !, hit faces, heals, power-ups)
  const emoteCanvas = document.createElement('canvas');
  emoteCanvas.width = 256;
  emoteCanvas.height = 96;
  const emoteTex = new THREE.CanvasTexture(emoteCanvas);
  emoteTex.colorSpace = THREE.SRGBColorSpace;
  const emoteSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: emoteTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    })
  );
  emoteSprite.position.set(0, entityHeight + 1.98, 0);
  emoteSprite.scale.set(1.75, 0.68, 1);
  emoteSprite.visible = false;
  root.add(emoteSprite);

  scene.add(root);

  const defaultAmmoId = BIOMES[species.biome].ammoIds[0];
  const initYaw = Math.random() * Math.PI * 2;

  return {
    id,
    team,
    species,
    root,
    modelRoot,
    headPivot,
    ears,
    legs,
    tail,
    teamFlag,
    facePlane,
    faceMood: 'happy',
    hpBarSprite,
    hpBarCanvas,
    hpBarTex,
    emoteSprite,
    emoteCanvas,
    emoteTex,
    emoteTimer: 0,
    contactShadow,
    shieldBubble,
    powerUpAura,
    powerUpHalo,
    powerUpOrbs,
    powerUpOrbMeshes,
    powerUpBadgeSprite,
    powerUpBadgeCanvas,
    powerUpBadgeTex,
    lastPowerUpBadgeKey: '',
    powerUps: {
      superBerry: 0,
      rapidBlaster: 0,
      turboHop: 0,
      acornShieldHp: 0,
      acornShieldMax: ACORN_SHIELD_MAX,
    },
    ammoId: defaultAmmoId,
    ammoTier: 1,
    targetPowerUpId: null,
    x,
    y: groundY,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: initYaw,
    hp: maxHp,
    maxHp,
    radius: 0.7 * species.scale,
    height: entityHeight,
    state: 'wander',
    stateTimer: 1.0 + Math.random() * 2.0,
    targetX: x + (Math.random() - 0.5) * 18,
    targetZ: z + (Math.random() - 0.5) * 18,
    coverX: x,
    coverZ: z,
    peekSide: id % 2 === 0 ? 1 : -1,
    flankSign: id % 2 === 0 ? 1 : -1,
    shotCooldown: 1.2 + Math.random() * tier.aiShotInterval,
    ammoLeft: AMMO_CONFIGS[defaultAmmoId].magSize,
    hitFlash: 0,
    reactionTimer: 0,
    laughCooldown: 0,
    surpriseCooldown: 0,
    dodgeCooldown: 0,
    sawPlayerLastTick: false,
    defeatTimer: 0,
    removed: false,
    animPhase: Math.random() * Math.PI * 2,
    hopTimer: 1.0 + Math.random() * 2.2,
    voiceTimer: 2.5 + Math.random() * 7.5,
    stepPhase: Math.random() * Math.PI * 2,
    stuckTimer: 0,
    avoidDir: id % 2 === 0 ? 1 : -1,
    avoidTimer: 0,
    lastX: x,
    lastZ: z,
    detourX: null,
    detourZ: null,
    detourTimer: 0,
    steerDirX: Math.sin(initYaw),
    steerDirZ: Math.cos(initYaw),
    progressCheckX: x,
    progressCheckZ: z,
    progressCheckTimer: 0,
    climbingPadTarget: null,
    materials: [furMat, bellyMat, accentMat, ...detailMaterials, ...extraMaterials],
  };
}

export function applyPowerUpToAnimal(animal: AnimalEntity, type: PowerUpType): void {
  if (animal.state === 'defeated' || animal.removed) return;
  const cfg = POWERUP_CONFIGS[type];
  if (type === 'super_berry') {
    animal.powerUps.superBerry = cfg.durationSec;
  } else if (type === 'rapid_blaster') {
    animal.powerUps.rapidBlaster = cfg.durationSec;
    animal.ammoLeft = Math.max(animal.ammoLeft, 8);
  } else if (type === 'turbo_hop') {
    animal.powerUps.turboHop = cfg.durationSec;
  } else if (type === 'acorn_shield') {
    animal.powerUps.acornShieldHp = ACORN_SHIELD_MAX;
    animal.powerUps.acornShieldMax = ACORN_SHIELD_MAX;
    animal.shieldBubble.visible = true;
    updateHpBarCanvas(
      animal.hpBarCanvas,
      animal.hpBarTex,
      animal.species,
      animal.team,
      animal.hp,
      animal.maxHp,
      animal.powerUps.acornShieldHp,
      animal.powerUps.acornShieldMax
    );
  }
  animal.targetPowerUpId = null;
  if (animal.state === 'powerup') {
    animal.state = 'flank';
    animal.stateTimer = 0.25;
  }
  animal.vy = Math.max(animal.vy, 3.8);
  showAnimalEmote(animal, `${cfg.emoji} ${cfg.shortLabel}!`, cfg.cssColor, 1.45);
}

export function setAnimalFace(animal: AnimalEntity, mood: FaceMood): void {
  if (animal.faceMood === mood) return;
  animal.faceMood = mood;
  (animal.facePlane.material as THREE.MeshBasicMaterial).map = getFaceTexture(mood);
}

export function triggerAnimalLaugh(animal: AnimalEntity): boolean {
  if (animal.state === 'defeated' || animal.removed || animal.laughCooldown > 0 || animal.hitFlash > 0) {
    return false;
  }
  animal.laughCooldown = 3.2;
  animal.reactionTimer = 1.25;
  setAnimalFace(animal, 'laugh');
  animal.vy = Math.max(animal.vy, 3.6);
  const phrases = ['😂 Hehe!', '😜 Missed!', '😆 Too slow!'];
  showAnimalEmote(animal, phrases[animal.id % phrases.length], '#ff9b24', 1.3);
  return true;
}

export function triggerAnimalSurprise(animal: AnimalEntity): boolean {
  if (animal.state === 'defeated' || animal.removed || animal.surpriseCooldown > 0 || animal.hitFlash > 0) {
    return false;
  }
  animal.surpriseCooldown = 4.8;
  animal.reactionTimer = 1.1;
  setAnimalFace(animal, 'surprised');
  animal.vy = Math.max(animal.vy, animal.species.hopHeight * 1.9);
  showAnimalEmote(animal, '❗ Whoa!', '#ff3d5c', 1.15);
  return true;
}

export function damageAnimal(
  animal: AnimalEntity,
  amount: number,
  attackerX: number,
  attackerZ: number,
  tier: TierConfig,
  onShieldHit?: () => void
): boolean {
  if (animal.state === 'defeated' || animal.removed) return false;

  let remainingDmg = amount;
  if (animal.powerUps.acornShieldHp > 0) {
    const absorbed = Math.min(animal.powerUps.acornShieldHp, remainingDmg);
    animal.powerUps.acornShieldHp -= absorbed;
    remainingDmg -= absorbed;
    animal.shieldBubble.visible = animal.powerUps.acornShieldHp > 0;
    onShieldHit?.();
    if (remainingDmg <= 0) {
      updateHpBarCanvas(
        animal.hpBarCanvas,
        animal.hpBarTex,
        animal.species,
        animal.team,
        animal.hp,
        animal.maxHp,
        animal.powerUps.acornShieldHp,
        animal.powerUps.acornShieldMax
      );
      showAnimalEmote(animal, '🛡️ Blocked!', '#38d9ff', 0.8);
      return false;
    }
  }

  animal.hp = Math.max(0, animal.hp - remainingDmg);
  animal.hitFlash = 0.28;
  animal.reactionTimer = 0.65;
  updateHpBarCanvas(
    animal.hpBarCanvas,
    animal.hpBarTex,
    animal.species,
    animal.team,
    animal.hp,
    animal.maxHp,
    animal.powerUps.acornShieldHp,
    animal.powerUps.acornShieldMax
  );

  if (animal.hp <= 0) {
    animal.state = 'defeated';
    animal.defeatTimer = 1.25;
    animal.vy = 4.8;
    animal.shieldBubble.visible = false;
    animal.powerUpAura.visible = false;
    animal.powerUpHalo.visible = false;
    animal.powerUpOrbs.visible = false;
    animal.powerUpBadgeSprite.visible = false;
    setAnimalFace(animal, 'puffy_panic');
    animal.hpBarSprite.visible = false;
    showAnimalEmote(animal, '😵 Tagged!', '#ff2b44', 1.1);
    for (let i = 0; i < Math.min(3, animal.materials.length); i++) {
      animal.materials[i].emissive.setHex(0xff2b44);
      animal.materials[i].emissiveIntensity = 0.45;
    }
    return true;
  }

  setAnimalFace(animal, 'hit');
  showAnimalEmote(animal, '😖 Oof!', '#ff4d6d', 0.8);

  const awayX = animal.x - attackerX;
  const awayZ = animal.z - attackerZ;
  const len = Math.max(0.01, Math.hypot(awayX, awayZ));
  const clampBound = ARENA_HALF_SIZE - 4;

  animal.detourX = null;
  animal.detourZ = null;
  animal.detourTimer = 0;

  if (tier.tier === 1 && animal.team === 'enemy') {
    animal.state = 'startle';
    animal.stateTimer = 2.4;
    const jitter = (Math.random() - 0.5) * 1.1;
    const cos = Math.cos(jitter);
    const sin = Math.sin(jitter);
    const dx = (awayX / len) * cos - (awayZ / len) * sin;
    const dz = (awayX / len) * sin + (awayZ / len) * cos;
    animal.targetX = Math.max(-clampBound, Math.min(clampBound, animal.x + dx * 18));
    animal.targetZ = Math.max(-clampBound, Math.min(clampBound, animal.z + dz * 18));
    animal.vy = Math.max(animal.vy, animal.species.hopHeight * 1.5);
  } else {
    // Higher tiers & allies immediately dive for cover or counter-flank!
    animal.state = tier.usesCover ? 'cover' : 'strafe';
    animal.stateTimer = 0.1; // re-evaluate cover right away
  }
  return false;
}

// ===================== ROBUST AI OBSTACLE ROUTING HELPERS =====================

type BlockingObstacle =
  | { kind: 'platform'; plat: ForestWorld['platforms'][number]; hitDist: number }
  | { kind: 'log'; log: ForestWorld['logs'][number]; hitDist: number }
  | { kind: 'boulder'; boulder: ForestWorld['boulders'][number]; hitDist: number }
  | { kind: 'tree'; tree: ForestWorld['trees'][number]; hitDist: number };

const STEER_FAN_ANGLES: ReadonlyArray<number> = [
  0,
  0.42,
  -0.42,
  0.84,
  -0.84,
  1.32,
  -1.32,
  1.92,
  -1.92,
];

function isPointBlocked(
  world: ForestWorld,
  clampBound: number,
  px: number,
  pz: number,
  entityY: number,
  clearance: number
): boolean {
  if (Math.abs(px) > clampBound || Math.abs(pz) > clampBound) return true;

  for (const p of world.platforms) {
    if (p.topY <= entityY + 0.55) continue;
    if (Math.abs(px - p.x) < p.halfW + clearance && Math.abs(pz - p.z) < p.halfD + clearance) {
      return true;
    }
  }

  for (const b of world.boulders) {
    const baseY = world.getTerrainHeight(b.x, b.z);
    if (entityY >= baseY + b.height - 0.25) continue;
    const dx = px - b.x;
    const dz = pz - b.z;
    const minD = b.radius + clearance;
    if (dx * dx + dz * dz < minD * minD) return true;
  }

  for (const tr of world.trees) {
    const dx = px - tr.x;
    const dz = pz - tr.z;
    const minD = tr.radius + clearance;
    if (dx * dx + dz * dz < minD * minD) return true;
  }

  for (const l of world.logs) {
    const baseY = world.getTerrainHeight(l.x, l.z);
    if (entityY >= baseY + l.height - 0.15) continue;
    const cos = Math.cos(-l.yaw);
    const sin = Math.sin(-l.yaw);
    const rx = px - l.x;
    const rz = pz - l.z;
    const lx = rx * cos - rz * sin;
    const lz = rx * sin + rz * cos;
    const cx = Math.max(-l.halfLen, Math.min(l.halfLen, lx));
    const cz = Math.max(-l.halfWidth, Math.min(l.halfWidth, lz));
    const dx = lx - cx;
    const dz = lz - cz;
    if (dx * dx + dz * dz < clearance * clearance) return true;
  }

  return false;
}

function isSegmentClear(
  world: ForestWorld,
  clampBound: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  entityY: number,
  clearance: number
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.25) return true;
  const steps = Math.min(14, Math.max(2, Math.ceil(dist / 0.85)));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (isPointBlocked(world, clampBound, ax + dx * t, az + dz * t, entityY, clearance)) {
      return false;
    }
  }
  return true;
}

function sanitizeGroundTarget(
  world: ForestWorld,
  clampBound: number,
  tx: number,
  tz: number,
  entityY: number,
  entityRadius: number
): { x: number; z: number } {
  let rx = Math.max(-clampBound, Math.min(clampBound, tx));
  let rz = Math.max(-clampBound, Math.min(clampBound, tz));

  for (let pass = 0; pass < 2; pass++) {
    // 1. Push outside raised platforms
    const platPad = entityRadius + 0.95;
    for (const p of world.platforms) {
      if (p.topY <= entityY + 0.55) continue;
      const hw = p.halfW + platPad;
      const hd = p.halfD + platPad;
      const dx = rx - p.x;
      const dz = rz - p.z;
      if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
        const penX = hw - Math.abs(dx);
        const penZ = hd - Math.abs(dz);
        if (penX < penZ) {
          rx = p.x + (dx >= 0 ? hw : -hw);
        } else {
          rz = p.z + (dz >= 0 ? hd : -hd);
        }
      }
    }

    // 2. Push outside boulders
    for (const b of world.boulders) {
      const baseY = world.getTerrainHeight(b.x, b.z);
      if (entityY >= baseY + b.height - 0.25) continue;
      const dx = rx - b.x;
      const dz = rz - b.z;
      const minD = b.radius + entityRadius + 0.55;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq);
        if (d > 1e-4) {
          rx = b.x + (dx / d) * minD;
          rz = b.z + (dz / d) * minD;
        } else {
          rx = b.x + minD;
        }
      }
    }

    // 3. Push outside trees
    for (const tr of world.trees) {
      const dx = rx - tr.x;
      const dz = rz - tr.z;
      const minD = tr.radius + entityRadius + 0.5;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq);
        if (d > 1e-4) {
          rx = tr.x + (dx / d) * minD;
          rz = tr.z + (dz / d) * minD;
        } else {
          rx = tr.x + minD;
        }
      }
    }

    // 4. Push outside logs (in log-local coordinates)
    const logPad = entityRadius + 0.55;
    for (const l of world.logs) {
      const baseY = world.getTerrainHeight(l.x, l.z);
      if (entityY >= baseY + l.height - 0.15) continue;
      const cos = Math.cos(-l.yaw);
      const sin = Math.sin(-l.yaw);
      const ox = rx - l.x;
      const oz = rz - l.z;
      const lx = ox * cos - oz * sin;
      const lz = ox * sin + oz * cos;
      const hw = l.halfLen + logPad;
      const hd = l.halfWidth + logPad;
      if (Math.abs(lx) < hw && Math.abs(lz) < hd) {
        const penX = hw - Math.abs(lx);
        const penZ = hd - Math.abs(lz);
        let nlx = lx;
        let nlz = lz;
        if (penX < penZ) {
          nlx = lx >= 0 ? hw : -hw;
        } else {
          nlz = lz >= 0 ? hd : -hd;
        }
        const invCos = Math.cos(l.yaw);
        const invSin = Math.sin(l.yaw);
        rx = l.x + nlx * invCos - nlz * invSin;
        rz = l.z + nlx * invSin + nlz * invCos;
      }
    }

    rx = Math.max(-clampBound, Math.min(clampBound, rx));
    rz = Math.max(-clampBound, Math.min(clampBound, rz));
  }

  return { x: rx, z: rz };
}

function findBlockingObstacle(
  world: ForestWorld,
  ax: number,
  az: number,
  dirX: number,
  dirZ: number,
  maxDist: number,
  entityY: number,
  clearance: number
): BlockingObstacle | null {
  const steps = Math.min(8, Math.max(2, Math.ceil(maxDist / 0.72)));
  for (let s = 1; s <= steps; s++) {
    const sd = (s / steps) * maxDist;
    const sx = ax + dirX * sd;
    const sz = az + dirZ * sd;

    for (const p of world.platforms) {
      if (p.topY <= entityY + 0.55) continue;
      if (Math.abs(sx - p.x) < p.halfW + clearance && Math.abs(sz - p.z) < p.halfD + clearance) {
        return { kind: 'platform', plat: p, hitDist: sd };
      }
    }

    for (const l of world.logs) {
      const baseY = world.getTerrainHeight(l.x, l.z);
      if (entityY >= baseY + l.height - 0.15) continue;
      const cos = Math.cos(-l.yaw);
      const sin = Math.sin(-l.yaw);
      const rx = sx - l.x;
      const rz = sz - l.z;
      const lx = rx * cos - rz * sin;
      const lz = rx * sin + rz * cos;
      const cx = Math.max(-l.halfLen, Math.min(l.halfLen, lx));
      const cz = Math.max(-l.halfWidth, Math.min(l.halfWidth, lz));
      const dx = lx - cx;
      const dz = lz - cz;
      if (dx * dx + dz * dz < clearance * clearance) {
        return { kind: 'log', log: l, hitDist: sd };
      }
    }

    for (const b of world.boulders) {
      const baseY = world.getTerrainHeight(b.x, b.z);
      if (entityY >= baseY + b.height - 0.25) continue;
      const dx = sx - b.x;
      const dz = sz - b.z;
      const minD = b.radius + clearance;
      if (dx * dx + dz * dz < minD * minD) {
        return { kind: 'boulder', boulder: b, hitDist: sd };
      }
    }

    for (const tr of world.trees) {
      const dx = sx - tr.x;
      const dz = sz - tr.z;
      const minD = tr.radius + clearance;
      if (dx * dx + dz * dz < minD * minD) {
        return { kind: 'tree', tree: tr, hitDist: sd };
      }
    }
  }
  return null;
}

function computeDetourWaypoint(
  world: ForestWorld,
  clampBound: number,
  a: AnimalEntity,
  obs: BlockingObstacle,
  navX: number,
  navZ: number,
  dirX: number,
  dirZ: number
): { x: number; z: number; sideSign: number } | null {
  const candidates: Array<[number, number]> = [];
  const checkClearance = a.radius + 0.35;

  if (obs.kind === 'platform') {
    const p = obs.plat;
    const cw = p.halfW + a.radius + 1.45;
    const cd = p.halfD + a.radius + 1.45;
    candidates.push(
      [p.x - cw, p.z - cd],
      [p.x + cw, p.z - cd],
      [p.x + cw, p.z + cd],
      [p.x - cw, p.z + cd]
    );
  } else if (obs.kind === 'log') {
    const l = obs.log;
    const invCos = Math.cos(l.yaw);
    const invSin = Math.sin(l.yaw);
    const endDist = l.halfLen + a.radius + 1.25;
    const sideOff = l.halfWidth + a.radius + 0.6;
    // Two end-cap clearance points along the log's lengthwise axis
    candidates.push(
      [l.x + endDist * invCos, l.z + endDist * invSin],
      [l.x - endDist * invCos, l.z - endDist * invSin],
      [l.x + endDist * invCos - sideOff * invSin, l.z + endDist * invSin + sideOff * invCos],
      [l.x - endDist * invCos + sideOff * invSin, l.z - endDist * invSin - sideOff * invCos]
    );
  } else {
    const cx = obs.kind === 'boulder' ? obs.boulder.x : obs.tree.x;
    const cz = obs.kind === 'boulder' ? obs.boulder.z : obs.tree.z;
    const r = obs.kind === 'boulder' ? obs.boulder.radius : obs.tree.radius;
    const toOx = cx - a.x;
    const toOz = cz - a.z;
    const dist = Math.max(0.1, Math.hypot(toOx, toOz));
    const fx = toOx / dist;
    const fz = toOz / dist;
    const px = -fz;
    const pz = fx;
    const lateral = r + a.radius + 1.2;
    const forward = Math.min(1.4, r * 0.6 + 0.55);
    candidates.push(
      [cx + px * lateral + fx * forward, cz + pz * lateral + fz * forward],
      [cx - px * lateral + fx * forward, cz - pz * lateral + fz * forward]
    );
  }

  let best: { x: number; z: number; sideSign: number } | null = null;
  let bestScore = Infinity;

  for (const [cx, cz] of candidates) {
    if (Math.abs(cx) > clampBound || Math.abs(cz) > clampBound) continue;
    const dToC = Math.hypot(cx - a.x, cz - a.z);
    if (dToC < 0.5) continue;
    const dCToNav = Math.hypot(navX - cx, navZ - cz);
    const cross = dirX * (cz - a.z) - dirZ * (cx - a.x);
    const sideSign = cross >= 0 ? 1 : -1;
    const hysteresis = a.avoidTimer > 0 && sideSign === a.avoidDir ? -4.2 : 0;
    const endBlocked = isPointBlocked(world, clampBound, cx, cz, a.y, checkClearance) ? 24 : 0;
    const pathBlocked = !isSegmentClear(world, clampBound, a.x, a.z, cx, cz, a.y, a.radius + 0.2) ? 16 : 0;
    const score = dToC + dCToNav + hysteresis + endBlocked + pathBlocked;
    if (score < bestScore) {
      bestScore = score;
      best = { x: cx, z: cz, sideSign };
    }
  }

  return best;
}

function findClearEscapePoint(
  world: ForestWorld,
  clampBound: number,
  a: AnimalEntity,
  baseAngle: number,
  preferredSign: number
): { x: number; z: number } {
  const probeAngles = [
    preferredSign * 1.15,
    preferredSign * 1.75,
    -preferredSign * 1.15,
    preferredSign * 2.35,
    -preferredSign * 1.75,
    Math.PI,
    preferredSign * 0.65,
    -preferredSign * 0.65,
  ];
  const clearance = a.radius + 0.35;

  for (const dist of [8.5, 5.5]) {
    for (const off of probeAngles) {
      const ang = baseAngle + off;
      const ex = a.x + Math.cos(ang) * dist;
      const ez = a.z + Math.sin(ang) * dist;
      if (Math.abs(ex) > clampBound || Math.abs(ez) > clampBound) continue;
      if (isSegmentClear(world, clampBound, a.x, a.z, ex, ez, a.y, clearance)) {
        return { x: ex, z: ez };
      }
    }
  }

  const fallbackAng = baseAngle + preferredSign * 2.0;
  return sanitizeGroundTarget(
    world,
    clampBound,
    a.x + Math.cos(fallbackAng) * 7.5,
    a.z + Math.sin(fallbackAng) * 7.5,
    a.y,
    a.radius
  );
}

export interface AnimalUpdateCallbacks {
  onAnimalShoot: (animal: AnimalEntity, aimX: number, aimY: number, aimZ: number) => void;
  onAnimalBounce: (animal: AnimalEntity) => void;
  onAnimalSurprise: (animal: AnimalEntity) => void;
  onAnimalVoice?: (animal: AnimalEntity, mood: 'idle' | 'alert') => void;
  onAnimalStep?: (animal: AnimalEntity) => void;
}

export function updateAnimals(
  animals: AnimalEntity[],
  projectiles: Projectile[],
  pickups: PowerUpPickup[],
  dt: number,
  playerX: number,
  playerY: number,
  playerZ: number,
  playerCamX: number,
  playerCamY: number,
  playerCamZ: number,
  tier: TierConfig,
  world: ForestWorld,
  cb: AnimalUpdateCallbacks,
  scene: THREE.Scene
): void {
  const clampBound = ARENA_HALF_SIZE - 3;

  for (const a of animals) {
    if (a.removed) continue;

    // Update floating emote bubble timer
    if (a.emoteTimer > 0) {
      a.emoteTimer -= dt;
      const pop = Math.min(1, (1.35 - Math.max(0, a.emoteTimer - 0.2)) * 6);
      a.emoteSprite.scale.set(1.75 * (0.85 + 0.15 * pop), 0.68 * (0.85 + 0.15 * pop), 1);
      if (a.emoteTimer <= 0) {
        a.emoteSprite.visible = false;
      }
    }

    // 1. Funny puffy-red panic defeat & fade-out sequence
    if (a.state === 'defeated') {
      a.defeatTimer -= dt;
      a.vy -= GRAVITY * dt;
      a.y += a.vy * dt;
      const gy = world.getSupportHeight(a.x, a.z, a.y);
      if (a.y < gy) {
        a.y = gy;
        a.vy = 0;
      }

      const puff = 1.48 + Math.sin(a.defeatTimer * 28) * 0.1;
      a.headPivot.scale.set(puff, puff * 0.94, puff);
      a.root.position.set(a.x, a.y, a.z);
      a.root.rotation.y += dt * 7.5;
      a.modelRoot.rotation.z = Math.sin(a.defeatTimer * 22) * 0.25;

      const fade = Math.max(0, Math.min(1, a.defeatTimer / 0.65));
      for (const mat of a.materials) mat.opacity = fade;
      (a.facePlane.material as THREE.MeshBasicMaterial).opacity = fade;
      a.contactShadow.visible = fade > 0.2;

      if (a.defeatTimer <= 0) {
        a.removed = true;
        scene.remove(a.root);
        a.hpBarTex.dispose();
        a.emoteTex.dispose();
        a.powerUpBadgeTex.dispose();
        (a.shieldBubble.material as THREE.Material).dispose();
        (a.powerUpAura.material as THREE.Material).dispose();
        (a.powerUpHalo.material as THREE.Material).dispose();
        for (const om of a.powerUpOrbMeshes) (om.material as THREE.Material).dispose();
        for (const mat of a.materials) mat.dispose();
      }
      continue;
    }

    // Tick AI active power-up timers & update unmistakable 3D power-up visuals!
    if (a.powerUps.superBerry > 0) a.powerUps.superBerry = Math.max(0, a.powerUps.superBerry - dt);
    if (a.powerUps.rapidBlaster > 0) a.powerUps.rapidBlaster = Math.max(0, a.powerUps.rapidBlaster - dt);
    if (a.powerUps.turboHop > 0) a.powerUps.turboHop = Math.max(0, a.powerUps.turboHop - dt);

    a.shieldBubble.visible = a.powerUps.acornShieldHp > 0;
    if (a.shieldBubble.visible) {
      const shPulse = 1 + Math.sin(a.animPhase * 2.4) * 0.04;
      a.shieldBubble.scale.setScalar((RIG_METRICS[a.species.archetype]?.shieldScale ?? 1.0) * shPulse);
    }

    const activeTokens: Array<{ emoji: string; label: string; color: string; hex: number }> = [];
    if (a.powerUps.superBerry > 0) {
      const c = POWERUP_CONFIGS.super_berry;
      activeTokens.push({ emoji: c.emoji, label: c.shortLabel, color: c.cssColor, hex: c.colorHex });
    }
    if (a.powerUps.rapidBlaster > 0) {
      const c = POWERUP_CONFIGS.rapid_blaster;
      activeTokens.push({ emoji: c.emoji, label: c.shortLabel, color: c.cssColor, hex: c.colorHex });
    }
    if (a.powerUps.turboHop > 0) {
      const c = POWERUP_CONFIGS.turbo_hop;
      activeTokens.push({ emoji: c.emoji, label: c.shortLabel, color: c.cssColor, hex: c.colorHex });
    }
    if (a.powerUps.acornShieldHp > 0) {
      const c = POWERUP_CONFIGS.acorn_shield;
      activeTokens.push({ emoji: c.emoji, label: c.shortLabel, color: c.cssColor, hex: c.colorHex });
    }

    const badgeKey = activeTokens.map((t) => t.label).join('|');
    if (badgeKey !== a.lastPowerUpBadgeKey) {
      a.lastPowerUpBadgeKey = badgeKey;
      drawPowerUpBadgeCanvas(a.powerUpBadgeCanvas, a.powerUpBadgeTex, activeTokens);
      a.powerUpBadgeSprite.visible = activeTokens.length > 0;
    }

    if (activeTokens.length > 0) {
      const primaryHex = activeTokens[0].hex;
      a.powerUpAura.visible = true;
      (a.powerUpAura.material as THREE.MeshBasicMaterial).color.setHex(primaryHex);
      a.powerUpAura.rotation.z += dt * 2.5;

      a.powerUpHalo.visible = true;
      (a.powerUpHalo.material as THREE.MeshBasicMaterial).color.setHex(primaryHex);
      a.powerUpHalo.rotation.z += dt * 3.0;
      const haloScale = 1 + Math.sin(a.animPhase * 2.5) * 0.08;
      a.powerUpHalo.scale.setScalar(haloScale);

      a.powerUpOrbs.visible = true;
      a.powerUpOrbs.rotation.y += dt * (a.powerUps.turboHop > 0 || a.powerUps.rapidBlaster > 0 ? 5.2 : 3.2);
      for (let oi = 0; oi < a.powerUpOrbMeshes.length; oi++) {
        const tok = activeTokens[oi % activeTokens.length];
        (a.powerUpOrbMeshes[oi].material as THREE.MeshBasicMaterial).color.setHex(tok.hex);
      }
    } else {
      a.powerUpAura.visible = false;
      a.powerUpHalo.visible = false;
      a.powerUpOrbs.visible = false;
    }

    // Cooldowns & reaction recovery
    if (a.laughCooldown > 0) a.laughCooldown = Math.max(0, a.laughCooldown - dt);
    if (a.surpriseCooldown > 0) a.surpriseCooldown = Math.max(0, a.surpriseCooldown - dt);
    if (a.dodgeCooldown > 0) a.dodgeCooldown = Math.max(0, a.dodgeCooldown - dt);

    if (a.hitFlash > 0) {
      a.hitFlash = Math.max(0, a.hitFlash - dt);
      const em = a.hitFlash > 0 ? 0.55 : 0;
      for (let i = 0; i < Math.min(3, a.materials.length); i++) {
        a.materials[i].emissive.setHex(0xff3d5e);
        a.materials[i].emissiveIntensity = em;
      }
    } else if (activeTokens.length > 0) {
      // Subtle colored emissive rim pulse on powered-up animal bodies!
      const pulseEm = 0.14 + Math.sin(a.animPhase * 2.2) * 0.08;
      for (let i = 0; i < Math.min(3, a.materials.length); i++) {
        a.materials[i].emissive.setHex(activeTokens[0].hex);
        a.materials[i].emissiveIntensity = pulseEm;
      }
    } else {
      for (let i = 0; i < Math.min(3, a.materials.length); i++) {
        a.materials[i].emissiveIntensity = 0;
      }
    }

    if (a.reactionTimer > 0) {
      a.reactionTimer = Math.max(0, a.reactionTimer - dt);
      if (a.reactionTimer === 0) {
        setAnimalFace(a, tier.tier >= 2 || a.team === 'ally' ? 'alert' : 'happy');
      }
    }

    // Determine primary target (enemies target player or nearest ally; allies target nearest enemy!)
    let tgtX = playerX;
    let tgtY = playerY;
    let tgtZ = playerZ;
    let hasValidTarget = a.team === 'enemy';

    if (a.team === 'ally') {
      let bestDist = Infinity;
      for (const other of animals) {
        if (other.removed || other.state === 'defeated' || other.team !== 'enemy') continue;
        const d = Math.hypot(other.x - a.x, other.z - a.z);
        if (d < bestDist) {
          bestDist = d;
          tgtX = other.x;
          tgtY = other.y + other.height * 0.6;
          tgtZ = other.z;
          hasValidTarget = true;
        }
      }
    } else {
      // Enemy also checks if an ally is much closer than the player
      const distPlayer = Math.hypot(playerX - a.x, playerZ - a.z);
      let bestDist = distPlayer;
      for (const other of animals) {
        if (other.removed || other.state === 'defeated' || other.team !== 'ally') continue;
        const d = Math.hypot(other.x - a.x, other.z - a.z);
        if (d < bestDist * 0.78) {
          bestDist = d;
          tgtX = other.x;
          tgtY = other.y + other.height * 0.6;
          tgtZ = other.z;
        }
      }
    }

    const distToPlayer = Math.hypot(playerX - a.x, playerZ - a.z);
    const distToTarget = Math.hypot(tgtX - a.x, tgtZ - a.z);

    // Pop-out Surprise Detection!
    if (a.team === 'enemy' && distToPlayer < 17) {
      const canSeeCam = world.hasLineOfSight(
        a.x,
        a.y + a.height * 0.7,
        a.z,
        playerCamX,
        playerCamY,
        playerCamZ
      );
      if (canSeeCam && !a.sawPlayerLastTick && distToPlayer < 13) {
        if (triggerAnimalSurprise(a)) {
          cb.onAnimalSurprise(a);
        }
      }
      a.sawPlayerLastTick = canSeeCam;
    } else {
      a.sawPlayerLastTick = false;
    }

    // Incoming projectile dodge for Tier 2–4 smart animals & allies!
    if ((tier.usesDodging || a.team === 'ally') && a.dodgeCooldown <= 0) {
      for (const p of projectiles) {
        if (!p.active) continue;
        const hostile = a.team === 'enemy' ? p.owner !== 'enemy' : p.owner === 'enemy';
        if (!hostile) continue;
        const dx = a.x - p.x;
        const dz = a.z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < 64 && dSq > 1.5) {
          const pSpeed = Math.hypot(p.vx, p.vz);
          if (pSpeed > 5) {
            const dot = (dx * p.vx + dz * p.vz) / (Math.sqrt(dSq) * pSpeed);
            if (dot > 0.92) {
              // Sidestep perpendicular to incoming berry, sanitized clear of obstacles!
              const perpX = -p.vz / pSpeed;
              const perpZ = p.vx / pSpeed;
              const side = a.flankSign;
              const safe = sanitizeGroundTarget(
                world,
                clampBound,
                a.x + perpX * side * 5.2,
                a.z + perpZ * side * 5.2,
                a.y,
                a.radius
              );
              a.targetX = safe.x;
              a.targetZ = safe.z;
              a.detourX = null;
              a.detourZ = null;
              a.detourTimer = 0;
              a.vy = Math.max(a.vy, a.species.hopHeight * 1.45);
              a.dodgeCooldown = 1.65;
              a.state = 'strafe';
              a.stateTimer = 0.9;
              break;
            }
          }
        }
      }
    }

    // Helper: find nearest bounce pad that can launch onto an elevated destination
    const findPadNearPoint = (px: number, pz: number, maxDist = 14.5) => {
      let bestPad = null as (typeof world.mushrooms)[number] | null;
      let bestDist = maxDist;
      for (const m of world.mushrooms) {
        const d = Math.hypot(m.x - px, m.z - pz);
        if (d < bestDist) {
          bestDist = d;
          bestPad = m;
        }
      }
      return bestPad;
    };

    // If heading for a power-up that was already grabbed, immediately re-evaluate
    if (a.state === 'powerup') {
      const stillThere = pickups.some((pu) => pu.id === a.targetPowerUpId && pu.active);
      if (!stillThere) {
        a.targetPowerUpId = null;
        a.climbingPadTarget = null;
        a.detourX = null;
        a.detourZ = null;
        a.detourTimer = 0;
        a.stateTimer = 0;
      }
    }

    // Helper: find best reachable active power-up within range
    const findNearbyPowerUp = (maxRange: number): PowerUpPickup | null => {
      let best: PowerUpPickup | null = null;
      let bestScore = Infinity;
      for (const pu of pickups) {
        if (!pu.active) continue;
        const needsClimb = pu.y > a.y + 1.15;
        if (needsClimb) {
          if (!tier.usesBouncePads && a.team !== 'ally') continue;
          if (!findPadNearPoint(pu.x, pu.z, 14.5)) continue;
        }
        const d = Math.hypot(pu.x - a.x, pu.z - a.z);
        if (d > maxRange) continue;
        // Prioritize Acorn Shield when hurt
        const bonus = pu.type === 'acorn_shield' && a.hp < a.maxHp * 0.65 ? -8 : 0;
        const score = d + bonus + (needsClimb ? 6 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = pu;
        }
      }
      return best;
    };

    a.stateTimer -= dt;
    if (a.avoidTimer > 0) a.avoidTimer = Math.max(0, a.avoidTimer - dt);

    // 2. Escalating Tactical AI Brain
    if (a.stateTimer <= 0) {
      a.targetPowerUpId = null;
      a.climbingPadTarget = null;
      a.detourX = null;
      a.detourZ = null;
      a.detourTimer = 0;

      // Check for nearby power-ups (smart tiers & allies actively contest them; Tier 1 grabs very close ones)
      const puRange = a.team === 'ally' ? 34 : tier.tier === 1 ? 11 : 18 + tier.tier * 6;
      const nearbyPu = findNearbyPowerUp(puRange);
      const wantsPowerUp =
        nearbyPu !== null &&
        (a.team === 'ally' || tier.tier >= 2
          ? Math.hypot(nearbyPu.x - a.x, nearbyPu.z - a.z) < 15 || Math.random() < 0.65
          : Math.random() < 0.45);

      if (wantsPowerUp && nearbyPu) {
        a.state = 'powerup';
        a.targetPowerUpId = nearbyPu.id;
        a.targetX = nearbyPu.x;
        a.targetZ = nearbyPu.z;
        if (nearbyPu.y > a.y + 1.15) {
          const pad = findPadNearPoint(nearbyPu.x, nearbyPu.z, 14.5);
          if (pad) {
            a.climbingPadTarget = {
              padX: pad.x,
              padZ: pad.z,
              destX: nearbyPu.x,
              destZ: nearbyPu.z,
              destY: nearbyPu.y,
            };
          }
        }
        a.stateTimer = 5.0;
      } else if (tier.tier === 1 && a.team === 'enemy') {
        if (distToPlayer < 10.0) {
          a.state = 'startle';
          a.stateTimer = 2.1;
          const dx = (a.x - playerX) / Math.max(0.1, distToPlayer);
          const dz = (a.z - playerZ) / Math.max(0.1, distToPlayer);
          const safe = sanitizeGroundTarget(world, clampBound, a.x + dx * 16, a.z + dz * 16, a.y, a.radius);
          a.targetX = safe.x;
          a.targetZ = safe.z;
        } else if (Math.random() < 0.32) {
          a.state = 'graze';
          a.stateTimer = 1.6 + Math.random() * 1.8;
        } else {
          a.state = 'wander';
          a.stateTimer = 2.6 + Math.random() * 2.5;
          const safe = sanitizeGroundTarget(
            world,
            clampBound,
            a.x + (Math.random() - 0.5) * 28,
            a.z + (Math.random() - 0.5) * 28,
            a.y,
            a.radius
          );
          a.targetX = safe.x;
          a.targetZ = safe.z;
        }
      } else if (a.state === 'cover' && hasValidTarget && distToTarget < 42) {
        // Peek out laterally from behind tree/boulder/log cover to take a shot!
        const toTX = tgtX - a.coverX;
        const toTZ = tgtZ - a.coverZ;
        const tLen = Math.max(0.1, Math.hypot(toTX, toTZ));
        const rightX = -toTZ / tLen;
        const rightZ = toTX / tLen;
        a.peekSide *= -1;
        a.state = 'peek';
        const safe = sanitizeGroundTarget(
          world,
          clampBound,
          a.coverX + rightX * a.peekSide * 2.2,
          a.coverZ + rightZ * a.peekSide * 2.2,
          a.y,
          a.radius
        );
        a.targetX = safe.x;
        a.targetZ = safe.z;
        a.stateTimer = 1.45;
      } else {
        // Smart tactical decision tree (Tier 2-4 & Allies)
        const needsHealOrReload =
          (tier.usesBushHeal && a.hp < a.maxHp * 0.48) || a.ammoLeft <= 0;

        if (needsHealOrReload && world.bushes.length > 0) {
          let bestBush = world.bushes[0];
          let bestD = Infinity;
          for (const b of world.bushes) {
            const d = Math.hypot(b.x - a.x, b.z - a.z);
            if (d < bestD) {
              bestD = d;
              bestBush = b;
            }
          }
          a.state = 'bush_heal';
          a.targetX = bestBush.x;
          a.targetZ = bestBush.z;
          a.stateTimer = 4.2;
        } else if (tier.usesBouncePads && Math.random() < 0.22 && a.y < 1.5 && world.mushrooms.length > 0) {
          let bestM = world.mushrooms[0];
          let bestD = Infinity;
          for (const m of world.mushrooms) {
            const d = Math.hypot(m.x - a.x, m.z - a.z);
            if (d < bestD) {
              bestD = d;
              bestM = m;
            }
          }
          a.state = 'flank';
          a.targetX = bestM.x;
          a.targetZ = bestM.z;
          a.stateTimer = 2.8;
        } else if ((tier.usesCover || a.team === 'ally') && Math.random() < 0.44 && world.coverSpots.length > 0) {
          // Pick best nearby tree, boulder, or fallen log for cover!
          let bestSpot = world.coverSpots[0];
          let bestScore = Infinity;
          for (const s of world.coverSpots) {
            const dMe = Math.hypot(s.x - a.x, s.z - a.z);
            const dTgt = Math.hypot(s.x - tgtX, s.z - tgtZ);
            if (dTgt < 5 || dTgt > 42) continue;
            const score = dMe + Math.abs(dTgt - 18) * 0.45;
            if (score < bestScore) {
              bestScore = score;
              bestSpot = s;
            }
          }
          const awayX = bestSpot.x - tgtX;
          const awayZ = bestSpot.z - tgtZ;
          const alen = Math.max(0.1, Math.hypot(awayX, awayZ));
          a.state = 'cover';
          const safe = sanitizeGroundTarget(
            world,
            clampBound,
            bestSpot.x + (awayX / alen) * (bestSpot.radius + 1.15),
            bestSpot.z + (awayZ / alen) * (bestSpot.radius + 1.15),
            a.y,
            a.radius
          );
          a.coverX = safe.x;
          a.coverZ = safe.z;
          a.targetX = safe.x;
          a.targetZ = safe.z;
          a.stateTimer = 2.4;
        } else if (hasValidTarget) {
          // Coordinated pincer flank around the target!
          a.state = 'flank';
          a.stateTimer = 1.9 + Math.random() * 1.2;
          const toTX = tgtX - a.x;
          const toTZ = tgtZ - a.z;
          const desiredRange = a.team === 'ally' ? 14 : Math.max(12, 22 - tier.tier * 2);
          const approach = distToTarget > desiredRange ? 0.35 : -0.18;
          const ang = Math.atan2(toTZ, toTX) + a.flankSign * (Math.PI * (0.44 - approach));
          const safe = sanitizeGroundTarget(
            world,
            clampBound,
            a.x + Math.cos(ang) * 14,
            a.z + Math.sin(ang) * 14,
            a.y,
            a.radius
          );
          a.targetX = safe.x;
          a.targetZ = safe.z;
        } else {
          // Ally patrols near player if all enemies are far
          a.state = 'wander';
          a.stateTimer = 2.0;
          const safe = sanitizeGroundTarget(
            world,
            clampBound,
            playerX + (Math.random() - 0.5) * 12,
            playerZ + (Math.random() - 0.5) * 12,
            a.y,
            a.radius
          );
          a.targetX = safe.x;
          a.targetZ = safe.z;
        }
      }
    }

    // 3. Movement execution with Committed Detour Waypoints + Fan-Ray Context Steering!
    const turboSpeedMult = a.powerUps.turboHop > 0 ? 1.42 : 1.0;
    const turboJumpMult = a.powerUps.turboHop > 0 ? 1.35 : 1.0;
    let moveSpeed = a.species.speed * (0.88 + tier.tier * 0.11) * turboSpeedMult;
    if (a.state === 'graze') moveSpeed = 0;
    if (a.state === 'startle' || a.state === 'bush_heal') moveSpeed *= 1.28;
    if (a.state === 'powerup') moveSpeed *= 1.18;

    // Route through bounce pad first if climbing to an elevated target!
    let navX = a.targetX;
    let navZ = a.targetZ;
    let isAirborneClimb = false;
    if (a.climbingPadTarget) {
      if (a.y >= a.climbingPadTarget.destY - 0.65) {
        // Reached the elevated platform! Head straight to the destination
        navX = a.climbingPadTarget.destX;
        navZ = a.climbingPadTarget.destZ;
        a.climbingPadTarget = null;
        a.detourX = null;
        a.detourZ = null;
        a.detourTimer = 0;
      } else if (a.vy > 3.5 || a.y > a.climbingPadTarget.destY - 1.4) {
        // Launched by bounce pad — steer directly onto the platform top!
        navX = a.climbingPadTarget.destX;
        navZ = a.climbingPadTarget.destZ;
        isAirborneClimb = true;
      } else {
        // Still on ground — walk to the bounce pad first!
        navX = a.climbingPadTarget.padX;
        navZ = a.climbingPadTarget.padZ;
      }
    }

    // Check bush heal/reload completion immediately upon reaching the bush radius (fixes getting stuck next to bushes!)
    const distToNav = Math.hypot(navX - a.x, navZ - a.z);
    if (a.state === 'bush_heal' && distToNav <= 2.45) {
      if (a.hp < a.maxHp) {
        a.hp = Math.min(a.maxHp, a.hp + 26);
        updateHpBarCanvas(
          a.hpBarCanvas,
          a.hpBarTex,
          a.species,
          a.team,
          a.hp,
          a.maxHp,
          a.powerUps.acornShieldHp,
          a.powerUps.acornShieldMax
        );
        showAnimalEmote(a, '🌿 Heal!', '#49e06b', 1.0);
      }
      let closestBush = world.bushes[0];
      let minBD = Infinity;
      for (const b of world.bushes) {
        const bd = Math.hypot(b.x - a.x, b.z - a.z);
        if (bd < minBD) {
          minBD = bd;
          closestBush = b;
        }
      }
      if (closestBush) {
        a.ammoId = closestBush.ammoId;
        a.ammoTier = closestBush.ammoTier;
        a.ammoLeft = AMMO_CONFIGS[closestBush.ammoId].magSize;
      } else {
        a.ammoLeft = 8;
      }
      a.detourX = null;
      a.detourZ = null;
      a.detourTimer = 0;
      a.state = 'flank';
      a.stateTimer = 0.25;
    }

    const toTX = navX - a.x;
    const toTZ = navZ - a.z;
    const tDist = Math.hypot(toTX, toTZ);

    if (moveSpeed > 0 && tDist > 0.72) {
      let desiredDirX = toTX / tDist;
      let desiredDirZ = toTZ / tDist;

      if (!isAirborneClimb) {
        // 3a. Follow active committed detour waypoint if valid
        if (a.detourX !== null && a.detourZ !== null) {
          a.detourTimer -= dt;
          const dDetour = Math.hypot(a.detourX - a.x, a.detourZ - a.z);
          const canCutBack =
            a.detourTimer < 0.95 &&
            isSegmentClear(world, clampBound, a.x, a.z, navX, navZ, a.y, a.radius + 0.4);
          if (dDetour < 1.1 || a.detourTimer <= 0 || canCutBack) {
            a.detourX = null;
            a.detourZ = null;
            a.detourTimer = 0;
          }
        }

        // 3b. If no active detour, check lookahead for any blocking platform, log, boulder, or tree
        if (a.detourX === null) {
          const lookDist = Math.min(tDist, 5.2 + a.radius);
          const blocking = findBlockingObstacle(
            world,
            a.x,
            a.z,
            desiredDirX,
            desiredDirZ,
            lookDist,
            a.y,
            a.radius + 0.42
          );
          if (blocking) {
            const detour = computeDetourWaypoint(
              world,
              clampBound,
              a,
              blocking,
              navX,
              navZ,
              desiredDirX,
              desiredDirZ
            );
            if (detour) {
              a.detourX = detour.x;
              a.detourZ = detour.z;
              a.detourTimer = blocking.kind === 'platform' ? 1.5 : 1.15;
              if (a.avoidTimer <= 0) {
                a.avoidDir = detour.sideSign;
              }
              a.avoidTimer = Math.max(a.avoidTimer, 1.35);
            }
          }
        }

        // Aim toward active detour waypoint if we have one
        if (a.detourX !== null && a.detourZ !== null) {
          const dx = a.detourX - a.x;
          const dz = a.detourZ - a.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.1) {
            desiredDirX = dx / d;
            desiredDirZ = dz / d;
          }
        }

        // 3c. Fan-ray context steering for tight obstacle clusters (prevents left/right vibration!)
        const probeClearance = a.radius + 0.28;
        const nearBlocked = isPointBlocked(
          world,
          clampBound,
          a.x + desiredDirX * (a.radius + 0.95),
          a.z + desiredDirZ * (a.radius + 0.95),
          a.y,
          probeClearance
        );
        const midBlocked =
          nearBlocked ||
          isPointBlocked(
            world,
            clampBound,
            a.x + desiredDirX * (a.radius + 2.05),
            a.z + desiredDirZ * (a.radius + 2.05),
            a.y,
            probeClearance
          );

        if (midBlocked) {
          let bestAng = 0;
          let bestScore = -Infinity;
          let chosenDirX = desiredDirX;
          let chosenDirZ = desiredDirZ;

          for (const ang of STEER_FAN_ANGLES) {
            const cos = Math.cos(ang);
            const sin = Math.sin(ang);
            const cdx = desiredDirX * cos - desiredDirZ * sin;
            const cdz = desiredDirX * sin + desiredDirZ * cos;

            const bNear = isPointBlocked(
              world,
              clampBound,
              a.x + cdx * (a.radius + 0.95),
              a.z + cdz * (a.radius + 0.95),
              a.y,
              probeClearance
            );
            const bMid = isPointBlocked(
              world,
              clampBound,
              a.x + cdx * (a.radius + 2.05),
              a.z + cdz * (a.radius + 2.05),
              a.y,
              probeClearance
            );

            let score = cdx * desiredDirX + cdz * desiredDirZ;
            // Continuity bonus with current heading prevents rapid back-and-forth flipping
            score += 0.45 * (cdx * a.steerDirX + cdz * a.steerDirZ);
            // Committed sidestep hysteresis
            if (ang !== 0) {
              const angSign = ang > 0 ? 1 : -1;
              if (angSign === a.avoidDir) score += 0.32;
            }
            if (bNear) score -= 4.5;
            if (bMid) score -= 1.6;

            if (score > bestScore) {
              bestScore = score;
              bestAng = ang;
              chosenDirX = cdx;
              chosenDirZ = cdz;
            }
          }

          if (bestAng !== 0 && a.avoidTimer <= 0) {
            a.avoidDir = bestAng > 0 ? 1 : -1;
            a.avoidTimer = 1.05;
          }
          desiredDirX = chosenDirX;
          desiredDirZ = chosenDirZ;
        }
      }

      // 3d. Smooth angular velocity clamping on steering direction (eliminates 1-frame snap/vibration!)
      const curAng = Math.atan2(a.steerDirZ, a.steerDirX);
      const tgtAng = Math.atan2(desiredDirZ, desiredDirX);
      let angDiff = tgtAng - curAng;
      while (angDiff > Math.PI) angDiff -= Math.PI * 2;
      while (angDiff < -Math.PI) angDiff += Math.PI * 2;
      const maxTurn = (isAirborneClimb ? 12.0 : 6.8) * dt;
      const clampedStep = Math.max(-maxTurn, Math.min(maxTurn, angDiff));
      const nextAng = curAng + clampedStep;
      a.steerDirX = Math.cos(nextAng);
      a.steerDirZ = Math.sin(nextAng);

      const damp = 1 - Math.exp(-12 * dt);
      a.vx += (a.steerDirX * moveSpeed - a.vx) * damp;
      a.vz += (a.steerDirZ * moveSpeed - a.vz) * damp;
    } else {
      const stopDamp = Math.exp(-10 * dt);
      a.vx *= stopDamp;
      a.vz *= stopDamp;
    }

    // Periodic animal hops
    a.hopTimer -= dt;
    const supportY = world.getSupportHeight(a.x, a.z, a.y);
    const grounded = a.y <= supportY + 0.08 && a.vy <= 0;
    if (grounded && a.hopTimer <= 0 && moveSpeed > 0 && tDist > 0.72) {
      a.vy = a.species.hopHeight * 2.1 * turboJumpMult;
      a.hopTimer = (1.2 + Math.random() * 2.2) / (a.powerUps.turboHop > 0 ? 1.3 : 1.0);
    }

    // Bounce mushroom interaction
    for (const m of world.mushrooms) {
      const md = Math.hypot(a.x - m.x, a.z - m.z);
      if (md < m.radius && Math.abs(a.y - m.y) < 1.9 && a.vy <= 1.0) {
        a.vy = m.launchVy * (a.powerUps.turboHop > 0 ? 1.0 : 0.88);
        m.squish = 1.0;
        cb.onAnimalBounce(a);
      }
    }

    // Gravity + collision integration
    const prevX = a.x;
    const prevZ = a.z;
    a.vy -= GRAVITY * dt;
    a.x += a.vx * dt;
    a.z += a.vz * dt;
    a.y += a.vy * dt;

    const resolved = world.resolveCircleCollisions(a.x, a.z, a.y, a.radius, a.height);
    a.x = resolved.x;
    a.z = resolved.z;

    const finalSupport = world.getSupportHeight(a.x, a.z, a.y);
    if (a.y < finalSupport) {
      a.y = finalSupport;
      a.vy = 0;
    }

    a.x = Math.max(-clampBound, Math.min(clampBound, a.x));
    a.z = Math.max(-clampBound, Math.min(clampBound, a.z));

    // Robust Rolling-Window + Wall-Press Stuck Detection & Clear-Path Recovery
    const actualMove = Math.hypot(a.x - prevX, a.z - prevZ);
    if (moveSpeed > 0.8 && tDist > 0.72) {
      const expectedMove = moveSpeed * dt;
      if (actualMove < expectedMove * 0.22) {
        a.stuckTimer += dt;
      } else {
        a.stuckTimer = Math.max(0, a.stuckTimer - dt * 1.4);
      }

      a.progressCheckTimer += dt;
      let rollingStuck = false;
      if (a.progressCheckTimer >= 0.45) {
        const netProgress = Math.hypot(a.x - a.progressCheckX, a.z - a.progressCheckZ);
        const minNetProgress = Math.max(0.55, moveSpeed * a.progressCheckTimer * 0.28);
        if (netProgress < minNetProgress) {
          rollingStuck = true;
          a.stuckTimer += 0.42;
        } else {
          a.stuckTimer = Math.max(0, a.stuckTimer - 0.35);
        }
        a.progressCheckX = a.x;
        a.progressCheckZ = a.z;
        a.progressCheckTimer = 0;
      }

      if (rollingStuck || a.stuckTimer > 0.35) {
        const baseAng = Math.atan2(a.steerDirZ, a.steerDirX);
        if (a.stuckTimer > 0.85) {
          // Full replan to a verified clear waypoint
          a.stuckTimer = 0;
          a.climbingPadTarget = null;
          a.flankSign *= -1;
          a.avoidDir *= -1;
          a.avoidTimer = 1.65;
          const esc = findClearEscapePoint(world, clampBound, a, baseAng, a.avoidDir);
          a.targetX = esc.x;
          a.targetZ = esc.z;
          a.detourX = null;
          a.detourZ = null;
          a.detourTimer = 0;
          a.steerDirX = (esc.x - a.x) / Math.max(0.01, Math.hypot(esc.x - a.x, esc.z - a.z));
          a.steerDirZ = (esc.z - a.z) / Math.max(0.01, Math.hypot(esc.x - a.x, esc.z - a.z));
          a.stateTimer = Math.min(a.stateTimer, 1.1);
          if (grounded) {
            a.vy = Math.max(a.vy, a.species.hopHeight * 1.45);
          }
        } else if (a.detourX === null || rollingStuck) {
          // First strike: immediately commit a verified clear detour waypoint around the obstacle
          a.avoidDir *= -1;
          a.avoidTimer = 1.45;
          const esc = findClearEscapePoint(world, clampBound, a, baseAng, a.avoidDir);
          a.detourX = esc.x;
          a.detourZ = esc.z;
          a.detourTimer = 1.25;
        }
      }
    } else {
      a.stuckTimer = Math.max(0, a.stuckTimer - dt * 3.0);
      a.progressCheckX = a.x;
      a.progressCheckZ = a.z;
      a.progressCheckTimer = 0;
    }
    a.lastX = a.x;
    a.lastZ = a.z;

    // Facing direction
    const actualSpeed = Math.min(moveSpeed > 0 ? moveSpeed * 1.2 : 12, actualMove / Math.max(dt, 1e-4));
    const speedMag = Math.hypot(a.vx, a.vz);
    let desiredYaw = a.yaw;
    const canFire = a.team === 'ally' || tier.canShootBack;
    if (canFire && hasValidTarget && distToTarget < 36 && a.state !== 'bush_heal' && a.state !== 'powerup') {
      desiredYaw = Math.atan2(tgtX - a.x, tgtZ - a.z);
    } else if (speedMag > 0.35) {
      desiredYaw = Math.atan2(a.vx, a.vz);
    }
    let diff = desiredYaw - a.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    a.yaw += diff * Math.min(1, dt * 8.5);

    // 4. Higher-tier AI & Ally shooting (with Rapid Blaster & ammo-tier fire-rate scaling!)
    if (canFire && hasValidTarget && distToTarget < 42 && a.ammoLeft > 0) {
      a.shotCooldown -= dt;
      if (a.shotCooldown <= 0) {
        const aimX = a.team === 'enemy' && tgtX === playerX ? playerCamX : tgtX;
        const aimY = a.team === 'enemy' && tgtX === playerX ? playerCamY - 0.2 : tgtY;
        const aimZ = a.team === 'enemy' && tgtX === playerX ? playerCamZ : tgtZ;
        if (world.hasLineOfSight(a.x, a.y + 1.15, a.z, aimX, aimY, aimZ)) {
          const spread = a.team === 'ally' ? 0.85 : Math.max(0.38, 2.0 - tier.tier * 0.42);
          cb.onAnimalShoot(
            a,
            aimX + (Math.random() - 0.5) * spread,
            aimY + (Math.random() - 0.5) * 0.35,
            aimZ + (Math.random() - 0.5) * spread
          );
          a.ammoLeft = Math.max(0, a.ammoLeft - 1);
          const baseInterval = a.team === 'ally' ? 1.8 : tier.aiShotInterval;
          const ammoPace = a.ammoTier === 3 ? 1.55 : a.ammoTier === 2 ? 1.15 : 0.9;
          const rapidMult = a.powerUps.rapidBlaster > 0 ? 0.48 : 1.0;
          a.shotCooldown = baseInterval * ammoPace * rapidMult * (0.78 + Math.random() * 0.44);
        } else {
          a.shotCooldown = 0.45;
        }
      }
    }

    // 5. Procedural semi-realistic cartoon animation (gait driven by actual ground movement!)
    const animSpeed = Math.min(speedMag, actualSpeed);
    a.animPhase += dt * (animSpeed > 0.45 ? 11.8 : 3.4);
    a.root.position.set(a.x, a.y, a.z);
    a.root.rotation.y = a.yaw;

    // Periodic 3D species vocalization when within earshot
    if (cb.onAnimalVoice && distToPlayer < 55) {
      a.voiceTimer -= dt;
      if (a.voiceTimer <= 0) {
        const mood = a.state === 'startle' || a.state === 'peek' || a.state === 'flank' ? 'alert' : 'idle';
        cb.onAnimalVoice(a, mood);
        a.voiceTimer = 6.0 + Math.random() * 7.5;
      }
    }

    // Soft 3D footsteps for nearby moving animals
    if (cb.onAnimalStep && grounded && animSpeed > 1.2 && distToPlayer < 24) {
      const prevStep = a.stepPhase;
      a.stepPhase += dt * (animSpeed * 1.45);
      if (Math.floor(a.stepPhase / Math.PI) > Math.floor(prevStep / Math.PI)) {
        cb.onAnimalStep(a);
      }
    }

    const bob = animSpeed > 0.45 ? Math.abs(Math.sin(a.animPhase)) * 0.12 : 0;
    a.modelRoot.position.y = bob;

    if (a.teamFlag) {
      a.teamFlag.rotation.y = Math.sin(a.animPhase * 1.8 + a.id) * 0.28;
    }

    // Expressive head & ear poses based on current face mood!
    if (a.faceMood === 'laugh') {
      a.headPivot.rotation.x = -0.14 + Math.sin(a.animPhase * 3.5) * 0.14;
      a.headPivot.rotation.z = Math.sin(a.animPhase * 2.5) * 0.12;
    } else if (a.faceMood === 'surprised') {
      a.headPivot.rotation.x = -0.2;
      a.headPivot.rotation.z = 0;
    } else if (a.faceMood === 'hit') {
      a.headPivot.rotation.x = -0.26;
      a.headPivot.rotation.z = 0.18;
    } else {
      a.headPivot.rotation.x =
        a.state === 'graze' ? 0.32 + Math.sin(a.animPhase * 2) * 0.12 : Math.sin(a.animPhase * 0.5) * 0.05;
      a.headPivot.rotation.z = 0;
    }

    // Animate ears expressively!
    for (let i = 0; i < a.ears.length; i++) {
      const ear = a.ears[i];
      if (a.faceMood === 'surprised') {
        ear.rotation.x = -0.22; // perked straight up!
      } else if (a.faceMood === 'hit') {
        ear.rotation.x = 0.52; // flattened back!
      } else if (a.faceMood === 'laugh') {
        ear.rotation.x = Math.sin(a.animPhase * 4.0 + i) * 0.25;
      } else {
        ear.rotation.x = Math.sin(a.animPhase * 0.9 + i * 1.4) * 0.08;
      }
    }

    if (a.tail) {
      a.tail.rotation.y = Math.sin(a.animPhase * 1.5) * 0.32;
    }
    for (let i = 0; i < a.legs.length; i++) {
      const swing = speedMag > 0.4 ? Math.sin(a.animPhase + i * Math.PI) * 0.48 : 0;
      a.legs[i].rotation.x = swing;
    }
  }
}
