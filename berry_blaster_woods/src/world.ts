import * as THREE from 'three';
import type {
  AmmoId,
  AmmoTier,
  BerryBush,
  BiomeId,
  BoulderCollider,
  BounceMushroom,
  ForestArchetype,
  LogObstacle,
  PlatformBox,
  PowerUpType,
  TreeCollider,
} from './types';
import { AMMO_CONFIGS, ARENA_HALF_SIZE, BIOMES } from './config';
import { createDetailedAmmoMesh, getBiomeGroundTexture } from './ammoVisuals';

export interface LoadedModels {
  blaster: THREE.Group;
  pine: THREE.Group;
  oak: THREE.Group;
  log: THREE.Group;
  boulder: THREE.Group;
  powerup: THREE.Group;
  mushroom: THREE.Group;
  bush: THREE.Group;
  berry: THREE.Group;
  animals: Record<ForestArchetype, THREE.Group>;
}

export interface CoverSpot {
  x: number;
  z: number;
  radius: number;
  kind: 'log' | 'boulder' | 'tree';
}

export interface PowerUpSpawnDef {
  type: PowerUpType;
  x: number;
  z: number;
  onPlatform?: boolean;
}

export interface ForestWorld {
  biome: BiomeId;
  root: THREE.Group;
  logs: LogObstacle[];
  boulders: BoulderCollider[];
  platforms: PlatformBox[];
  trees: TreeCollider[];
  mushrooms: BounceMushroom[];
  bushes: BerryBush[];
  coverSpots: CoverSpot[];
  powerUpSpawns: PowerUpSpawnDef[];
  waterMesh: THREE.Mesh;
  waterUniforms: { uTime: { value: number } };
  sampleWaterZ(x: number): number;
  getTerrainHeight(x: number, z: number): number;
  getSupportHeight(x: number, z: number, currentY: number): number;
  resolveCircleCollisions(
    x: number,
    z: number,
    y: number,
    radius: number,
    height: number
  ): { x: number; z: number };
  shouldAutoJump(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    radius: number,
    maxClearHeight: number
  ): boolean;
  setBushBerryColor(hex: number): void;
  updateProps(dt: number, elapsed: number): void;
  syncSkyToCamera(x: number, y: number, z: number): void;
  hasLineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number
  ): boolean;
  dispose(): void;
}

/** Biome-specific winding creek / canyon wash / reef trench / ice fissure Z center as a function of X. */
export function sampleBiomeWaterZ(biome: BiomeId, x: number): number {
  if (biome === 'desert') {
    return 4 + Math.sin(x * 0.048) * 12.0 - x * 0.14;
  }
  if (biome === 'ocean') {
    return -12 + Math.cos(x * 0.055) * 9.5 + Math.sin(x * 0.03) * 4.5;
  }
  if (biome === 'tundra') {
    return -2 - Math.cos(x * 0.05) * 13.5;
  }
  return -8 + Math.sin(x * 0.068) * 9.5 + Math.cos(x * 0.032) * 4.0;
}

/** Winding creek Z center (forest default) kept for backwards compatibility. */
export function sampleCreekZ(x: number): number {
  return sampleBiomeWaterZ('forest', x);
}

export function sampleBiomeTerrainHeight(biome: BiomeId, x: number, z: number): number {
  const r = Math.hypot(x, z);
  const rim = Math.max(0, (r - 64) * 0.18);
  const wz = sampleBiomeWaterZ(biome, x);

  if (biome === 'desert') {
    const dunes =
      Math.sin(x * 0.052 + z * 0.03) * 1.05 +
      Math.cos(z * 0.058 - x * 0.025) * 0.62;
    const ridgeW = Math.exp(-((x + 48) ** 2 + (z + 18) ** 2) / 360) * 2.8;
    const ridgeE = Math.exp(-((x - 48) ** 2 + (z - 12) ** 2) / 360) * 2.6;
    const northButte = Math.exp(-((x) ** 2 + (z + 52) ** 2) / 340) * 2.4;
    const washDist = Math.abs(z - wz);
    const washDip = washDist < 5.2 ? -0.95 * Math.cos((washDist / 5.2) * Math.PI * 0.5) : 0;
    return dunes + rim + ridgeW + ridgeE + northButte + washDip;
  }

  if (biome === 'ocean') {
    const seabed =
      Math.sin(x * 0.048) * Math.cos(z * 0.048) * 0.78 +
      Math.sin((x + z) * 0.04) * 0.48;
    // Raised coral atoll rim around central sunken lagoon
    const lagoonDist = Math.hypot(x, z + 6);
    const atollRing = Math.exp(-((lagoonDist - 36) ** 2) / 260) * 1.85;
    const lagoonBowl = lagoonDist < 18 ? -0.75 * Math.cos((lagoonDist / 18) * Math.PI * 0.5) : 0;
    const trenchDist = Math.abs(z - wz);
    const trenchDip = trenchDist < 5.4 ? -1.2 * Math.cos((trenchDist / 5.4) * Math.PI * 0.5) : 0;
    return seabed + rim + atollRing + lagoonBowl + trenchDip;
  }

  if (biome === 'tundra') {
    const snowHills =
      Math.sin(x * 0.06) * Math.cos(z * 0.055) * 0.82 +
      Math.cos((x - z) * 0.042) * 0.55;
    // Symmetrical glacial crater rim + northern citadel rise
    const craterDist = Math.hypot(x, z);
    const craterRim = Math.exp(-((craterDist - 32) ** 2) / 240) * 2.0;
    const northPeak = Math.exp(-(x ** 2 + (z + 46) ** 2) / 320) * 2.6;
    const iceDist = Math.abs(z - wz);
    const iceDip = iceDist < 4.6 ? -0.95 * Math.cos((iceDist / 4.6) * Math.PI * 0.5) : 0;
    return snowHills + rim + craterRim + northPeak + iceDip;
  }

  // Forest default
  const gentle =
    Math.sin(x * 0.065) * Math.cos(z * 0.058) * 0.65 +
    Math.sin((x - z) * 0.038) * 0.42;
  const knollNW = Math.exp(-((x + 42) ** 2 + (z + 34) ** 2) / 280) * 2.4;
  const knollNE = Math.exp(-((x - 44) ** 2 + (z + 30) ** 2) / 280) * 2.2;
  const knollSW = Math.exp(-((x + 44) ** 2 + (z - 28) ** 2) / 260) * 1.7;
  const creekDist = Math.abs(z - wz);
  const creekDip =
    creekDist < 4.8 ? -1.05 * Math.cos((creekDist / 4.8) * Math.PI * 0.5) : 0;
  return gentle + rim + knollNW + knollNE + knollSW + creekDip;
}

export function sampleTerrainHeight(x: number, z: number): number {
  return sampleBiomeTerrainHeight('forest', x, z);
}

const nodeLabelTexCache = new Map<AmmoId, THREE.CanvasTexture>();
function getAmmoNodeLabelTex(ammoId: AmmoId): THREE.CanvasTexture {
  if (nodeLabelTexCache.has(ammoId)) return nodeLabelTexCache.get(ammoId)!;
  const cfg = AMMO_CONFIGS[ammoId];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 76;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.fillStyle = 'rgba(12, 24, 18, 0.84)';
  ctx.strokeStyle = cfg.cssColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(6, 6, c.width - 12, c.height - 12, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 23px "Varela Round", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${cfg.emoji} ${cfg.name}`, c.width / 2, 34);

  ctx.fillStyle = cfg.cssColor;
  ctx.font = 'bold 16px "Varela Round", sans-serif';
  ctx.fillText(cfg.tierLabel, c.width / 2, 57);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  nodeLabelTexCache.set(ammoId, tex);
  return tex;
}

// ===================== DETAILED PROCEDURAL CACTUS & CORAL TEXTURES =====================

let cachedCactusMat: THREE.MeshStandardMaterial | null = null;
let cachedCactusBlossomMat: THREE.MeshStandardMaterial | null = null;

function getCactusMaterial(): THREE.MeshStandardMaterial {
  if (cachedCactusMat) return cachedCactusMat;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const bc = document.createElement('canvas');
  bc.width = size;
  bc.height = size;
  const bctx = bc.getContext('2d')!;

  // Rich ribbed saguaro cactus texture: 10 vertical accordion ribs + areoles + radiating spine clusters!
  const ribs = 10;
  const ribW = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const x0 = i * ribW;
    // Color gradient across each rib (deep olive valley -> bright sunlit sage crest -> olive valley)
    const rg = ctx.createLinearGradient(x0, 0, x0 + ribW, 0);
    rg.addColorStop(0.0, '#22592c');
    rg.addColorStop(0.28, '#367d3f');
    rg.addColorStop(0.5, '#54a652');
    rg.addColorStop(0.72, '#367d3f');
    rg.addColorStop(1.0, '#1f5228');
    ctx.fillStyle = rg;
    ctx.fillRect(x0, 0, ribW + 0.5, size);

    // Matching bump gradient (dark valley, bright ridge crest)
    const bg = bctx.createLinearGradient(x0, 0, x0 + ribW, 0);
    bg.addColorStop(0.0, '#262626');
    bg.addColorStop(0.5, '#e0e0e0');
    bg.addColorStop(1.0, '#262626');
    bctx.fillStyle = bg;
    bctx.fillRect(x0, 0, ribW + 0.5, size);

    // Vertical fibrous wax striations
    ctx.fillStyle = 'rgba(180, 235, 160, 0.14)';
    ctx.fillRect(x0 + ribW * 0.44, 0, 2, size);

    // Areoles (fuzzy tan bumps) & radiating spine needles running up each rib crest!
    const cx = x0 + ribW * 0.5;
    for (let row = 0; row < 12; row++) {
      const cy = ((row + (i % 2) * 0.5) / 12) * size;
      // Spine needles radiating from areole
      ctx.strokeStyle = 'rgba(242, 232, 198, 0.78)';
      ctx.lineWidth = 1.1;
      for (const ang of [-2.4, -1.7, -0.7, 0.7, 1.7, 2.4]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * 6.5, cy + Math.sin(ang) * 5.2);
        ctx.stroke();
      }
      // Fuzzy tan areole dot
      ctx.fillStyle = '#d9c89e';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#705c3b';
      ctx.beginPath();
      ctx.arc(cx, cy, 1.0, 0, Math.PI * 2);
      ctx.fill();

      bctx.fillStyle = '#ffffff';
      bctx.beginPath();
      bctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  // Subtle woody desert bark weathering at the very bottom
  const baseGrad = ctx.createLinearGradient(0, size * 0.82, 0, size);
  baseGrad.addColorStop(0, 'rgba(110, 82, 48, 0)');
  baseGrad.addColorStop(1, 'rgba(110, 82, 48, 0.58)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, size * 0.82, size, size * 0.18);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  cachedCactusMat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 0.12,
    roughness: 0.74,
    metalness: 0.02,
  });
  return cachedCactusMat;
}

function getCactusBlossomMat(): THREE.MeshStandardMaterial {
  if (!cachedCactusBlossomMat) {
    cachedCactusBlossomMat = new THREE.MeshStandardMaterial({
      color: 0xfff0a8,
      emissive: 0xffd24c,
      emissiveIntensity: 0.22,
      roughness: 0.5,
    });
  }
  return cachedCactusBlossomMat;
}

/** Creates a 3D fluted/ribbed cylinder geometry for realistic saguaro trunks & arms. */
function makeRibbedCylinderGeo(rTop: number, rBot: number, height: number, ribs = 10): THREE.BufferGeometry {
  const radSegs = ribs * 2;
  const geo = new THREE.CylinderGeometry(rTop, rBot, height, radSegs, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const r = Math.hypot(vx, vz);
    if (r > 0.01) {
      const ang = Math.atan2(vz, vx);
      const flute = 1.0 + Math.cos(ang * ribs) * 0.095;
      pos.setX(i, vx * flute);
      pos.setZ(i, vz * flute);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

const cactusTrunkGeo = makeRibbedCylinderGeo(0.42, 0.50, 4.9, 10);
const cactusArmGeoA = makeRibbedCylinderGeo(0.24, 0.28, 1.85, 8);
const cactusArmGeoB = makeRibbedCylinderGeo(0.23, 0.26, 1.45, 8);
const cactusElbowGeo = new THREE.TorusGeometry(0.46, 0.25, 8, 12, Math.PI * 0.5);
const cactusCapGeo = new THREE.SphereGeometry(0.43, 12, 8);
const cactusArmCapGeo = new THREE.SphereGeometry(0.24, 10, 8);

function makeSaguaroCactus(scale: number, variantIdx = 0): THREE.Group {
  const g = new THREE.Group();
  const mat = getCactusMaterial();

  const trunk = new THREE.Mesh(cactusTrunkGeo, mat);
  trunk.position.y = 2.45;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const cap = new THREE.Mesh(cactusCapGeo, mat);
  cap.position.y = 4.9;
  g.add(cap);

  // Occasional desert cactus flower crown on top
  if (variantIdx % 3 === 0) {
    const bMat = getCactusBlossomMat();
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 6), bMat);
      bud.position.set(Math.cos(a) * 0.20, 5.26, Math.sin(a) * 0.20);
      g.add(bud);
    }
  }

  // Varied arm configurations (2 or 3 arms at varied heights & radial angles!)
  const armConfigs: Array<Array<{ yaw: number; h: number; tall: boolean }>> = [
    [{ yaw: 0, h: 2.0, tall: true }, { yaw: Math.PI, h: 2.7, tall: false }],
    [{ yaw: 0.3, h: 1.8, tall: true }, { yaw: 2.4, h: 2.5, tall: true }, { yaw: 4.5, h: 3.1, tall: false }],
    [{ yaw: -0.4, h: 2.4, tall: true }, { yaw: Math.PI - 0.5, h: 1.75, tall: false }],
  ];
  const arms = armConfigs[variantIdx % armConfigs.length];

  for (const ac of arms) {
    const armPivot = new THREE.Group();
    armPivot.rotation.y = ac.yaw;
    armPivot.position.y = ac.h;

    // Smooth curved elbow bending outward then straight up!
    const elbow = new THREE.Mesh(cactusElbowGeo, mat);
    elbow.position.set(0.36, 0.46, 0);
    elbow.rotation.z = -Math.PI * 0.5;
    elbow.castShadow = true;
    armPivot.add(elbow);

    const armH = ac.tall ? 1.85 : 1.45;
    const arm = new THREE.Mesh(ac.tall ? cactusArmGeoA : cactusArmGeoB, mat);
    arm.position.set(0.82, 0.46 + armH * 0.5, 0);
    arm.castShadow = true;
    arm.receiveShadow = true;
    armPivot.add(arm);

    const tip = new THREE.Mesh(cactusArmCapGeo, mat);
    tip.position.set(0.82, 0.46 + armH, 0);
    armPivot.add(tip);

    g.add(armPivot);
  }

  g.scale.setScalar(scale);
  return g;
}

// Cached neutral porous/polyp coral textures (tinted cleanly per coral species color!)
let cachedCoralMap: THREE.CanvasTexture | null = null;
let cachedCoralBump: THREE.CanvasTexture | null = null;
const coralMatCache = new Map<number, THREE.MeshStandardMaterial>();

function getCoralMaterial(colorHex: number): THREE.MeshStandardMaterial {
  const existing = coralMatCache.get(colorHex);
  if (existing) return existing;

  if (!cachedCoralMap || !cachedCoralBump) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    const bc = document.createElement('canvas');
    bc.width = size;
    bc.height = size;
    const bctx = bc.getContext('2d')!;

    // Subtle vertical calcified-base to luminous-living-tip gradient
    const grad = ctx.createLinearGradient(0, size, 0, 0);
    grad.addColorStop(0, '#969696');
    grad.addColorStop(0.25, '#d2d2d2');
    grad.addColorStop(0.75, '#f2f2f2');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Deterministic porous coral texture: organic ridges + dense corallite polyp cups & dimples!
    let s = 9187;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    // Organic longitudinal calcified ridges
    for (let i = 0; i < 28; i++) {
      const rx = (i / 28) * size;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(60,60,75,0.18)';
      ctx.lineWidth = 3 + rand() * 4;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.bezierCurveTo(rx + 8, size * 0.33, rx - 8, size * 0.66, rx, size);
      ctx.stroke();

      bctx.strokeStyle = i % 2 === 0 ? '#a8a8a8' : '#585858';
      bctx.lineWidth = 4;
      bctx.beginPath();
      bctx.moveTo(rx, 0);
      bctx.bezierCurveTo(rx + 8, size * 0.33, rx - 8, size * 0.66, rx, size);
      bctx.stroke();
    }

    // Raised bumpy corallite polyp rings with dark porous centers!
    for (let i = 0; i < 210; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 3.2 + rand() * 5.2;

      // Raised calcified rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();

      // Recessed dark pore center
      ctx.fillStyle = 'rgba(40, 35, 50, 0.42)';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.52, 0, Math.PI * 2);
      ctx.fill();

      // Bump map: bright rim + deep dark pit
      bctx.fillStyle = '#e8e8e8';
      bctx.beginPath();
      bctx.arc(x, y, r + 1, 0, Math.PI * 2);
      bctx.fill();
      bctx.fillStyle = '#242424';
      bctx.beginPath();
      bctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
      bctx.fill();
    }

    cachedCoralMap = new THREE.CanvasTexture(c);
    cachedCoralMap.colorSpace = THREE.SRGBColorSpace;
    cachedCoralMap.wrapS = THREE.RepeatWrapping;
    cachedCoralMap.wrapT = THREE.RepeatWrapping;
    cachedCoralMap.repeat.set(2, 2);

    cachedCoralBump = new THREE.CanvasTexture(bc);
    cachedCoralBump.wrapS = THREE.RepeatWrapping;
    cachedCoralBump.wrapT = THREE.RepeatWrapping;
    cachedCoralBump.repeat.set(2, 2);
  }

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    map: cachedCoralMap,
    bumpMap: cachedCoralBump,
    bumpScale: 0.14,
    roughness: 0.62,
    metalness: 0.04,
    emissive: colorHex,
    emissiveIntensity: 0.10,
  });
  coralMatCache.set(colorHex, mat);
  return mat;
}

function makeCoralBranchGeo(
  pts: Array<[number, number, number]>,
  rStart: number,
  rEnd: number
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const tubular = 12;
  const radial = 8;
  const geo = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const rad = rStart + (rEnd - rStart) * t + Math.sin(t * Math.PI * 4) * 0.03;
    curve.getPointAt(t, center);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(rad).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

const coralTrunkGeo = makeCoralBranchGeo([[0, 0, 0], [0.08, 1.0, 0.05], [-0.04, 2.0, -0.04]], 0.72, 0.42);
const coralLimbGeoA = makeCoralBranchGeo([[0, 0, 0], [0.45, 0.75, 0.12], [0.95, 1.75, -0.06], [1.18, 2.45, 0.05]], 0.36, 0.17);
const coralLimbGeoB = makeCoralBranchGeo([[0, 0, 0], [0.52, 0.55, -0.10], [0.88, 1.38, 0.08], [1.02, 2.05, -0.04]], 0.30, 0.14);
const coralTwigGeo = makeCoralBranchGeo([[0, 0, 0], [0.28, 0.45, 0.08], [0.42, 0.95, -0.04]], 0.16, 0.09);
const coralPolypCupGeo = new THREE.TorusGeometry(0.16, 0.075, 6, 10);

function makeCoralPillar(scale: number, colorHex: number, variantIdx = 0): THREE.Group {
  const g = new THREE.Group();
  const mat = getCoralMaterial(colorHex);

  // Gnarled holdfast trunk + flared root skirt
  const base = new THREE.Mesh(coralTrunkGeo, mat);
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const branchCount = variantIdx % 2 === 0 ? 5 : 4;
  for (let i = 0; i < branchCount; i++) {
    const ang = (i / branchCount) * Math.PI * 2 + (variantIdx * 0.7);
    const armG = new THREE.Group();
    armG.position.set(0, 1.55 + (i % 2) * 0.25, 0);
    armG.rotation.y = ang;

    const useA = i % 2 === 0;
    const limb = new THREE.Mesh(useA ? coralLimbGeoA : coralLimbGeoB, mat);
    limb.castShadow = true;
    limb.receiveShadow = true;
    armG.add(limb);

    // Secondary forked staghorn sub-twig
    const twig = new THREE.Mesh(coralTwigGeo, mat);
    twig.position.set(0.62, 1.05, 0.04);
    twig.rotation.y = 0.85;
    twig.castShadow = true;
    armG.add(twig);

    // Textured cupped polyp bud at tip instead of a flat smooth ball!
    const tipY = useA ? 2.45 : 2.05;
    const tipX = useA ? 1.18 : 1.02;
    const cup = new THREE.Mesh(coralPolypCupGeo, mat);
    cup.position.set(tipX, tipY, 0);
    cup.rotation.x = Math.PI * 0.5;
    armG.add(cup);

    g.add(armG);
  }

  g.scale.setScalar(scale);
  return g;
}

function makeIceSpire(scale: number): THREE.Group {
  const g = new THREE.Group();
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0x8be4ff,
    emissive: 0x2277aa,
    emissiveIntensity: 0.14,
    roughness: 0.18,
    metalness: 0.12,
  });
  const main = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5.4, 6), iceMat);
  main.position.y = 2.7;
  main.castShadow = true;
  g.add(main);
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const sub = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.1, 5), iceMat);
    sub.position.set(Math.cos(ang) * 0.72, 1.5, Math.sin(ang) * 0.72);
    sub.rotation.z = -Math.cos(ang) * 0.22;
    sub.rotation.x = Math.sin(ang) * 0.22;
    g.add(sub);
  }
  g.scale.setScalar(scale);
  return g;
}

function makeBiomeBouncePad(biome: BiomeId, mushroomTemplate: THREE.Group): THREE.Group {
  if (biome === 'forest') {
    return mushroomTemplate.clone();
  }
  const g = new THREE.Group();
  if (biome === 'desert') {
    // Glowing spring-cactus geyser pad
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.35, 0.45, 12),
      new THREE.MeshStandardMaterial({ color: 0xc27042, roughness: 0.8 })
    );
    base.position.y = 0.22;
    g.add(base);
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.0, 0.36, 12),
      new THREE.MeshStandardMaterial({
        color: 0x45c956,
        emissive: 0xffe047,
        emissiveIntensity: 0.35,
        roughness: 0.45,
      })
    );
    pad.position.y = 0.62;
    g.add(pad);
    const blossom = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xff52a8, emissive: 0xff2e88, emissiveIntensity: 0.45 })
    );
    blossom.scale.set(1.2, 0.42, 1.2);
    blossom.position.y = 0.85;
    g.add(blossom);
  } else if (biome === 'ocean') {
    // Glowing bubble-stream coral vent
    const vent = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.38, 0.65, 10),
      new THREE.MeshStandardMaterial({ color: 0x3b5c72, roughness: 0.8 })
    );
    vent.position.y = 0.32;
    g.add(vent);
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.82, 0.24, 12),
      new THREE.MeshStandardMaterial({
        color: 0x52f2ff,
        emissive: 0x24d8ff,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );
    glow.position.y = 0.68;
    g.add(glow);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.22 - i * 0.04, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xb8fbff, emissive: 0x52f2ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.72 })
      );
      b.position.set((i - 1) * 0.28, 1.05 + i * 0.35, (i % 2 === 0 ? 1 : -1) * 0.16);
      g.add(b);
    }
  } else {
    // Arctic Tundra ice-geyser pad
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.42, 0.55, 8),
      new THREE.MeshStandardMaterial({ color: 0xdcf4ff, roughness: 0.5 })
    );
    rim.position.y = 0.27;
    g.add(rim);
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 0.9, 0.28, 10),
      new THREE.MeshStandardMaterial({
        color: 0x70ecff,
        emissive: 0x32c8ff,
        emissiveIntensity: 0.75,
        roughness: 0.15,
      })
    );
    core.position.y = 0.62;
    g.add(core);
  }
  return g;
}

interface BiomeLayout {
  platforms: Array<{ x: number; z: number; w: number; d: number; h: number; wood?: boolean }>;
  logs: Array<[number, number, number]>;
  boulders: Array<[number, number, number, number]>;
  mushrooms: Array<[number, number, number]>;
  bushes: Array<[number, number, AmmoTier]>;
  innerTrees: Array<[number, number, boolean, number]>;
  powerUpSpawns: PowerUpSpawnDef[];
}

function getBiomeLayout(biome: BiomeId): BiomeLayout {
  const wz = (x: number) => sampleBiomeWaterZ(biome, x);

  if (biome === 'desert') {
    // DESERT: Grand Central Two-Tier Sandstone Mesa + Flanking Canyon Ridges + Twin North Buttes!
    return {
      platforms: [
        // Grand Central Sandstone Mesa (lower deck + elevated central spire lookout)
        { x: 0, z: -6, w: 13.0, d: 10.5, h: 3.1 },
        { x: 0, z: -7.5, w: 5.8, d: 5.0, h: 5.0 },
        // Long West & East Flanking Canyon Ridges
        { x: -35, z: -14, w: 8.5, d: 16.0, h: 3.3 },
        { x: 36, z: 12, w: 8.5, d: 16.0, h: 3.3 },
        // Twin Northern Sandstone Buttes
        { x: -24, z: -42, w: 9.5, d: 8.5, h: 3.5 },
        { x: 26, z: -40, w: 9.5, d: 8.5, h: 3.5 },
        // Southwest Oasis Overlook
        { x: -28, z: 24, w: 8.5, d: 7.5, h: 2.7 },
        // Canyon Oasis Bridges across the diagonal wash
        { x: -16, z: wz(-16), w: 5.4, d: 11.0, h: 0.55, wood: true },
        { x: 20, z: wz(20), w: 5.4, d: 11.0, h: 0.55, wood: true },
      ],
      logs: [
        [-11, 31, 0.42], [12, 29, -0.35], [-18, 16, 1.2], [18, 18, -0.9],
        [-14, -4, 0.15], [16, -8, -0.25], [-46, 8, 0.85], [48, -10, -0.7],
        [-10, -26, 0.3], [12, -25, -0.32], [-44, -34, 0.6], [44, -32, -0.55],
        [0, -34, 0.05], [-36, 36, 0.5], [34, 34, -0.45], [0, 22, 0.12],
      ],
      boulders: [
        [-8, 36, 1.05, 0.6], [9, 35, 1.1, 1.9], [-24, 4, 1.25, 0.8], [24, -18, 1.2, 2.2],
        [-16, -18, 1.1, 1.3], [17, 6, 1.15, 0.4], [-48, 22, 1.3, 2.6], [50, 24, 1.25, 1.1],
        [-48, -28, 1.35, 0.5], [48, -26, 1.3, 2.0], [-12, -48, 1.2, 1.5], [14, -48, 1.2, 0.7],
        [-56, -4, 1.35, 1.8], [56, -6, 1.3, 0.9], [28, 28, 1.12, 2.4], [-22, -28, 1.15, 1.2],
      ],
      mushrooms: [
        // Spring-cactus pads beside the Grand Central Mesa (south & north approaches)
        [0, 1.5, 16.2], [8.8, -6.0, 16.4], [-8.8, -6.0, 16.4],
        // Pads beside West/East Canyon Ridges & North Buttes
        [-28.5, -14.0, 16.0], [29.5, 12.0, 16.0],
        [-17.2, -42.0, 16.2], [19.2, -40.0, 16.2],
        [-21.5, 24.0, 15.0],
        // Wash-jumping canyon springs
        [-38, wz(-38) + 6.0, 15.5], [38, wz(38) - 6.0, 15.5],
        [0, 31.0, 14.8], [0, -50.0, 15.6],
      ],
      bushes: [
        // 8 Tier 1 (Sand Clumps)
        [-9, 39, 1], [10, 38, 1], [-38, 30, 1], [30, 35, 1],
        [-52, 16, 1], [52, 14, 1], [-38, -48, 1], [38, -47, 1],
        // 5 Tier 2 (Cactus Flowers)
        [-21, 14, 2], [22, 22, 2], [-46, -22, 2], [47, -18, 2], [14, -32, 2],
        // 3 Tier 3 (Canyon Rocks)
        [-16, -24, 3], [18, -14, 3], [0, -45, 3],
      ],
      innerTrees: [
        [-14, 37, true, 1.18], [15, 36, false, 1.22], [-28, 42, false, 1.24], [28, 41, true, 1.22],
        [-42, 36, true, 1.28], [44, 32, false, 1.25], [-56, 28, true, 1.32], [56, 26, false, 1.3],
        [-46, 14, false, 1.22], [24, 12, true, 1.18], [-11, 14, true, 1.14], [11, 13, false, 1.16],
        [-56, -8, false, 1.28], [56, -12, true, 1.28], [-22, -10, true, 1.2], [22, -12, false, 1.2],
        [-50, -34, true, 1.3], [52, -32, false, 1.28], [-12, -34, false, 1.2], [14, -34, true, 1.22],
        [-42, -52, true, 1.3], [42, -51, false, 1.28], [-10, -54, true, 1.25], [10, -54, false, 1.26],
        [-18, 48, false, 1.2], [18, 48, true, 1.2], [-44, 46, true, 1.25], [44, 46, false, 1.25],
      ],
      powerUpSpawns: [
        { type: 'super_berry', x: 0, z: -7.5, onPlatform: true },
        { type: 'rapid_blaster', x: -35, z: -14, onPlatform: true },
        { type: 'acorn_shield', x: 36, z: 12, onPlatform: true },
        { type: 'turbo_hop', x: -28, z: 24, onPlatform: true },
        { type: 'super_berry', x: 26, z: -40, onPlatform: true },
        { type: 'rapid_blaster', x: -16, z: 24 },
        { type: 'acorn_shield', x: 18, z: -26 },
        { type: 'turbo_hop', x: 0, z: 26 },
      ],
    };
  }

  if (biome === 'ocean') {
    // OCEAN: Horseshoe Tiered Coral Atoll & Sunken Reef Lagoon!
    return {
      platforms: [
        // Inner Lower Coral Reef Shelves framing the sunken central lagoon
        { x: -22, z: 8, w: 9.0, d: 8.0, h: 2.2 },
        { x: 22, z: 8, w: 9.0, d: 8.0, h: 2.2 },
        { x: -18, z: -24, w: 9.5, d: 8.5, h: 2.4 },
        { x: 18, z: -24, w: 9.5, d: 8.5, h: 2.4 },
        // Outer Tall Coral Atoll Ledges
        { x: -45, z: -8, w: 9.5, d: 11.0, h: 3.6 },
        { x: 45, z: -8, w: 9.5, d: 11.0, h: 3.6 },
        { x: 0, z: -42, w: 12.0, d: 8.5, h: 3.7 },
        // Sunken Shipwreck Timber Bridges spanning the reef trench
        { x: -28, z: wz(-28), w: 5.2, d: 11.0, h: 0.55, wood: true },
        { x: 0, z: wz(0), w: 5.4, d: 11.0, h: 0.55, wood: true },
        { x: 28, z: wz(28), w: 5.2, d: 11.0, h: 0.55, wood: true },
      ],
      logs: [
        [-10, 28, 0.32], [11, 27, -0.30], [-6, 12, 0.85], [7, 11, -0.82],
        [0, 2, 0.08], [-32, 22, 0.48], [33, 21, -0.50], [-32, -24, 0.72],
        [32, -23, -0.68], [-8, -14, 0.2], [9, -15, -0.25], [-26, -40, 0.4],
        [26, -39, -0.42], [-48, 18, 0.9], [48, 18, -0.88], [0, -28, 0.05],
      ],
      boulders: [
        [-7, 34, 1.0, 0.5], [8, 33, 1.05, 1.7], [-12, 2, 1.15, 0.9], [12, 1, 1.12, 2.2],
        [-36, 10, 1.22, 1.1], [36, 9, 1.2, 0.3], [-36, -34, 1.25, 2.7], [37, -33, 1.22, 1.4],
        [-16, -46, 1.2, 0.8], [16, -45, 1.2, 2.1], [-54, -24, 1.3, 1.6], [54, -22, 1.28, 0.6],
        [-54, 8, 1.25, 1.9], [54, 7, 1.25, 0.8], [0, 18, 1.05, 2.5], [0, -52, 1.2, 1.2],
      ],
      mushrooms: [
        // Bubble-jet vents launching onto inner & outer coral reef tiers!
        [-15.2, 8.0, 15.2], [15.2, 8.0, 15.2],
        [-11.0, -24.0, 15.6], [11.0, -24.0, 15.6],
        [-37.8, -8.0, 16.5], [37.8, -8.0, 16.5],
        [0.0, -35.2, 16.6],
        // Trench-jumping bubble vents
        [-14.0, wz(-14) + 5.8, 15.4], [14.0, wz(14) + 5.8, 15.4],
        [-42.0, wz(-42) - 5.8, 15.5], [42.0, wz(42) - 5.8, 15.5],
        [0.0, 30.0, 14.8],
      ],
      bushes: [
        // 8 Tier 1 (Seaweed)
        [-8, 39, 1], [8.5, 38.5, 1], [-28, 32, 1], [29, 31, 1],
        [-50, 26, 1], [50, 25, 1], [-34, -48, 1], [34, -47, 1],
        // 5 Tier 2 (Sea Shells)
        [-34, 0, 2], [34, 0, 2], [0, 8, 2], [-44, -26, 2], [44, -25, 2],
        // 3 Tier 3 (Reef Rocks)
        [0, -18, 3], [-24, -36, 3], [24, -35, 3],
      ],
      innerTrees: [
        [-14, 36, true, 1.18], [14, 35, false, 1.2], [-26, 42, false, 1.22], [27, 41, true, 1.24],
        [-40, 34, true, 1.26], [41, 33, false, 1.24], [-56, 30, true, 1.3], [56, 29, false, 1.28],
        [-34, 15, false, 1.2], [35, 14, true, 1.2], [-10, 20, true, 1.12], [10, 19, false, 1.14],
        [-56, 0, false, 1.28], [56, 0, true, 1.28], [-28, -12, true, 1.2], [28, -12, false, 1.2],
        [-54, -18, true, 1.28], [54, -17, false, 1.26], [-10, -34, false, 1.22], [10, -34, true, 1.22],
        [-44, -40, true, 1.3], [45, -39, false, 1.28], [-58, -36, false, 1.32], [58, -35, true, 1.3],
        [-14, -52, true, 1.25], [14, -52, false, 1.26], [-32, -54, false, 1.32], [32, -53, true, 1.3],
        [-18, 48, false, 1.2], [18, 48, true, 1.2], [-42, 46, true, 1.25], [42, 46, false, 1.25],
      ],
      powerUpSpawns: [
        { type: 'super_berry', x: 0, z: -42, onPlatform: true },
        { type: 'rapid_blaster', x: -22, z: 8, onPlatform: true },
        { type: 'acorn_shield', x: 22, z: 8, onPlatform: true },
        { type: 'turbo_hop', x: -45, z: -8, onPlatform: true },
        { type: 'super_berry', x: 45, z: -8, onPlatform: true },
        { type: 'rapid_blaster', x: -18, z: -24, onPlatform: true },
        { type: 'acorn_shield', x: 0, z: 22 },
        { type: 'turbo_hop', x: 18, z: -24, onPlatform: true },
      ],
    };
  }

  if (biome === 'tundra') {
    // ARCTIC TUNDRA: 4 Symmetrical Glacial Fortress Bastions + Northern Ice Citadel!
    return {
      platforms: [
        // 4 Glacial Bastions framing the central frozen battle crater
        { x: -24, z: -18, w: 9.0, d: 9.0, h: 3.1 },
        { x: 24, z: -18, w: 9.0, d: 9.0, h: 3.1 },
        { x: -24, z: 18, w: 9.0, d: 9.0, h: 2.9 },
        { x: 24, z: 18, w: 9.0, d: 9.0, h: 2.9 },
        // Grand Northern Glacial Citadel
        { x: 0, z: -42, w: 14.0, d: 9.0, h: 3.8 },
        // Outer East/West Glacier Shelves
        { x: -48, z: 0, w: 8.5, d: 10.0, h: 3.2 },
        { x: 48, z: 0, w: 8.5, d: 10.0, h: 3.2 },
        // Frost-Timber Bridges across the crescent ice fissure
        { x: 0, z: wz(0), w: 5.6, d: 11.0, h: 0.55, wood: true },
        { x: -36, z: wz(-36), w: 5.2, d: 10.5, h: 0.55, wood: true },
        { x: 36, z: wz(36), w: 5.2, d: 10.5, h: 0.55, wood: true },
      ],
      logs: [
        [-10, 30, 0.25], [10, 30, -0.25], [-10, 8, 1.15], [10, 8, -1.15],
        [-10, -8, -1.15], [10, -8, 1.15], [0, 14, 0.0], [0, -24, 0.0],
        [-38, 16, 0.5], [38, 16, -0.5], [-38, -22, -0.45], [38, -22, 0.45],
        [-16, -34, 0.35], [16, -34, -0.35], [-46, 28, 0.85], [46, 28, -0.85],
      ],
      boulders: [
        [-7, 35, 1.0, 0.4], [7, 35, 1.0, 1.8], [-15, 0, 1.18, 0.9], [15, 0, 1.18, 2.3],
        [0, 2, 1.22, 1.2], [-35, 28, 1.2, 2.6], [35, 28, 1.2, 1.3],
        [-36, -34, 1.25, 0.7], [36, -34, 1.25, 2.1], [-18, -48, 1.18, 1.6], [18, -48, 1.18, 0.5],
        [-56, -14, 1.3, 1.9], [56, -14, 1.3, 0.8], [-56, 16, 1.25, 2.4], [56, 16, 1.25, 1.1],
      ],
      mushrooms: [
        // Ice-geyser launch pads beside all 4 bastions & Northern Citadel!
        [-17.2, -18.0, 16.0], [17.2, -18.0, 16.0],
        [-17.2, 18.0, 15.6], [17.2, 18.0, 15.6],
        [0.0, -35.0, 16.8],
        [-41.2, 0.0, 16.0], [41.2, 0.0, 16.0],
        // Fissure-vaulting ice geysers
        [-14.0, wz(-14) + 5.8, 15.4], [14.0, wz(14) + 5.8, 15.4],
        [0.0, 30.0, 14.8], [-26.0, -44.0, 15.6], [26.0, -44.0, 15.6],
      ],
      bushes: [
        // 8 Tier 1 (Snowballs)
        [-8, 39.5, 1], [8, 39.5, 1], [-30, 34, 1], [30, 34, 1],
        [-52, 22, 1], [52, 22, 1], [-34, -48, 1], [34, -48, 1],
        // 5 Tier 2 (Ice Shards)
        [-28, 0, 2], [28, 0, 2], [-46, -24, 2], [46, -24, 2], [0, -29, 2],
        // 3 Tier 3 (Glacier Rocks)
        [0, 8, 3], [-14, -26, 3], [14, -26, 3],
      ],
      innerTrees: [
        [-14, 37, true, 1.16], [14, 37, false, 1.18], [-26, 42, false, 1.22], [26, 42, true, 1.22],
        [-42, 36, true, 1.26], [42, 36, false, 1.24], [-56, 30, true, 1.3], [56, 30, false, 1.28],
        [-36, 10, false, 1.2], [36, 10, true, 1.2], [-10, 22, true, 1.12], [10, 22, false, 1.14],
        [-56, -6, false, 1.26], [56, -6, true, 1.26], [-36, -12, true, 1.18], [36, -12, false, 1.2],
        [-52, -26, true, 1.28], [52, -26, false, 1.26], [-12, -32, false, 1.22], [12, -32, true, 1.22],
        [-44, -40, true, 1.3], [44, -40, false, 1.28], [-58, -36, false, 1.32], [58, -36, true, 1.3],
        [-12, -52, true, 1.25], [12, -52, false, 1.26], [-28, -54, false, 1.32], [28, -54, true, 1.3],
        [-18, 48, false, 1.2], [18, 48, true, 1.2], [-42, 46, true, 1.25], [42, 46, false, 1.25],
      ],
      powerUpSpawns: [
        { type: 'super_berry', x: 0, z: -42, onPlatform: true },
        { type: 'rapid_blaster', x: -24, z: -18, onPlatform: true },
        { type: 'acorn_shield', x: 24, z: -18, onPlatform: true },
        { type: 'turbo_hop', x: -24, z: 18, onPlatform: true },
        { type: 'super_berry', x: 24, z: 18, onPlatform: true },
        { type: 'rapid_blaster', x: -48, z: 0, onPlatform: true },
        { type: 'acorn_shield', x: 48, z: 0, onPlatform: true },
        { type: 'turbo_hop', x: 0, z: 24 },
      ],
    };
  }

  // FOREST (Classic Berry Blaster Woods clearing & winding creek layout!)
  return {
    platforms: [
      { x: -24, z: -28, w: 9.0, d: 9.0, h: 3.2 },
      { x: 25, z: -26, w: 9.0, d: 9.0, h: 3.3 },
      { x: -46, z: 8, w: 8.5, d: 8.5, h: 3.0 },
      { x: 46, z: 10, w: 8.5, d: 8.5, h: 3.0 },
      { x: -20, z: 24, w: 7.5, d: 7.5, h: 2.7 },
      { x: 22, z: 25, w: 7.5, d: 7.5, h: 2.8 },
      { x: 0, z: wz(0), w: 5.4, d: 10.5, h: 0.55, wood: true },
      { x: -34, z: wz(-34), w: 5.2, d: 10.5, h: 0.55, wood: true },
      { x: 35, z: wz(35), w: 5.2, d: 10.5, h: 0.55, wood: true },
    ],
    logs: [
      [-9.5, 29, 0.25], [10.5, 28, -0.28], [-15, 14, 1.05], [15, 13, -1.0],
      [0, 18, 0.06], [-28, 19, 0.45], [29, 17, -0.52], [-16, -2, 0.85],
      [17, -3, -0.78], [-40, -14, 0.3], [40, -12, -0.35], [-8, -22, 0.15],
      [10, -21, -0.22], [-29, -40, 0.55], [29, -39, -0.48], [0, -38, 0.08],
      [-48, 25, 0.95], [48, 24, -0.9],
    ],
    boulders: [
      [-6.5, 34, 0.95, 0.4], [7.5, 33, 1.0, 1.8], [-23, 6, 1.15, 0.9], [24, 5, 1.1, 2.3],
      [-11, -14, 1.05, 1.1], [13, -15, 1.0, 0.2], [-37, 22, 1.2, 2.8], [38, 21, 1.18, 1.4],
      [-38, -28, 1.25, 0.7], [38, -27, 1.2, 2.1], [-15, -45, 1.15, 1.6], [16, -44, 1.15, 0.5],
      [-54, -4, 1.3, 1.9], [54, -5, 1.25, 0.8], [0, -28, 1.05, 2.5], [-22, 37, 1.08, 1.2],
    ],
    mushrooms: [
      [-18.0, -24.5, 16.0], [19.0, -22.5, 16.2], [-40.2, 8.2, 15.6], [40.2, 10.2, 15.6],
      [-14.8, 24.0, 14.8], [16.8, 25.0, 15.0],
      [-13.5, wz(-13.5) + 5.8, 15.4], [14.5, wz(14.5) - 5.8, 15.4],
      [-44.0, wz(-44.0) - 5.8, 15.4], [46.0, wz(46.0) + 5.8, 15.4],
      [0.0, 31.0, 14.8], [0.0, -48.0, 15.6],
    ],
    bushes: [
      [-7.5, 39.5, 1], [8.0, 39.0, 1], [-28, 32, 1], [29, 31, 1],
      [-50, 22, 1], [51, 20, 1], [-36, -48, 1], [36, -47, 1],
      [-22, 13, 2], [23, 12, 2], [-46, -20, 2], [47, -18, 2], [13, -35, 2],
      [-19, -15, 3], [20, -14, 3], [-12, -36, 3],
    ],
    innerTrees: [
      [-12, 36, true, 1.15], [13, 35, false, 1.18], [-25, 42, false, 1.2], [26, 41, true, 1.22],
      [-38, 36, true, 1.25], [39, 35, false, 1.2], [-55, 32, true, 1.3], [56, 30, false, 1.28],
      [-32, 16, false, 1.22], [33, 15, true, 1.2], [-9, 10, true, 1.12], [9.5, 9, false, 1.14],
      [-56, 12, false, 1.25], [57, 11, true, 1.25], [-26, -6, true, 1.18], [27, -5, false, 1.2],
      [-52, -16, true, 1.28], [53, -15, false, 1.26], [-18, -32, false, 1.22], [19, -31, true, 1.24],
      [-44, -36, true, 1.3], [45, -35, false, 1.28], [-58, -34, false, 1.32], [58, -33, true, 1.3],
      [-8, -50, true, 1.25], [9, -51, false, 1.26], [-26, -54, false, 1.32], [27, -53, true, 1.3],
      [-46, -52, true, 1.25], [46, -51, false, 1.25], [-16, 48, false, 1.2], [17, 48, true, 1.2],
      [-42, 46, true, 1.25], [42, 46, false, 1.25],
    ],
    powerUpSpawns: [
      { type: 'super_berry', x: 0, z: 24 },
      { type: 'rapid_blaster', x: -24, z: -28, onPlatform: true },
      { type: 'acorn_shield', x: 25, z: -26, onPlatform: true },
      { type: 'turbo_hop', x: -16, z: 19 },
      { type: 'super_berry', x: 34, z: 4 },
      { type: 'rapid_blaster', x: -34, z: -6 },
      { type: 'acorn_shield', x: 0, z: -32 },
      { type: 'turbo_hop', x: 22, z: 25, onPlatform: true },
    ],
  };
}

export function buildBiomeWorld(
  scene: THREE.Scene,
  biome: BiomeId,
  models: LoadedModels,
  forestGroundTex: THREE.Texture,
  barkTex: THREE.Texture
): ForestWorld {
  const cfg = BIOMES[biome];
  const layout = getBiomeLayout(biome);
  const worldRoot = new THREE.Group();
  worldRoot.name = `BiomeWorld_${biome}`;
  scene.add(worldRoot);

  const sampleHeight = (x: number, z: number) => sampleBiomeTerrainHeight(biome, x, z);
  const sampleWaterZ = (x: number) => sampleBiomeWaterZ(biome, x);

  // 1. Atmospheric sky dome
  const skyGeo = new THREE.SphereGeometry(480, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(cfg.skyZenith) },
      uHorizon: { value: new THREE.Color(cfg.skyHorizon) },
      uGround: { value: new THREE.Color(cfg.skyGround) },
      uSunDir: { value: new THREE.Vector3(28, 48, 22).normalize() },
      uSunColor: { value: new THREE.Color('#fff7d6') },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec4 clipPos = projectionMatrix * viewMatrix * wp;
        gl_Position = vec4(clipPos.xy, clipPos.w * 0.99999, clipPos.w);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -1.0, 1.0);
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(max(h, 1e-4), 0.55))
          : mix(uHorizon, uGround, pow(max(-h, 1e-4), 0.45));
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        col += uSunColor * (pow(sunAmt, 24.0) * 0.28 + pow(sunAmt, 160.0) * 0.45);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -1000;
  worldRoot.add(skyDome);

  scene.background = new THREE.Color(cfg.fogColor);
  scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);

  // 2. Sculpted biome terrain floor (220 x 220m)
  let activeGroundTex: THREE.Texture;
  if (biome === 'forest') {
    forestGroundTex.colorSpace = THREE.SRGBColorSpace;
    forestGroundTex.wrapS = THREE.RepeatWrapping;
    forestGroundTex.wrapT = THREE.RepeatWrapping;
    forestGroundTex.repeat.set(36, 36);
    forestGroundTex.anisotropy = 4;
    activeGroundTex = forestGroundTex;
  } else {
    activeGroundTex = getBiomeGroundTexture(biome);
  }

  const groundGeo = new THREE.PlaneGeometry(220, 220, 96, 96);
  groundGeo.rotateX(-Math.PI / 2);
  const posAttr = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, sampleHeight(vx, vz));
  }
  groundGeo.computeVertexNormals();

  const groundMat = new THREE.MeshStandardMaterial({
    map: activeGroundTex,
    roughness: biome === 'tundra' ? 0.65 : 0.88,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  worldRoot.add(groundMesh);

  // 3. Winding creek / oasis stream / reef current / frozen river
  const waterUniforms = { uTime: { value: 0 } };
  const waterGeo = new THREE.PlaneGeometry(184, 15, 76, 8);
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wPos.count; i++) {
    const wx = wPos.getX(i);
    const wz = wPos.getZ(i);
    wPos.setZ(i, wz + sampleWaterZ(wx));
  }
  const waterColA =
    biome === 'desert'
      ? new THREE.Vector3(0.24, 0.78, 0.74)
      : biome === 'ocean'
        ? new THREE.Vector3(0.08, 0.56, 0.84)
        : biome === 'tundra'
          ? new THREE.Vector3(0.62, 0.88, 0.98)
          : new THREE.Vector3(0.18, 0.72, 0.92);

  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: waterUniforms.uTime,
      uBaseCol: { value: waterColA },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 0.85 + uTime * 2.4) * 0.035;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uBaseCol;
      varying vec2 vUv;
      void main() {
        float ripple = sin(vUv.x * 82.0 - uTime * 3.2) * cos(vUv.y * 12.0 + uTime * 1.8);
        vec3 foam = vec3(0.88, 0.98, 1.0);
        float f = smoothstep(0.62, 0.92, ripple);
        vec3 col = mix(uBaseCol, foam, f * 0.45);
        gl_FragColor = vec4(col, 0.74);
      }
    `,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = biome === 'desert' ? -0.45 : -0.32;
  worldRoot.add(waterMesh);

  const logs: LogObstacle[] = [];
  const boulders: BoulderCollider[] = [];
  const platforms: PlatformBox[] = [];
  const trees: TreeCollider[] = [];
  const mushrooms: BounceMushroom[] = [];
  const bushes: BerryBush[] = [];
  const coverSpots: CoverSpot[] = [];

  // 4. Elevated lookout decks / sandstone mesas / coral ledges / glacier shelves + 3 bridges
  barkTex.colorSpace = THREE.SRGBColorSpace;
  barkTex.wrapS = THREE.RepeatWrapping;
  barkTex.wrapT = THREE.RepeatWrapping;

  const deckMat = new THREE.MeshStandardMaterial({
    map: biome === 'forest' ? barkTex : activeGroundTex,
    color:
      biome === 'desert'
        ? 0xc97448
        : biome === 'ocean'
          ? 0x4b7d9e
          : biome === 'tundra'
            ? 0x7fd4f5
            : 0xd9a875,
    roughness: biome === 'tundra' ? 0.25 : 0.78,
  });
  const capMat = new THREE.MeshStandardMaterial({
    map: activeGroundTex,
    color:
      biome === 'desert'
        ? 0xebb978
        : biome === 'ocean'
          ? 0x78e0d2
          : biome === 'tundra'
            ? 0xf5fbff
            : 0x8be068,
    roughness: biome === 'tundra' ? 0.45 : 0.82,
  });
  const railMat = new THREE.MeshStandardMaterial({
    map: barkTex,
    color: biome === 'tundra' ? 0x9bd9f2 : biome === 'ocean' ? 0x7d583c : 0x9e6a3c,
    roughness: 0.78,
  });

  const platformDefs = layout.platforms;

  for (const pd of platformDefs) {
    const totalH = pd.wood ? 0.52 : pd.h + 0.7;
    const topY = pd.wood ? 0.42 : sampleHeight(pd.x, pd.z) + pd.h;

    const group = new THREE.Group();
    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(pd.w, totalH, pd.d), deckMat);
    baseMesh.position.set(pd.x, topY - totalH * 0.5, pd.z);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    if (pd.wood) {
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, pd.d - 0.6), railMat);
        rail.position.set(pd.x + sx * (pd.w * 0.46), topY + 0.62, pd.z);
        rail.castShadow = true;
        group.add(rail);
        for (const sz of [-0.42, 0, 0.42]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.78, 0.22), railMat);
          post.position.set(pd.x + sx * (pd.w * 0.46), topY + 0.34, pd.z + sz * pd.d);
          post.castShadow = true;
          group.add(post);
        }
      }
    } else {
      const capMesh = new THREE.Mesh(new THREE.BoxGeometry(pd.w + 0.35, 0.38, pd.d + 0.35), capMat);
      capMesh.position.set(pd.x, topY - 0.14, pd.z);
      capMesh.receiveShadow = true;
      group.add(capMesh);
    }
    worldRoot.add(group);
    platforms.push({
      x: pd.x,
      z: pd.z,
      halfW: pd.w * 0.5,
      halfD: pd.d * 0.5,
      topY,
      mesh: group,
    });
  }

  // 5. Low Cover Obstacles (Logs / Driftwood / Shipwreck Timbers / Frozen Logs)
  const logDefs = layout.logs;

  const logTint =
    biome === 'desert' ? 0xd9b382 : biome === 'ocean' ? 0x5c756c : biome === 'tundra' ? 0xcce8f5 : 0xffffff;

  for (const [lx, lz, yaw] of logDefs) {
    const clone = models.log.clone();
    const gy = sampleHeight(lx, lz);
    clone.position.set(lx, gy - 0.08, lz);
    clone.rotation.y = yaw;
    clone.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const m = c as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        if (biome !== 'forest') {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.color.multiply(new THREE.Color(logTint));
          m.material = mat;
        }
      }
    });
    worldRoot.add(clone);
    logs.push({
      x: lx,
      z: lz,
      yaw,
      halfLen: 2.15,
      halfWidth: 0.72,
      height: 1.25,
      mesh: clone,
    });
    coverSpots.push({ x: lx, z: lz, radius: 1.4, kind: 'log' });
  }

  // 6. Boulders / Sandstone Rocks / Reef Rocks / Icebergs
  const boulderDefs = layout.boulders;

  const boulderTint =
    biome === 'desert' ? 0xd9804c : biome === 'ocean' ? 0x5c8aa6 : biome === 'tundra' ? 0x9ce8ff : 0xffffff;

  for (const [bx, bz, sc, rotY] of boulderDefs) {
    const clone = models.boulder.clone();
    const gy = sampleHeight(bx, bz);
    clone.position.set(bx, gy - 0.12, bz);
    clone.scale.setScalar(sc);
    clone.rotation.y = rotY;
    clone.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const m = c as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
        if (biome !== 'forest') {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.vertexColors = false;
          mat.color.setHex(boulderTint);
          if (biome === 'tundra') {
            mat.roughness = 0.2;
            mat.emissive.setHex(0x1f6b99);
            mat.emissiveIntensity = 0.12;
          }
          m.material = mat;
        }
      }
    });
    worldRoot.add(clone);
    boulders.push({ x: bx, z: bz, radius: 1.55 * sc, height: 1.95 * sc });
    coverSpots.push({ x: bx, z: bz, radius: 1.65 * sc, kind: 'boulder' });
  }

  // 7. Bounce Pads (Mushrooms / Spring Cacti / Bubble Vents / Ice Geysers)
  const ringGeo = new THREE.RingGeometry(1.1, 1.55, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const mushroomDefs = layout.mushrooms;

  const bounceRingHex =
    biome === 'ocean' ? 0x52f2ff : biome === 'tundra' ? 0x8ae8ff : biome === 'desert' ? 0xffc847 : 0xffe97d;

  for (const [mx, mz, vy] of mushroomDefs) {
    const padObj = makeBiomeBouncePad(biome, models.mushroom);
    const gy = sampleHeight(mx, mz);
    padObj.position.set(mx, gy, mz);
    padObj.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    worldRoot.add(padObj);

    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: bounceRingHex,
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ringMesh.position.set(mx, gy + 0.08, mz);
    worldRoot.add(ringMesh);

    mushrooms.push({
      x: mx,
      y: gy,
      z: mz,
      radius: 1.55,
      launchVy: vy,
      mesh: padObj,
      ringMesh,
      squish: 0,
    });
  }

  // 8. Tiered Interactive Ammo Reload Nodes (16 nodes: 8 Tier 1, 5 Tier 2, 3 Tier 3!)
  const bushRingGeo = new THREE.RingGeometry(1.35, 1.78, 24);
  bushRingGeo.rotateX(-Math.PI / 2);
  const bushSpecs = layout.bushes;

  // Offsets on the bush/node where detailed 3D ammo pieces sit visibly
  const ammoOffsets: Array<[number, number, number]> = [
    [0.0, 1.28, 0.0],
    [0.62, 0.96, 0.56],
    [-0.64, 0.94, 0.52],
    [0.58, 0.92, -0.58],
    [-0.58, 0.98, -0.54],
    [0.82, 0.62, 0.05],
    [-0.82, 0.64, -0.05],
    [0.04, 0.68, 0.84],
  ];

  for (const [bx, bz, ammoTier] of bushSpecs) {
    const ammoId = cfg.ammoIds[ammoTier - 1];
    const ammoCfg = AMMO_CONFIGS[ammoId];
    const gy = sampleHeight(bx, bz);

    const nodeGroup = new THREE.Group();
    nodeGroup.position.set(bx, gy - 0.05, bz);

    if (biome === 'forest') {
      const bushClone = models.bush.clone();
      bushClone.rotation.y = (bx * 0.7 + bz * 0.4) % (Math.PI * 2);
      // Hide the old plain blob Berry_* meshes so we replace them with detailed sculpted fruits!
      bushClone.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          if (m.name.startsWith('Berry_')) {
            m.visible = false;
          } else {
            m.castShadow = true;
            m.receiveShadow = true;
          }
        }
      });
      nodeGroup.add(bushClone);
    } else {
      // Biome-themed reload node pedestal/mound
      const baseColor =
        biome === 'desert'
          ? ammoTier === 2
            ? 0x3f8f4a // flowering cactus cluster
            : 0xc99658
          : biome === 'ocean'
            ? ammoTier === 1
              ? 0x1c754d
              : 0x3c7894
            : ammoTier === 2
              ? 0x72c8eb
              : 0xcfe8f7;
      const mound = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.95, 1),
        new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.78 })
      );
      mound.scale.set(1.18, 0.68, 1.18);
      mound.position.y = 0.42;
      mound.castShadow = true;
      mound.receiveShadow = true;
      nodeGroup.add(mound);
    }

    // Attach 8 detailed sculpted & textured 3D ammo pieces onto the bush/node!
    const berryMeshes: THREE.Object3D[] = [];
    const itemScale = ammoTier === 3 ? 1.05 : ammoTier === 2 ? 0.96 : 0.92;
    for (let k = 0; k < ammoOffsets.length; k++) {
      const [ox, oy, oz] = ammoOffsets[k];
      const item = createDetailedAmmoMesh(ammoId, itemScale);
      item.position.set(ox, oy, oz);
      item.rotation.set((k * 0.4) % 1, (k * 1.1) % (Math.PI * 2), 0);
      nodeGroup.add(item);
      berryMeshes.push(item);
    }

    // Floating readable label sprite above node so players can choose Light / Medium / Heavy ammo!
    const labelSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getAmmoNodeLabelTex(ammoId),
        transparent: true,
        depthTest: true,
        depthWrite: false,
      })
    );
    labelSprite.position.set(0, 2.25, 0);
    labelSprite.scale.set(2.15, 0.64, 1);
    nodeGroup.add(labelSprite);

    worldRoot.add(nodeGroup);

    const glowRing = new THREE.Mesh(
      bushRingGeo,
      new THREE.MeshBasicMaterial({
        color: ammoCfg.colorHex,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    glowRing.position.set(bx, gy + 0.06, bz);
    worldRoot.add(glowRing);

    bushes.push({
      x: bx,
      y: gy,
      z: bz,
      radius: 2.35,
      cooldown: 0,
      ammoId,
      ammoTier,
      mesh: nodeGroup,
      berryMeshes,
      glowRing,
    });
  }

  // 9. Perimeter & Interior Biome Landmarks (Trees / Saguaros / Coral Reef Pillars / Ice Spires)
  let seed = biome === 'forest' ? 1337 : biome === 'desert' ? 2441 : biome === 'ocean' ? 3557 : 4663;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const coralColors = [0xff6b8b, 0xff9f43, 0x9b59b6, 0x2ecc71, 0xff5252, 0x3ed6e8];
  const makeLandmark = (isVariantA: boolean, sc: number, idx: number): THREE.Object3D => {
    if (biome === 'forest') {
      const t = (isVariantA ? models.pine : models.oak).clone();
      t.scale.setScalar(sc);
      return t;
    }
    if (biome === 'desert') {
      return makeSaguaroCactus(sc * 1.15, idx);
    }
    if (biome === 'ocean') {
      return makeCoralPillar(sc * 1.15, coralColors[idx % coralColors.length], idx);
    }
    // Tundra: mix of frosted pines and crystal ice spires!
    if (isVariantA) {
      return makeIceSpire(sc * 1.1);
    }
    const pine = models.pine.clone();
    pine.scale.setScalar(sc);
    pine.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        const m = c as THREE.Mesh;
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.color.lerp(new THREE.Color(0xeaf8ff), 0.52);
        m.material = mat;
      }
    });
    return pine;
  };

  const ringCount = 80;
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * Math.PI * 2 + (rand() - 0.5) * 0.06;
    const dist = 73 + rand() * 19;
    const tx = Math.cos(a) * dist;
    const tz = Math.sin(a) * dist;
    const sc = 1.0 + rand() * 0.65;
    const tModel = makeLandmark(i % 2 === 0, sc, i);
    tModel.position.set(tx, sampleHeight(tx, tz) - 0.15, tz);
    tModel.rotation.y = rand() * Math.PI * 2;
    worldRoot.add(tModel);
    if (dist < 80) {
      trees.push({ x: tx, z: tz, radius: 0.78 * sc });
    }
  }

  const innerTrees = layout.innerTrees;

  innerTrees.forEach(([tx, tz, isVarA, sc], idx) => {
    const tModel = makeLandmark(isVarA, sc, idx);
    tModel.position.set(tx, sampleHeight(tx, tz) - 0.1, tz);
    tModel.rotation.y = rand() * Math.PI * 2;
    tModel.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    worldRoot.add(tModel);
    const r = 0.72 * sc;
    trees.push({ x: tx, z: tz, radius: r });
    coverSpots.push({ x: tx, z: tz, radius: r + 0.35, kind: 'tree' });
  });

  function getSupportHeight(x: number, z: number, currentY: number): number {
    let support = sampleHeight(x, z);
    for (const p of platforms) {
      if (Math.abs(x - p.x) <= p.halfW + 0.35 && Math.abs(z - p.z) <= p.halfD + 0.35) {
        if (currentY >= p.topY - 0.85) {
          support = Math.max(support, p.topY);
        }
      }
    }
    return support;
  }

  function resolveCircleCollisions(
    x: number,
    z: number,
    y: number,
    radius: number,
    height: number
  ): { x: number; z: number } {
    let nx = Math.max(-ARENA_HALF_SIZE, Math.min(ARENA_HALF_SIZE, x));
    let nz = Math.max(-ARENA_HALF_SIZE, Math.min(ARENA_HALF_SIZE, z));

    for (const t of trees) {
      const dx = nx - t.x;
      const dz = nz - t.z;
      const minD = radius + t.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        nx += (dx / d) * (minD - d);
        nz += (dz / d) * (minD - d);
      }
    }

    for (const b of boulders) {
      const baseY = sampleHeight(b.x, b.z);
      if (y < baseY + b.height - 0.25) {
        const dx = nx - b.x;
        const dz = nz - b.z;
        const minD = radius + b.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          nx += (dx / d) * (minD - d);
          nz += (dz / d) * (minD - d);
        }
      }
    }

    for (const p of platforms) {
      if (y + 0.5 < p.topY) {
        const closestX = Math.max(p.x - p.halfW, Math.min(p.x + p.halfW, nx));
        const closestZ = Math.max(p.z - p.halfD, Math.min(p.z + p.halfD, nz));
        const dx = nx - closestX;
        const dz = nz - closestZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          if (dSq > 1e-6) {
            const d = Math.sqrt(dSq);
            nx += (dx / d) * (radius - d);
            nz += (dz / d) * (radius - d);
          } else {
            nx += radius;
          }
        }
      }
    }

    for (const l of logs) {
      const baseY = sampleHeight(l.x, l.z);
      if (y < baseY + l.height - 0.15 && y + height > baseY) {
        const cos = Math.cos(-l.yaw);
        const sin = Math.sin(-l.yaw);
        const rx = nx - l.x;
        const rz = nz - l.z;
        const localX = rx * cos - rz * sin;
        const localZ = rx * sin + rz * cos;

        const cx = Math.max(-l.halfLen, Math.min(l.halfLen, localX));
        const cz = Math.max(-l.halfWidth, Math.min(l.halfWidth, localZ));
        const dx = localX - cx;
        const dz = localZ - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const nlx = localX + (dx / d) * (radius - d);
          const nlz = localZ + (dz / d) * (radius - d);
          const invCos = Math.cos(l.yaw);
          const invSin = Math.sin(l.yaw);
          nx = l.x + nlx * invCos - nlz * invSin;
          nz = l.z + nlx * invSin + nlz * invCos;
        }
      }
    }

    return { x: nx, z: nz };
  }

  function shouldAutoJump(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    radius: number,
    maxClearHeight: number
  ): boolean {
    const dLen = Math.hypot(dirX, dirZ);
    if (dLen < 0.01) return false;
    const fx = dirX / dLen;
    const fz = dirZ / dLen;

    const probeDist = radius + 0.72;
    const px = x + fx * probeDist;
    const pz = z + fz * probeDist;

    // 1. Low cover logs ahead
    for (const l of logs) {
      const baseY = sampleHeight(l.x, l.z);
      const topY = baseY + l.height;
      if (y < topY - 0.15 && topY - y <= maxClearHeight) {
        const cos = Math.cos(-l.yaw);
        const sin = Math.sin(-l.yaw);
        const rx = px - l.x;
        const rz = pz - l.z;
        const localX = rx * cos - rz * sin;
        const localZ = rx * sin + rz * cos;

        const cx = Math.max(-l.halfLen, Math.min(l.halfLen, localX));
        const cz = Math.max(-l.halfWidth, Math.min(l.halfWidth, localZ));
        const dx = localX - cx;
        const dz = localZ - cz;
        const minR = radius + 0.18;
        if (dx * dx + dz * dz < minR * minR) {
          // Ensure player is moving toward the log, not grazing away
          const invCos = Math.cos(l.yaw);
          const invSin = Math.sin(l.yaw);
          const worldCx = l.x + cx * invCos - cz * invSin;
          const worldCz = l.z + cx * invSin + cz * invCos;
          const toLogX = worldCx - x;
          const toLogZ = worldCz - z;
          const toLogDist = Math.hypot(toLogX, toLogZ);
          if (toLogDist > 1e-4 && (toLogX * fx + toLogZ * fz) / toLogDist > 0.28) {
            return true;
          }
        }
      }
    }

    // 2. Low boulders / rocks ahead
    for (const b of boulders) {
      const baseY = sampleHeight(b.x, b.z);
      const topY = baseY + b.height;
      if (y < topY - 0.25 && topY - y <= maxClearHeight + 0.2) {
        const pdx = px - b.x;
        const pdz = pz - b.z;
        const minD = b.radius + radius + 0.16;
        if (pdx * pdx + pdz * pdz < minD * minD) {
          const toBx = b.x - x;
          const toBz = b.z - z;
          const toBDist = Math.hypot(toBx, toBz);
          if (toBDist > 1e-4 && (toBx * fx + toBz * fz) / toBDist > 0.32) {
            return true;
          }
        }
      }
    }

    // 3. Small ledges / steps / jumpable platforms ahead
    for (const p of platforms) {
      const stepH = p.topY - y;
      if (stepH > 0.35 && stepH <= maxClearHeight + 0.35) {
        const closestX = Math.max(p.x - p.halfW, Math.min(p.x + p.halfW, px));
        const closestZ = Math.max(p.z - p.halfD, Math.min(p.z + p.halfD, pz));
        const dx = px - closestX;
        const dz = pz - closestZ;
        const minR = radius + 0.16;
        if (dx * dx + dz * dz < minR * minR) {
          const toPx = closestX - x;
          const toPz = closestZ - z;
          const toPDist = Math.hypot(toPx, toPz);
          if (toPDist > 1e-4 && (toPx * fx + toPz * fz) / toPDist > 0.25) {
            return true;
          }
        }
      }
    }

    // 4. Bounce mushrooms ahead (smoothly hop onto them)
    for (const m of mushrooms) {
      const toMx = m.x - x;
      const toMz = m.z - z;
      const dist = Math.hypot(toMx, toMz);
      if (
        dist > m.radius * 0.55 &&
        dist < m.radius + radius + 1.05 &&
        Math.abs(m.y - y) <= maxClearHeight
      ) {
        if ((toMx * fx + toMz * fz) / dist > 0.55) {
          return true;
        }
      }
    }

    return false;
  }

  function hasLineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number
  ): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.6) return true;
    const steps = Math.min(36, Math.ceil(dist / 1.5));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = ax + dx * t;
      const py = ay + (by - ay) * t;
      const pz = az + dz * t;

      if (py < sampleHeight(px, pz) + 0.1) return false;

      for (const p of platforms) {
        if (py < p.topY - 0.12 && Math.abs(px - p.x) < p.halfW && Math.abs(pz - p.z) < p.halfD) {
          return false;
        }
      }

      for (const l of logs) {
        const ly = sampleHeight(l.x, l.z);
        if (py > ly + l.height + 0.15) continue;
        const cos = Math.cos(-l.yaw);
        const sin = Math.sin(-l.yaw);
        const lx = (px - l.x) * cos - (pz - l.z) * sin;
        const lz = (px - l.x) * sin + (pz - l.z) * cos;
        if (Math.abs(lx) < l.halfLen && Math.abs(lz) < l.halfWidth) return false;
      }

      for (const b of boulders) {
        const by0 = sampleHeight(b.x, b.z);
        if (py > by0 + b.height) continue;
        const bdx = px - b.x;
        const bdz = pz - b.z;
        if (bdx * bdx + bdz * bdz < b.radius * b.radius * 0.85) return false;
      }

      for (const tr of trees) {
        const tdx = px - tr.x;
        const tdz = pz - tr.z;
        if (tdx * tdx + tdz * tdz < tr.radius * tr.radius * 0.9) return false;
      }
    }
    return true;
  }

  function setBushBerryColor(_hex: number): void {
    // Bushes now retain their own individual ammo tier colors & detailed 3D meshes!
  }

  function updateProps(dt: number, elapsed: number): void {
    waterUniforms.uTime.value = elapsed;

    for (const m of mushrooms) {
      if (m.squish > 0) m.squish = Math.max(0, m.squish - dt * 3.8);
      const pulse = 1 + Math.sin(elapsed * 3.2 + m.x) * 0.05;
      const sx = pulse + m.squish * 0.25;
      const sy = 1 - m.squish * 0.35;
      m.mesh.scale.set(sx, Math.max(0.55, sy), sx);
      m.ringMesh.scale.setScalar(1 + Math.sin(elapsed * 4.0 + m.z) * 0.1);
    }

    for (const b of bushes) {
      if (b.cooldown > 0) b.cooldown = Math.max(0, b.cooldown - dt);
      const ready = b.cooldown <= 0;
      const rMat = b.glowRing.material as THREE.MeshBasicMaterial;
      rMat.opacity = ready ? 0.36 + Math.sin(elapsed * 3.8 + b.x) * 0.18 : 0.08;
      b.glowRing.scale.setScalar(ready ? 1 + Math.sin(elapsed * 3.8 + b.z) * 0.08 : 0.85);
      // Gently bob the top hero ammo piece on each node when ready
      if (b.berryMeshes.length > 0) {
        const topItem = b.berryMeshes[0];
        topItem.rotation.y = elapsed * 1.1 + b.x;
        topItem.visible = ready;
      }
    }
  }

  function syncSkyToCamera(x: number, y: number, z: number): void {
    skyDome.position.set(x, y, z);
  }

  function dispose(): void {
    scene.remove(worldRoot);
    skyGeo.dispose();
    skyMat.dispose();
    groundGeo.dispose();
    groundMat.dispose();
    waterGeo.dispose();
    waterMat.dispose();
    ringGeo.dispose();
    bushRingGeo.dispose();
    deckMat.dispose();
    capMat.dispose();
    railMat.dispose();
  }

  return {
    biome,
    root: worldRoot,
    logs,
    boulders,
    platforms,
    trees,
    mushrooms,
    bushes,
    coverSpots,
    powerUpSpawns: layout.powerUpSpawns,
    waterMesh,
    waterUniforms,
    sampleWaterZ,
    getTerrainHeight: sampleHeight,
    getSupportHeight,
    resolveCircleCollisions,
    shouldAutoJump,
    setBushBerryColor,
    updateProps,
    syncSkyToCamera,
    hasLineOfSight,
    dispose,
  };
}

export function buildForestWorld(
  scene: THREE.Scene,
  models: LoadedModels,
  groundTex: THREE.Texture,
  barkTex: THREE.Texture
): ForestWorld {
  return buildBiomeWorld(scene, 'forest', models, groundTex, barkTex);
}
