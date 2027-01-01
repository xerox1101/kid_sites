import * as THREE from 'three';
import type { AnimalArchetype } from './types';

function makeMat(name: string, color = 0xffffff, roughness = 0.65, metalness = 0.0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  m.name = name;
  return m;
}

const furTemplate = makeMat('AnimalFur', 0xcccccc, 0.65);
const bellyTemplate = makeMat('AnimalBelly', 0xffffff, 0.7);
const accentTemplate = makeMat('AnimalAccent', 0x444444, 0.52);

// Cache procedural detail materials (textures + bump maps) so all instances share GPU textures!
const detailMatCache = new Map<string, THREE.MeshStandardMaterial>();

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function getDetailMat(
  key: string,
  builder: (ctx: CanvasRenderingContext2D, bctx: CanvasRenderingContext2D, size: number) => {
    roughness?: number;
    metalness?: number;
    bumpScale?: number;
    doubleSide?: boolean;
  }
): THREE.MeshStandardMaterial {
  const cached = detailMatCache.get(key);
  if (cached) return cached;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const bc = document.createElement('canvas');
  bc.width = size;
  bc.height = size;
  const bctx = bc.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const opts = builder(ctx, bctx, size);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: opts.bumpScale ?? 0.04,
    roughness: opts.roughness ?? 0.52,
    metalness: opts.metalness ?? 0.04,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  mat.name = `Detail_${key}`;
  detailMatCache.set(key, mat);
  return mat;
}

function getSolidDetailMat(
  key: string,
  color: number,
  roughness = 0.5,
  metalness = 0.05,
  doubleSide = false
): THREE.MeshStandardMaterial {
  const cached = detailMatCache.get(key);
  if (cached) return cached;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  mat.name = `Detail_${key}`;
  detailMatCache.set(key, mat);
  return mat;
}

// ===================== PROCEDURAL SPECIES TEXTURES =====================

function getClownfishBodyMat(): THREE.MeshStandardMaterial {
  return getDetailMat('clownfish_body', (ctx, bctx, s) => {
    // LatheGeometry UV: v goes from tail (0) to nose (1), u wraps around circumference
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#ff7314');
    grad.addColorStop(0.5, '#ff941f');
    grad.addColorStop(1, '#ffad2e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // Subtle fish scale shimmer
    ctx.strokeStyle = 'rgba(255, 224, 155, 0.28)';
    ctx.lineWidth = 1.5;
    bctx.strokeStyle = '#9e9e9e';
    bctx.lineWidth = 1.5;
    for (let row = 0; row < 20; row++) {
      const y = (row / 20) * s;
      const off = (row % 2) * 8;
      for (let col = 0; col < 16; col++) {
        const x = (col / 16) * s + off;
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI);
        ctx.stroke();
        bctx.beginPath();
        bctx.arc(x, y, 7, 0, Math.PI);
        bctx.stroke();
      }
    }

    // 3 iconic black-outlined crisp white clownfish vertical bands!
    // In LatheGeometry rotated X+90 (tail at -Z, nose at +Z), v=0 is bottom of canvas (tail), v=1 is top (nose)
    const drawBand = (yCenter: number, halfH: number, blackW: number) => {
      ctx.fillStyle = '#18181c';
      ctx.fillRect(0, yCenter - halfH - blackW, s, (halfH + blackW) * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, yCenter - halfH, s, halfH * 2);
    };
    drawBand(s * 0.25, s * 0.068, 6); // Head bar behind eyes
    drawBand(s * 0.54, s * 0.088, 7); // Broad middle saddle bar
    drawBand(s * 0.82, s * 0.052, 5); // Tail peduncle bar

    return { roughness: 0.36, metalness: 0.02, bumpScale: 0.025 };
  });
}

function getClownfishFinMat(): THREE.MeshStandardMaterial {
  return getDetailMat('clownfish_fin', (ctx, bctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, s, 0);
    grad.addColorStop(0, '#ff821a');
    grad.addColorStop(0.72, '#ffa429');
    grad.addColorStop(0.84, '#1a1a20');
    grad.addColorStop(0.95, '#1a1a20');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // Delicate fin rays
    ctx.strokeStyle = 'rgba(255, 232, 185, 0.38)';
    ctx.lineWidth = 2;
    bctx.strokeStyle = '#b4b4b4';
    bctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const y = (i / 16) * s;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(s * 0.84, y);
      ctx.stroke();
      bctx.beginPath();
      bctx.moveTo(0, y);
      bctx.lineTo(s, y);
      bctx.stroke();
    }
    return { roughness: 0.38, metalness: 0.02, bumpScale: 0.03, doubleSide: true };
  });
}

function getStingraySkinMat(): THREE.MeshStandardMaterial {
  return getDetailMat('stingray_skin', (ctx, bctx, s) => {
    const rand = seededRand(8123);
    const grad = ctx.createRadialGradient(s * 0.5, s * 0.5, 16, s * 0.5, s * 0.5, s * 0.6);
    grad.addColorStop(0, '#365878');
    grad.addColorStop(0.55, '#4c789e');
    grad.addColorStop(1, '#6896ba');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // Subtle organic reef-ray dappling & pale blue-spotted rings
    for (let i = 0; i < 95; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const r = 4 + rand() * 10;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(162, 224, 255, 0.42)' : 'rgba(32, 54, 78, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      bctx.fillStyle = i % 3 === 0 ? '#969696' : '#6c6c6c';
      bctx.beginPath();
      bctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
      bctx.fill();
    }
    return { roughness: 0.32, metalness: 0.08, bumpScale: 0.025 };
  });
}

function getScorpionChitinMat(): THREE.MeshStandardMaterial {
  return getDetailMat('scorpion_chitin', (ctx, bctx, s) => {
    const rand = seededRand(4419);
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#782a12');
    grad.addColorStop(0.45, '#b84b20');
    grad.addColorStop(0.85, '#913415');
    grad.addColorStop(1, '#5e1f0c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // Segmented chitin plate ridges & micro-granules
    for (let i = 0; i < 8; i++) {
      const y = (i / 8) * s;
      ctx.fillStyle = 'rgba(42, 12, 4, 0.55)';
      ctx.fillRect(0, y, s, 5);
      ctx.fillStyle = 'rgba(245, 165, 96, 0.28)';
      ctx.fillRect(0, y + 5, s, 3);
      bctx.fillStyle = '#3c3c3c';
      bctx.fillRect(0, y, s, 5);
      bctx.fillStyle = '#c8c8c8';
      bctx.fillRect(0, y + 5, s, 4);
    }
    for (let i = 0; i < 160; i++) {
      const x = rand() * s;
      const y = rand() * s;
      ctx.fillStyle = 'rgba(255, 190, 120, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, 1.5 + rand() * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return { roughness: 0.26, metalness: 0.16, bumpScale: 0.045 };
  });
}

function getShellScuteMat(key: string, baseHex: string, rimHex: string, centerHex: string): THREE.MeshStandardMaterial {
  return getDetailMat(key, (ctx, bctx, s) => {
    ctx.fillStyle = rimHex;
    ctx.fillRect(0, 0, s, s);
    const cols = 6;
    const rows = 5;
    const cw = s / cols;
    const ch = s / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = (c + (r % 2) * 0.5) * cw;
        const cy = (r + 0.5) * ch;
        const rad = Math.min(cw, ch) * 0.44;
        ctx.fillStyle = baseHex;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const px = cx + Math.cos(a) * rad;
          const py = cy + Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = centerHex;
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.48, 0, Math.PI * 2);
        ctx.fill();

        bctx.fillStyle = '#cfcfcf';
        bctx.beginPath();
        bctx.arc(cx, cy, rad * 0.85, 0, Math.PI * 2);
        bctx.fill();
        bctx.strokeStyle = '#363636';
        bctx.lineWidth = 4;
        bctx.stroke();
      }
    }
    return { roughness: 0.58, metalness: 0.04, bumpScale: 0.055 };
  });
}

function getDiamondbackMat(): THREE.MeshStandardMaterial {
  return getDetailMat('rattlesnake_scales', (ctx, bctx, s) => {
    ctx.fillStyle = '#c4a468';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 32) {
      for (let x = 0; x < s; x += 32) {
        // Dark brown diamond with pale cream border
        ctx.fillStyle = '#efe0b4';
        ctx.beginPath();
        ctx.moveTo(x + 16, y + 2);
        ctx.lineTo(x + 30, y + 16);
        ctx.lineTo(x + 16, y + 30);
        ctx.lineTo(x + 2, y + 16);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#5c4124';
        ctx.beginPath();
        ctx.moveTo(x + 16, y + 6);
        ctx.lineTo(x + 26, y + 16);
        ctx.lineTo(x + 16, y + 26);
        ctx.lineTo(x + 6, y + 16);
        ctx.closePath();
        ctx.fill();

        bctx.strokeStyle = '#555555';
        bctx.lineWidth = 2;
        bctx.stroke();
      }
    }
    return { roughness: 0.44, metalness: 0.06, bumpScale: 0.04 };
  });
}

function getSnowyOwlMat(): THREE.MeshStandardMaterial {
  return getDetailMat('snowy_owl_plumage', (ctx, bctx, s) => {
    ctx.fillStyle = '#f5f8fc';
    ctx.fillRect(0, 0, s, s);
    const rand = seededRand(9012);
    for (let r = 0; r < 14; r++) {
      const y = (r / 14) * s;
      for (let c = 0; c < 8; c++) {
        if (rand() < 0.45) continue;
        const x = (c / 8) * s + (r % 2) * 12;
        ctx.fillStyle = '#333b48';
        ctx.beginPath();
        ctx.ellipse(x, y, 9, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        bctx.fillStyle = '#a0a0a0';
        bctx.beginPath();
        bctx.ellipse(x, y, 10, 4, 0, 0, Math.PI * 2);
        bctx.fill();
      }
    }
    return { roughness: 0.78, metalness: 0.0, bumpScale: 0.025 };
  });
}

function getCrabShellMat(): THREE.MeshStandardMaterial {
  return getDetailMat('crab_shell', (ctx, bctx, s) => {
    const rand = seededRand(3377);
    const grad = ctx.createRadialGradient(s * 0.5, s * 0.5, 10, s * 0.5, s * 0.5, s * 0.55);
    grad.addColorStop(0, '#c92a22');
    grad.addColorStop(0.65, '#e84330');
    grad.addColorStop(1, '#ff7747');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 120; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const r = 2 + rand() * 5;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 200, 145, 0.32)' : 'rgba(120, 18, 12, 0.25)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#646464';
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
    return { roughness: 0.3, metalness: 0.1, bumpScale: 0.03 };
  });
}

function getOctopusSkinMat(): THREE.MeshStandardMaterial {
  return getDetailMat('octopus_skin', (ctx, bctx, s) => {
    const rand = seededRand(7741);
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#c4325e');
    grad.addColorStop(0.55, '#e34f7b');
    grad.addColorStop(1, '#f57da2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 85; i++) {
      const x = rand() * s;
      const y = rand() * s;
      const r = 3 + rand() * 8;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(145, 24, 62, 0.32)' : 'rgba(255, 196, 215, 0.34)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = '#9c9c9c';
      bctx.beginPath();
      bctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
      bctx.fill();
    }
    return { roughness: 0.32, metalness: 0.05, bumpScale: 0.03 };
  });
}

// ===================== GEOMETRY HELPERS =====================

const sharedSphere = new THREE.SphereGeometry(1, 16, 12);
const sharedCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
const sharedCone = new THREE.ConeGeometry(1, 1, 10);
const sharedBox = new THREE.BoxGeometry(1, 1, 1);

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0,
  name = ''
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  if (name) m.name = name;
  parent.add(m);
  return m;
}

/** Creates a smooth sculpted organic lathe profile oriented along Z (from -Z tail to +Z nose). */
function makeFusiformGeo(profile: Array<[number, number]>, segments = 18): THREE.BufferGeometry {
  // profile: [zCoord, radius] from rear (-Z) to front (+Z)
  const pts = profile.map(([z, r]) => new THREE.Vector2(Math.max(0.001, r), z));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.rotateX(Math.PI * 0.5); // Y -> +Z
  geo.computeVertexNormals();
  return geo;
}

/** Creates a beveled extruded fin/wing/claw shape in the XY plane centered in Z. */
function makeFinGeo(points: Array<[number, number]>, depth = 0.04, bevel = 0.015): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/** Creates a curved tapered tube along a 3D CatmullRom spline. */
function makeTaperedTubeGeo(
  pts: Array<[number, number, number]>,
  rStart: number,
  rEnd: number,
  tubularSegs = 18,
  radialSegs = 10
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const rad = rStart + (rEnd - rStart) * t;
    curve.getPointAt(t, center);
    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * (radialSegs + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(rad).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Creates an articulated quadruped leg pivoted at the hip so walking animation swings naturally. */
function addJointedQuadLeg(
  parent: THREE.Object3D,
  matUpper: THREE.Material,
  matLower: THREE.Material,
  matPaw: THREE.Material,
  hipX: number,
  hipY: number,
  hipZ: number,
  upperLen: number,
  lowerLen: number,
  r: number,
  name: string
): void {
  const legG = new THREE.Group();
  legG.name = name;
  legG.position.set(hipX, hipY, hipZ);
  addPart(legG, sharedCyl, matUpper, 0, -upperLen * 0.45, 0, r * 1.15, upperLen, r * 1.15);
  addPart(legG, sharedSphere, matUpper, 0, -upperLen * 0.88, 0, r * 1.05, r * 1.05, r * 1.05);
  addPart(legG, sharedCyl, matLower, 0, -upperLen - lowerLen * 0.42, 0.02, r * 0.82, lowerLen, r * 0.82);
  addPart(legG, sharedSphere, matPaw, 0, -upperLen - lowerLen + r * 0.4, 0.07, r * 1.1, r * 0.7, r * 1.4);
  parent.add(legG);
}

/**
 * Builds an articulated, realistic & expressive sculpted 3D animal rig for every
 * Desert, Ocean, and Arctic Tundra species.
 * Follows Head / Snout / EarL / EarR / Leg* / Wing* / Tail + AnimalFur / AnimalBelly /
 * AnimalAccent / Detail_* material conventions used by src/animals.ts.
 */
export function buildProceduralAnimalModel(archetype: AnimalArchetype): THREE.Group {
  const g = new THREE.Group();

  switch (archetype) {
    // ===================== OCEAN (HEAVILY UPGRADED!) =====================
    case 'clownfish': {
      // Realistic laterally compressed reef clownfish with iconic 3 black-outlined white bands,
      // rounded scalloped dorsal/anal/caudal fins, pectoral fins & fish lips!
      const bodyMat = getClownfishBodyMat();
      const finMat = getClownfishFinMat();
      const blackTrim = getSolidDetailMat('clownfish_trim', 0x18181e, 0.4);

      // Sculpted fusiform fish torso (laterally compressed: narrower in X, taller in Y!)
      const fishBodyGeo = makeFusiformGeo(
        [
          [-0.64, 0.09],
          [-0.50, 0.17],
          [-0.30, 0.30],
          [-0.08, 0.39],
          [0.14, 0.41],
          [0.34, 0.35],
          [0.48, 0.24],
          [0.57, 0.11],
          [0.61, 0.02],
        ],
        20
      );
      addPart(g, fishBodyGeo, bodyMat, 0, 0.78, 0.0, 0.64, 1.0, 1.0, 0, 0, 0, 'Body');

      // Invisible/minimal Head anchor right at the front of the fish so facePlane sits cleanly on the snout!
      const headNode = new THREE.Group();
      headNode.name = 'Head';
      headNode.position.set(0, 0.80, 0.38);
      // Cute sculpted fish lips
      addPart(headNode, sharedSphere, bodyMat, 0, -0.05, 0.23, 0.11, 0.075, 0.07, 0, 0, 0, 'Snout');
      g.add(headNode);

      // Scalloped double dorsal fin along top spine (front spiny + rear soft dorsal)
      const dorsalGeo = makeFinGeo(
        [
          [-0.44, 0.0],
          [-0.38, 0.24],
          [-0.22, 0.30],
          [-0.08, 0.18],
          [0.04, 0.32],
          [0.20, 0.30],
          [0.30, 0.14],
          [0.26, 0.0],
        ],
        0.032,
        0.012
      );
      const dorsal = addPart(g, dorsalGeo, finMat, 0, 1.12, -0.04, 1, 1, 1, 0, Math.PI * 0.5, 0);
      dorsal.rotation.y = Math.PI * 0.5;

      // Anal fin underneath rear belly
      const analGeo = makeFinGeo(
        [
          [-0.34, 0.0],
          [-0.26, -0.20],
          [-0.06, -0.18],
          [0.02, 0.0],
        ],
        0.028,
        0.01
      );
      addPart(g, analGeo, finMat, 0, 0.48, -0.16, 1, 1, 1, 0, Math.PI * 0.5, 0);

      // Pelvic fins underneath chest
      for (const sgn of [-1, 1]) {
        addPart(g, sharedSphere, finMat, sgn * 0.10, 0.44, 0.12, 0.04, 0.14, 0.12, 0.4, 0, sgn * 0.35);
      }

      // Rounded paddle pectoral fins (pivoted at body sides so they flutter!)
      const pecGeo = makeFinGeo(
        [
          [0.0, 0.0],
          [0.14, 0.16],
          [0.32, 0.14],
          [0.36, 0.0],
          [0.28, -0.15],
          [0.08, -0.12],
        ],
        0.026,
        0.01
      );
      const wingL = new THREE.Group();
      wingL.name = 'WingL';
      wingL.position.set(-0.24, 0.72, 0.14);
      addPart(wingL, pecGeo, finMat, 0, 0, 0, 1, 1, 1, 0.18, Math.PI + 0.45, -0.15);
      g.add(wingL);

      const wingR = new THREE.Group();
      wingR.name = 'WingR';
      wingR.position.set(0.24, 0.72, 0.14);
      addPart(wingR, pecGeo, finMat, 0, 0, 0, 1, 1, 1, 0.18, -0.45, 0.15);
      g.add(wingR);

      // Broad fan-shaped rounded caudal tail fin (pivoted at tail base so it swishes!)
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.78, -0.58);
      const tailFinGeo = makeFinGeo(
        [
          [0.0, 0.09],
          [0.28, 0.32],
          [0.42, 0.22],
          [0.44, 0.0],
          [0.42, -0.22],
          [0.28, -0.32],
          [0.0, -0.09],
        ],
        0.03,
        0.012
      );
      addPart(tailG, tailFinGeo, finMat, 0, 0, 0, 1, 1, 1, 0, Math.PI * 0.5, 0);
      // Black trailing rim detail on tail
      addPart(tailG, sharedSphere, blackTrim, 0, 0, -0.04, 0.06, 0.11, 0.06);
      g.add(tailG);
      break;
    }

    case 'stingray': {
      // Graceful diamond/kite-winged reef stingray with sculpted undulating wing tips,
      // elevated central dorsal ridge, pale ventral belly, pelvic fins & long barbed whip tail!
      const skinMat = getStingraySkinMat();
      const spineMat = getSolidDetailMat('stingray_spine', 0x263f59, 0.38);

      // Wide kite/manta pectoral disc via ExtrudeGeometry (in XZ plane after rotateX!)
      const discShape = new THREE.Shape();
      discShape.moveTo(0, 0.74); // pointed snout tip
      discShape.bezierCurveTo(0.28, 0.72, 0.68, 0.44, 1.06, 0.08); // sweeping right leading edge
      discShape.bezierCurveTo(1.14, 0.0, 1.08, -0.14, 0.88, -0.28); // right wing tip
      discShape.bezierCurveTo(0.56, -0.46, 0.28, -0.60, 0.08, -0.66); // right trailing edge
      discShape.lineTo(-0.08, -0.66);
      discShape.bezierCurveTo(-0.28, -0.60, -0.56, -0.46, -0.88, -0.28); // left trailing edge
      discShape.bezierCurveTo(-1.08, -0.14, -1.14, 0.0, -1.06, 0.08); // left wing tip
      discShape.bezierCurveTo(-0.68, 0.44, -0.28, 0.72, 0, 0.74); // left leading edge

      const discGeo = new THREE.ExtrudeGeometry(discShape, {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.055,
        bevelSize: 0.045,
        bevelSegments: 3,
      });
      discGeo.rotateX(-Math.PI * 0.5);
      // Gently arch the disc upward in the center and curve the wingtips slightly for a gliding look!
      const pos = discGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const centerDome = Math.exp(-(vx * vx * 2.2 + vz * vz * 1.6)) * 0.16;
        const wingCurl = Math.pow(Math.abs(vx), 2.1) * 0.08;
        pos.setY(i, vy + centerDome + wingCurl);
      }
      discGeo.computeVertexNormals();
      addPart(g, discGeo, skinMat, 0, 0.64, 0, 1, 1, 1, 0, 0, 0, 'Body');

      // Pale cream underside
      addPart(g, sharedSphere, bellyTemplate, 0, 0.61, 0.02, 0.72, 0.06, 0.54);

      // Sculpted dorsal spine ridge + head crest
      const ridgeGeo = makeFusiformGeo(
        [
          [-0.58, 0.05],
          [-0.20, 0.16],
          [0.18, 0.20],
          [0.44, 0.16],
          [0.62, 0.06],
        ],
        14
      );
      addPart(g, ridgeGeo, skinMat, 0, 0.74, 0.0, 1.2, 0.68, 1.0);

      // Head anchor at front raised brow
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.80, 0.34);
      // Elevated spiracle ridges behind eyes
      addPart(headG, sharedSphere, spineMat, -0.14, 0.05, -0.04, 0.075, 0.06, 0.09);
      addPart(headG, sharedSphere, spineMat, 0.14, 0.05, -0.04, 0.075, 0.06, 0.09);
      g.add(headG);

      // Rear pelvic fins flanking tail base
      for (const sgn of [-1, 1]) {
        addPart(g, sharedSphere, skinMat, sgn * 0.22, 0.64, -0.60, 0.18, 0.035, 0.14, 0, sgn * -0.35, 0);
      }

      // Long tapering sinuous whip tail with venomous dorsal barb!
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.66, -0.60);
      const whipGeo = makeTaperedTubeGeo(
        [
          [0, 0, 0],
          [0, -0.02, -0.38],
          [0.05, 0.02, -0.78],
          [-0.03, 0.05, -1.18],
        ],
        0.075,
        0.015,
        18,
        8
      );
      addPart(tailG, whipGeo, spineMat, 0, 0, 0);
      // Serrated venomous spine barb on upper tail
      addPart(tailG, sharedCone, bellyTemplate, 0, 0.07, -0.36, 0.024, 0.22, 0.024, -1.15, 0, 0);
      g.add(tailG);
      break;
    }

    case 'dolphin': {
      const bodyGeo = makeFusiformGeo(
        [
          [-0.86, 0.06],
          [-0.64, 0.15],
          [-0.32, 0.30],
          [0.04, 0.36],
          [0.36, 0.34],
          [0.62, 0.26],
          [0.78, 0.16],
          [0.86, 0.06],
        ],
        20
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.84, 0, 0.92, 0.96, 1.0, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.72, 0.06, 0.26, 0.18, 0.62);

      // Head with rounded dolphin melon & defined rostrum beak!
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.90, 0.56);
      addPart(headG, sharedSphere, furTemplate, 0, 0.02, 0.02, 0.26, 0.24, 0.28);
      addPart(headG, sharedCyl, furTemplate, 0, -0.08, 0.34, 0.065, 0.34, 0.09, Math.PI * 0.5, 0, 0, 'Snout');
      addPart(headG, sharedSphere, furTemplate, 0, -0.08, 0.50, 0.065, 0.055, 0.07);
      g.add(headG);

      // Swept falcate dorsal fin
      const dorsalGeo = makeFinGeo(
        [
          [-0.20, 0.0],
          [-0.32, 0.34],
          [-0.14, 0.32],
          [0.14, 0.0],
        ],
        0.036,
        0.014
      );
      addPart(g, dorsalGeo, accentTemplate, 0, 1.15, -0.06, 1, 1, 1, 0, Math.PI * 0.5, 0);

      // Tapered curved pectoral flippers
      const flipGeo = makeFinGeo(
        [
          [0, 0],
          [0.24, 0.08],
          [0.44, -0.06],
          [0.32, -0.16],
          [0.06, -0.10],
        ],
        0.032,
        0.012
      );
      const wingL = new THREE.Group();
      wingL.name = 'WingL';
      wingL.position.set(-0.28, 0.72, 0.20);
      addPart(wingL, flipGeo, accentTemplate, 0, 0, 0, 1, 1, 1, 0.2, Math.PI + 0.35, -0.3);
      g.add(wingL);

      const wingR = new THREE.Group();
      wingR.name = 'WingR';
      wingR.position.set(0.28, 0.72, 0.20);
      addPart(wingR, flipGeo, accentTemplate, 0, 0, 0, 1, 1, 1, 0.2, -0.35, 0.3);
      g.add(wingR);

      // Horizontal notched tail flukes
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.84, -0.82);
      const flukeGeo = makeFinGeo(
        [
          [0, 0.08],
          [0.42, -0.12],
          [0.46, -0.24],
          [0.06, -0.12],
          [0, -0.06],
          [-0.06, -0.12],
          [-0.46, -0.24],
          [-0.42, -0.12],
        ],
        0.032,
        0.012
      );
      addPart(tailG, flukeGeo, accentTemplate, 0, 0, 0, 1, 1, 1, Math.PI * 0.5, 0, 0);
      g.add(tailG);
      break;
    }

    case 'shark': {
      // Sleek predatory reef shark with torpedo body, gill slits, tall crescent dorsal fin,
      // wide swept pectorals & asymmetrical vertical heterocercal tail!
      const bodyGeo = makeFusiformGeo(
        [
          [-0.96, 0.06],
          [-0.72, 0.14],
          [-0.36, 0.31],
          [0.02, 0.42],
          [0.36, 0.40],
          [0.64, 0.32],
          [0.86, 0.18],
          [0.98, 0.05],
        ],
        20
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.86, 0, 0.96, 0.92, 1.0, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.70, 0.08, 0.33, 0.22, 0.68);

      // Gill slits on both sides
      const gillMat = getSolidDetailMat('shark_gills', 0x26323d, 0.6);
      for (const sgn of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          addPart(g, sharedBox, gillMat, sgn * 0.36, 0.84, 0.38 - k * 0.075, 0.03, 0.18, 0.016, 0, sgn * 0.12, 0);
        }
      }

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.88, 0.60);
      // Jaw & white tooth row underneath pointed snout
      addPart(headG, sharedSphere, bellyTemplate, 0, -0.14, 0.12, 0.20, 0.07, 0.20);
      g.add(headG);

      // Iconic tall swept dorsal fin + small rear second dorsal
      const dorsalGeo = makeFinGeo(
        [
          [-0.26, 0.0],
          [-0.34, 0.52],
          [-0.12, 0.44],
          [0.24, 0.0],
        ],
        0.042,
        0.014
      );
      addPart(g, dorsalGeo, accentTemplate, 0, 1.20, -0.02, 1, 1, 1, 0, Math.PI * 0.5, 0);
      addPart(g, dorsalGeo, accentTemplate, 0, 1.02, -0.58, 0.36, 0.36, 0.6, 0, Math.PI * 0.5, 0);

      // Broad swept pectoral wings
      const pecGeo = makeFinGeo(
        [
          [0, 0],
          [0.34, 0.10],
          [0.58, -0.14],
          [0.42, -0.24],
          [0.06, -0.16],
        ],
        0.038,
        0.012
      );
      const wingL = new THREE.Group();
      wingL.name = 'WingL';
      wingL.position.set(-0.34, 0.72, 0.18);
      addPart(wingL, pecGeo, furTemplate, 0, 0, 0, 1, 1, 1, 0.18, Math.PI + 0.35, -0.22);
      g.add(wingL);

      const wingR = new THREE.Group();
      wingR.name = 'WingR';
      wingR.position.set(0.34, 0.72, 0.18);
      addPart(wingR, pecGeo, furTemplate, 0, 0, 0, 1, 1, 1, 0.18, -0.35, 0.22);
      g.add(wingR);

      // Asymmetrical heterocercal vertical shark tail fin
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.86, -0.92);
      const tailFinGeo = makeFinGeo(
        [
          [0, 0.08],
          [0.42, 0.52],
          [0.24, 0.06],
          [0.30, -0.34],
          [0, -0.08],
        ],
        0.038,
        0.012
      );
      addPart(tailG, tailFinGeo, accentTemplate, 0, 0, 0, 1, 1, 1, 0, Math.PI * 0.5, 0);
      g.add(tailG);
      break;
    }

    case 'octopus': {
      const skinMat = getOctopusSkinMat();
      const suckerMat = getSolidDetailMat('octopus_sucker', 0xffdce6, 0.5);

      // Bulbous textured mantle head with brow ridges
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.96, 0);
      addPart(headG, sharedSphere, skinMat, 0, 0.12, -0.06, 0.42, 0.48, 0.44, -0.18, 0, 0);
      addPart(headG, sharedSphere, skinMat, 0, -0.14, 0.04, 0.34, 0.26, 0.34);
      g.add(headG);

      // 8 sinuous curling tapered tentacles with pale underside suckers!
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + 0.2;
        const tentG = new THREE.Group();
        tentG.name = `Leg${i}`;
        tentG.position.set(Math.cos(ang) * 0.24, 0.66, Math.sin(ang) * 0.24);
        tentG.rotation.y = -ang + Math.PI * 0.5;

        const curlGeo = makeTaperedTubeGeo(
          [
            [0, 0, 0],
            [0, -0.26, 0.20],
            [0.06, -0.52, 0.42],
            [0.14, -0.56, 0.62],
            [0.08, -0.44, 0.72],
          ],
          0.105,
          0.025,
          14,
          8
        );
        addPart(tentG, curlGeo, skinMat, 0, 0, 0);
        // Pale suction cups along underside
        for (let k = 1; k <= 4; k++) {
          const t = k / 5;
          addPart(tentG, sharedSphere, suckerMat, 0, -0.52 * t - 0.05, 0.48 * t + 0.06, 0.042, 0.025, 0.042);
        }
        g.add(tentG);
      }
      break;
    }

    case 'sea_turtle': {
      const shellMat = getShellScuteMat('sea_turtle_shell', '#337d52', '#1d4a31', '#69a868');
      const skinMat = getSolidDetailMat('sea_turtle_skin', 0x5ca36e, 0.62);

      // Sculpted hydro-domed sea turtle carapace with rim
      addPart(g, sharedSphere, shellMat, 0, 0.60, -0.04, 0.52, 0.26, 0.62, 0, 0, 0, 'Body');
      addPart(g, sharedCyl, accentTemplate, 0, 0.52, -0.04, 0.54, 0.08, 0.64);
      addPart(g, sharedSphere, bellyTemplate, 0, 0.47, -0.04, 0.45, 0.10, 0.52);

      // Neck + beaked turtle head
      addPart(g, sharedCyl, skinMat, 0, 0.62, 0.46, 0.13, 0.26, 0.13, Math.PI * 0.42, 0, 0);
      addPart(g, sharedSphere, skinMat, 0, 0.68, 0.64, 0.21, 0.19, 0.26, 0, 0, 0, 'Head');
      addPart(g, sharedCone, bellyTemplate, 0, 0.64, 0.88, 0.09, 0.16, 0.10, Math.PI * 0.52, 0, 0, 'Snout');

      // Long hydrofoil front swimming flippers
      const flipperGeo = makeFinGeo(
        [
          [0, 0.06],
          [0.36, 0.10],
          [0.64, -0.10],
          [0.52, -0.22],
          [0.14, -0.12],
          [0, -0.06],
        ],
        0.04,
        0.015
      );
      const wingL = new THREE.Group();
      wingL.name = 'WingL';
      wingL.position.set(-0.42, 0.54, 0.24);
      addPart(wingL, flipperGeo, skinMat, 0, 0, 0, 1, 1, 1, Math.PI * 0.5, 0, Math.PI - 0.25);
      g.add(wingL);

      const wingR = new THREE.Group();
      wingR.name = 'WingR';
      wingR.position.set(0.42, 0.54, 0.24);
      addPart(wingR, flipperGeo, skinMat, 0, 0, 0, 1, 1, 1, Math.PI * 0.5, 0, 0.25);
      g.add(wingR);

      // Rear rudder flippers
      addPart(g, sharedSphere, skinMat, -0.34, 0.48, -0.56, 0.16, 0.045, 0.24, 0, 0.4, 0, 'LegBL');
      addPart(g, sharedSphere, skinMat, 0.34, 0.48, -0.56, 0.16, 0.045, 0.24, 0, -0.4, 0, 'LegBR');
      break;
    }

    case 'crab': {
      const shellMat = getCrabShellMat();
      const clawTipMat = getSolidDetailMat('crab_tip', 0xffd2a6, 0.35);

      // Wide serrated oval crab carapace
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.44, 0);
      addPart(headG, sharedSphere, shellMat, 0, 0, 0, 0.56, 0.24, 0.42);
      // Lateral carapace spikes
      for (const sgn of [-1, 1]) {
        for (let k = -1; k <= 1; k++) {
          addPart(headG, sharedCone, shellMat, sgn * 0.54, 0.02, k * 0.14, 0.045, 0.12, 0.045, 0, 0, -sgn * Math.PI * 0.5);
        }
      }
      g.add(headG);

      // Stalked glossy eyes
      addPart(g, sharedCyl, shellMat, -0.18, 0.70, 0.24, 0.036, 0.18, 0.036, 0.2, 0, 0.12, 'EarL');
      addPart(g, sharedCyl, shellMat, 0.18, 0.70, 0.24, 0.036, 0.18, 0.036, 0.2, 0, -0.12, 'EarR');

      // Twin articulated cheliped arms with open serrated pincer claws!
      for (const sgn of [-1, 1]) {
        const armG = new THREE.Group();
        armG.name = sgn < 0 ? 'WingL' : 'WingR';
        armG.position.set(sgn * 0.44, 0.46, 0.22);
        addPart(armG, sharedCyl, shellMat, sgn * 0.16, 0.08, 0.14, 0.07, 0.28, 0.07, 0.6, 0, -sgn * 0.7);
        // Claw palm + upper & lower curved pincer fingers
        const clawX = sgn * 0.28;
        addPart(armG, sharedSphere, shellMat, clawX, 0.20, 0.28, 0.15, 0.13, 0.18);
        addPart(armG, sharedCone, clawTipMat, clawX - sgn * 0.04, 0.28, 0.46, 0.055, 0.22, 0.06, Math.PI * 0.46, -sgn * 0.25, 0);
        addPart(armG, sharedCone, clawTipMat, clawX - sgn * 0.03, 0.14, 0.44, 0.048, 0.19, 0.05, Math.PI * 0.56, -sgn * 0.2, 0);
        g.add(armG);
      }

      // 6 jointed crab walking legs (3 per side, angled outward & down!)
      for (const sgn of [-1, 1]) {
        const zOffsets = [0.16, -0.02, -0.20];
        zOffsets.forEach((zo, idx) => {
          const legG = new THREE.Group();
          legG.name = `Leg_${sgn < 0 ? 'L' : 'R'}${idx}`;
          legG.position.set(sgn * 0.44, 0.36, zo);
          addPart(legG, sharedCyl, shellMat, sgn * 0.18, 0.02, 0, 0.048, 0.34, 0.048, 0, 0, -sgn * 1.25);
          addPart(legG, sharedCone, clawTipMat, sgn * 0.34, -0.18, 0, 0.042, 0.38, 0.042, 0, 0, Math.PI + sgn * 0.22);
          g.add(legG);
        });
      }
      break;
    }

    case 'seahorse': {
      // Sculpted S-curved armored seahorse with bony rings, coronet crown, tubular snout & coiled tail
      const spineGeo = makeTaperedTubeGeo(
        [
          [0, 0.24, -0.04],
          [0, 0.42, 0.04],
          [0, 0.68, 0.12],
          [0, 0.94, 0.02],
          [0, 1.16, 0.10],
        ],
        0.10,
        0.16,
        18,
        12
      );
      addPart(g, spineGeo, furTemplate, 0, 0, 0, 1.0, 1.0, 1.15, 0, 0, 0, 'Body');
      // Bony armor ridges along belly/torso
      for (let i = 0; i < 6; i++) {
        addPart(g, new THREE.TorusGeometry(0.15 + Math.sin((i / 5) * Math.PI) * 0.06, 0.024, 6, 14), accentTemplate, 0, 0.48 + i * 0.095, 0.09, 1, 1, 1, Math.PI * 0.5, 0, 0);
      }

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.20, 0.12);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.21, 0.22, 0.24);
      // Coronet crown spines
      for (let k = -1; k <= 1; k++) {
        addPart(headG, sharedCone, accentTemplate, k * 0.07, 0.24, -0.04, 0.04, 0.14, 0.04, -0.2, 0, -k * 0.25, `HeadAccent_Crown${k}`);
      }
      addPart(headG, sharedCyl, bellyTemplate, 0, -0.04, 0.32, 0.055, 0.34, 0.065, Math.PI * 0.54, 0, 0, 'Snout');
      g.add(headG);

      // Fluttering dorsal fin on back
      const finGeo = makeFinGeo([[0, 0], [0.22, 0.14], [0.24, -0.14], [0, -0.08]], 0.022, 0.008);
      addPart(g, finGeo, bellyTemplate, 0, 0.72, -0.16, 1, 1, 1, 0, Math.PI * 0.5, 0, 'WingL');

      // Tightly spiraled prehensile tail
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.28, -0.04);
      const spiralPts: Array<[number, number, number]> = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const ang = t * Math.PI * 1.85;
        const rad = 0.20 * (1 - t * 0.52);
        spiralPts.push([0, -Math.sin(ang) * rad - t * 0.08, Math.cos(ang) * rad - 0.12]);
      }
      addPart(tailG, makeTaperedTubeGeo(spiralPts, 0.09, 0.025, 16, 8), furTemplate, 0, 0, 0);
      g.add(tailG);
      break;
    }

    case 'pufferfish': {
      // Plump spotted pufferfish with full 3D Fibonacci-distributed spines, cute pursed lips & fan fins!
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.80, 0);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.48, 0.46, 0.50);
      addPart(headG, sharedSphere, bellyTemplate, 0, -0.16, 0.06, 0.40, 0.28, 0.42);
      // Cute pursed fish lips
      addPart(headG, sharedSphere, accentTemplate, 0, -0.06, 0.49, 0.12, 0.08, 0.08, 0, 0, 0, 'Snout');
      g.add(headG);

      // 28 evenly distributed 3D puffer spines over the whole body!
      const upVec = new THREE.Vector3(0, 1, 0);
      const dirVec = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      for (let i = 0; i < 28; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / 28);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        dirVec.set(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta));
        // Keep clear of the front face area
        if (dirVec.z > 0.65 && Math.abs(dirVec.x) < 0.55 && dirVec.y > -0.25) continue;
        const sp = new THREE.Mesh(sharedCone, accentTemplate);
        sp.position.set(dirVec.x * 0.49, 0.80 + dirVec.y * 0.47, dirVec.z * 0.51);
        sp.scale.set(0.042, 0.14, 0.042);
        quat.setFromUnitVectors(upVec, dirVec);
        sp.quaternion.copy(quat);
        g.add(sp);
      }

      // Fan pectoral fins & rounded tail fin
      const fanGeo = makeFinGeo([[0, 0], [0.22, 0.12], [0.26, -0.10], [0, -0.06]], 0.024, 0.008);
      addPart(g, fanGeo, bellyTemplate, -0.48, 0.78, 0.08, 1, 1, 1, 0, Math.PI + 0.35, 0, 'WingL');
      addPart(g, fanGeo, bellyTemplate, 0.48, 0.78, 0.08, 1, 1, 1, 0, -0.35, 0, 'WingR');

      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.80, -0.48);
      addPart(tailG, fanGeo, accentTemplate, 0, 0, 0, 1.35, 1.5, 1, 0, Math.PI * 0.5, 0);
      g.add(tailG);
      break;
    }

    case 'seal': {
      const bodyGeo = makeFusiformGeo(
        [
          [-0.78, 0.10],
          [-0.50, 0.24],
          [-0.12, 0.38],
          [0.24, 0.37],
          [0.52, 0.28],
          [0.68, 0.18],
        ],
        18
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.50, -0.02, 1.05, 0.90, 1.0, -0.12, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.40, 0.06, 0.32, 0.20, 0.52);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.90, 0.44);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.28, 0.26, 0.30);
      addPart(headG, sharedSphere, bellyTemplate, -0.07, -0.06, 0.24, 0.09, 0.075, 0.09, 0, 0, 0, 'Snout');
      addPart(headG, sharedSphere, bellyTemplate, 0.07, -0.06, 0.24, 0.09, 0.075, 0.09);
      addPart(headG, sharedSphere, accentTemplate, 0, -0.01, 0.31, 0.065, 0.05, 0.05, 0, 0, 0, 'Nose');
      g.add(headG);

      const flipGeo = makeFinGeo([[0, 0.05], [0.34, 0.02], [0.40, -0.12], [0.10, -0.14]], 0.036, 0.012);
      addPart(g, flipGeo, accentTemplate, -0.34, 0.28, 0.24, 1, 1, 1, Math.PI * 0.42, 0, Math.PI - 0.3, 'LegL');
      addPart(g, flipGeo, accentTemplate, 0.34, 0.28, 0.24, 1, 1, 1, Math.PI * 0.42, 0, 0.3, 'LegR');

      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.34, -0.74);
      addPart(tailG, flipGeo, accentTemplate, -0.08, 0, 0, 0.85, 0.9, 1, Math.PI * 0.5, 0, Math.PI * 0.72);
      addPart(tailG, flipGeo, accentTemplate, 0.08, 0, 0, 0.85, 0.9, 1, Math.PI * 0.5, 0, Math.PI * 0.28);
      g.add(tailG);
      break;
    }

    // ===================== DESERT (HEAVILY UPGRADED!) =====================
    case 'scorpion': {
      // Realistic desert emperor/bark scorpion with segmented glossy chitin carapace,
      // 8 jointed arachnid legs, heavy pedipalp arms with open bifurcated pincer claws,
      // and a 5-segment arched overhead metasoma tail + bulbous venomous telson & curved barb!
      const chitinMat = getScorpionChitinMat();
      const darkChitin = getSolidDetailMat('scorpion_dark', 0x421508, 0.24, 0.18);
      const venomMat = getSolidDetailMat('scorpion_stinger', 0x210a04, 0.18, 0.25);

      // Segmented mesosoma (abdomen) plates
      const bodyG = new THREE.Group();
      bodyG.name = 'Body';
      const plateZ = [0.24, 0.10, -0.04, -0.18, -0.32, -0.45];
      const plateW = [0.34, 0.37, 0.36, 0.32, 0.26, 0.19];
      plateZ.forEach((pz, i) => {
        addPart(bodyG, sharedSphere, chitinMat, 0, 0.36, pz, plateW[i], 0.14, 0.12);
      });
      g.add(bodyG);

      // Prosoma (cephalothorax head shield)
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.40, 0.40);
      addPart(headG, sharedSphere, chitinMat, 0, 0, 0, 0.30, 0.15, 0.24);
      // Small front chelicerae mouthparts
      addPart(headG, sharedCone, darkChitin, -0.08, -0.04, 0.24, 0.045, 0.12, 0.045, Math.PI * 0.5, 0.15, 0, 'Snout');
      addPart(headG, sharedCone, darkChitin, 0.08, -0.04, 0.24, 0.045, 0.12, 0.045, Math.PI * 0.5, -0.15, 0);
      g.add(headG);

      // Heavy segmented pedipalps + open curved pincer claws (chelae)!
      for (const sgn of [-1, 1]) {
        const pedG = new THREE.Group();
        pedG.name = sgn < 0 ? 'WingL' : 'WingR';
        pedG.position.set(sgn * 0.26, 0.40, 0.42);
        // Femur & patella segments sweeping outward then forward
        addPart(pedG, sharedCyl, chitinMat, sgn * 0.18, 0.02, 0.10, 0.065, 0.34, 0.065, 0.4, 0, -sgn * 1.15);
        addPart(pedG, sharedCyl, chitinMat, sgn * 0.30, 0.05, 0.30, 0.075, 0.30, 0.075, Math.PI * 0.46, -sgn * 0.22, 0);
        // Bulbous pincer manus (palm)
        const px = sgn * 0.28;
        addPart(pedG, sharedSphere, darkChitin, px, 0.08, 0.50, 0.13, 0.10, 0.17);
        // Fixed outer finger & movable inner finger forming an unmistakable open pincer!
        const fingerGeo = makeTaperedTubeGeo(
          [
            [0, 0, 0],
            [-sgn * 0.04, 0.01, 0.16],
            [-sgn * 0.14, 0.0, 0.30],
          ],
          0.046,
          0.014,
          10,
          7
        );
        addPart(pedG, fingerGeo, darkChitin, px + sgn * 0.06, 0.08, 0.60);
        addPart(pedG, fingerGeo, venomMat, px - sgn * 0.04, 0.07, 0.58, 0.85, 0.85, 0.88, 0, sgn * 0.42, 0);
        g.add(pedG);
      }

      // 8 jointed arachnid walking legs (4 per side with realistic femur/tibia bend!)
      for (const sgn of [-1, 1]) {
        const legZs = [0.24, 0.08, -0.08, -0.24];
        legZs.forEach((lz, i) => {
          const legG = new THREE.Group();
          legG.name = `Leg_${sgn < 0 ? 'L' : 'R'}${i}`;
          legG.position.set(sgn * 0.30, 0.32, lz);
          // Femur angling up-outward
          addPart(legG, sharedCyl, chitinMat, sgn * 0.18, 0.06, 0, 0.038, 0.36, 0.038, 0, 0, -sgn * 1.2);
          // Tibia + tarsus angling down to ground
          addPart(legG, sharedCone, darkChitin, sgn * 0.36, -0.14, 0, 0.034, 0.42, 0.034, 0, 0, Math.PI + sgn * 0.25);
          g.add(legG);
        });
      }

      // Iconic 5-segment arched overhead metasoma tail + bulbous telson + curved stinger barb!
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.38, -0.48);
      const segPos: Array<[number, number, number, number]> = [
        [0, 0.12, -0.12, -0.6],
        [0, 0.32, -0.18, -0.15],
        [0, 0.54, -0.14, 0.35],
        [0, 0.72, -0.02, 0.92],
        [0, 0.84, 0.16, 1.45],
      ];
      segPos.forEach(([, sy, sz, rx], idx) => {
        const r = 0.095 - idx * 0.008;
        addPart(tailG, sharedCyl, chitinMat, 0, sy, sz, r, 0.22, r, rx, 0, 0);
        addPart(tailG, sharedSphere, darkChitin, 0, sy + 0.08, sz, r * 1.08, r * 0.7, r * 1.08);
      });
      // Venomous bulbous telson + sharp curved aculeus stinger pointing forward!
      addPart(tailG, sharedSphere, darkChitin, 0, 0.86, 0.34, 0.11, 0.095, 0.14);
      const barbGeo = makeTaperedTubeGeo(
        [
          [0, 0.86, 0.42],
          [0, 0.82, 0.56],
          [0, 0.70, 0.64],
        ],
        0.04,
        0.006,
        10,
        7
      );
      addPart(tailG, barbGeo, venomMat, 0, 0, 0);
      g.add(tailG);
      break;
    }

    case 'rattlesnake': {
      const scaleMat = getDiamondbackMat();
      const rattleMat = getSolidDetailMat('rattle_keratin', 0xd9c28c, 0.55);
      const tongueMat = getSolidDetailMat('snake_tongue', 0xd92638, 0.35);

      // Sinuous multi-tier coiled viper body via TubeGeometry!
      const coilPts: Array<[number, number, number]> = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        const ang = t * Math.PI * 3.35;
        const rad = 0.52 * (1 - t * 0.48);
        const y = 0.14 + t * 0.34;
        coilPts.push([Math.cos(ang) * rad, y, Math.sin(ang) * rad]);
      }
      // Rising S-curved strike neck
      coilPts.push([0.08, 0.62, 0.16], [0.0, 0.88, 0.24], [0.0, 1.08, 0.34]);
      addPart(g, makeTaperedTubeGeo(coilPts, 0.11, 0.13, 38, 12), scaleMat, 0, 0, 0, 1, 1, 1, 0, 0, 0, 'Body');

      // Sculpted triangular pit-viper head + brow ridges + forked red tongue
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.12, 0.38);
      addPart(headG, sharedSphere, scaleMat, 0, 0, 0, 0.26, 0.18, 0.32);
      addPart(headG, sharedSphere, scaleMat, -0.14, 0.06, 0.04, 0.12, 0.09, 0.18);
      addPart(headG, sharedSphere, scaleMat, 0.14, 0.06, 0.04, 0.12, 0.09, 0.18);
      // Forked tongue
      addPart(headG, sharedBox, tongueMat, 0, -0.05, 0.36, 0.025, 0.015, 0.20, 0, 0, 0, 'Snout');
      addPart(headG, sharedBox, tongueMat, -0.035, -0.05, 0.48, 0.018, 0.014, 0.09, 0, -0.45, 0);
      addPart(headG, sharedBox, tongueMat, 0.035, -0.05, 0.48, 0.018, 0.014, 0.09, 0, 0.45, 0);
      g.add(headG);

      // Upright segmented keratine tail rattle!
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0.42, 0.24, -0.26);
      for (let i = 0; i < 6; i++) {
        const s = 0.085 - i * 0.009;
        addPart(tailG, sharedSphere, rattleMat, 0, i * 0.095, 0, s, 0.065, s * 0.9);
      }
      g.add(tailG);
      break;
    }

    case 'coyote': {
      const bodyGeo = makeFusiformGeo(
        [
          [-0.64, 0.12],
          [-0.36, 0.28],
          [0.0, 0.31],
          [0.36, 0.34],
          [0.56, 0.26],
        ],
        16
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.72, -0.02, 0.95, 1.0, 1.0, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.62, 0.08, 0.24, 0.20, 0.46);
      // Neck ruff
      addPart(g, sharedCyl, furTemplate, 0, 0.92, 0.38, 0.18, 0.34, 0.18, 0.42, 0, 0);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.08, 0.48);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.25, 0.24, 0.28);
      addPart(headG, sharedCone, bellyTemplate, 0, -0.06, 0.30, 0.12, 0.34, 0.11, Math.PI * 0.5, 0, 0, 'Snout');
      addPart(headG, sharedSphere, accentTemplate, 0, -0.03, 0.46, 0.055, 0.045, 0.045, 0, 0, 0, 'Nose');
      addPart(headG, sharedCone, furTemplate, -0.14, 0.28, -0.02, 0.085, 0.28, 0.07, 0, 0, 0.16, 'EarL');
      addPart(headG, sharedCone, furTemplate, 0.14, 0.28, -0.02, 0.085, 0.28, 0.07, 0, 0, -0.16, 'EarR');
      g.add(headG);

      // Bushy black-tipped drooping coyote tail
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.72, -0.58);
      const tailCurve = makeTaperedTubeGeo([[0, 0, 0], [0, -0.14, -0.26], [0, -0.32, -0.46]], 0.11, 0.06, 12, 8);
      addPart(tailG, tailCurve, furTemplate, 0, 0, 0);
      addPart(tailG, sharedSphere, accentTemplate, 0, -0.34, -0.48, 0.08, 0.08, 0.12);
      g.add(tailG);

      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, -0.20, 0.62, 0.30, 0.28, 0.30, 0.075, 'LegFL');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, 0.20, 0.62, 0.30, 0.28, 0.30, 0.075, 'LegFR');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, -0.20, 0.62, -0.34, 0.28, 0.30, 0.08, 'LegBL');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, 0.20, 0.62, -0.34, 0.28, 0.30, 0.08, 'LegBR');
      break;
    }

    case 'roadrunner': {
      const bodyGeo = makeFusiformGeo(
        [
          [-0.48, 0.08],
          [-0.22, 0.22],
          [0.10, 0.26],
          [0.36, 0.18],
        ],
        16
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.72, -0.02, 0.92, 0.96, 1.0, -0.22, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.66, 0.08, 0.19, 0.18, 0.32);
      addPart(g, sharedCyl, furTemplate, 0, 0.98, 0.26, 0.085, 0.36, 0.085, 0.24, 0, 0);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.20, 0.34);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.20, 0.19, 0.24);
      // Curved sharp desert beak
      addPart(headG, sharedCone, accentTemplate, 0, -0.04, 0.30, 0.055, 0.34, 0.06, Math.PI * 0.54, 0, 0, 'Snout');
      // Swept-back shaggy crest feathers!
      for (let k = 0; k < 3; k++) {
        addPart(headG, sharedCone, accentTemplate, 0, 0.19 - k * 0.03, -0.08 - k * 0.06, 0.045, 0.22, 0.07, -0.65 - k * 0.15, 0, 0, `HeadAccent_Crest${k}`);
      }
      g.add(headG);

      // Long graduated upturned tail feathers
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.76, -0.44);
      const tailFea = makeFinGeo([[0, 0.04], [0.76, 0.10], [0.82, 0.0], [0.74, -0.08], [0, -0.04]], 0.025, 0.008);
      addPart(tailG, tailFea, accentTemplate, 0, 0, 0, 1, 1, 1, 0, Math.PI * 0.5, 0.35);
      g.add(tailG);

      // Folded layered wings
      addPart(g, sharedSphere, accentTemplate, -0.24, 0.76, -0.04, 0.07, 0.16, 0.36, -0.18, 0, 0.15, 'WingL');
      addPart(g, sharedSphere, accentTemplate, 0.24, 0.76, -0.04, 0.07, 0.16, 0.36, -0.18, 0, -0.15, 'WingR');

      // Long running legs with spread toes
      for (const sgn of [-1, 1]) {
        const legG = new THREE.Group();
        legG.name = sgn < 0 ? 'LegL' : 'LegR';
        legG.position.set(sgn * 0.13, 0.54, 0.02);
        addPart(legG, sharedCyl, accentTemplate, 0, -0.26, 0, 0.04, 0.54, 0.04);
        addPart(legG, sharedBox, accentTemplate, 0, -0.52, 0.08, 0.14, 0.035, 0.22);
        g.add(legG);
      }
      break;
    }

    case 'armadillo': {
      const armorMat = getDetailMat('armadillo_armor', (ctx, bctx, s) => {
        ctx.fillStyle = '#8f7b6d';
        ctx.fillRect(0, 0, s, s);
        for (let r = 0; r < 10; r++) {
          const y = (r / 10) * s;
          ctx.fillStyle = 'rgba(52, 40, 32, 0.55)';
          ctx.fillRect(0, y, s, 4);
          bctx.fillStyle = '#383838';
          bctx.fillRect(0, y, s, 4);
          for (let c = 0; c < 12; c++) {
            ctx.fillStyle = 'rgba(220, 200, 185, 0.26)';
            ctx.fillRect((c / 12) * s + 2, y + 6, s / 12 - 5, s / 10 - 9);
          }
        }
        return { roughness: 0.62, metalness: 0.05, bumpScale: 0.05 };
      });

      addPart(g, sharedSphere, armorMat, 0, 0.50, -0.04, 0.44, 0.34, 0.58, 0, 0, 0, 'Body');
      // Overlapping dorsal armor bands
      for (const bz of [-0.20, -0.07, 0.06, 0.19]) {
        addPart(g, new THREE.TorusGeometry(0.41, 0.048, 8, 18, Math.PI), accentTemplate, 0, 0.48, bz, 1.04, 0.88, 1);
      }

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.54, 0.52);
      addPart(headG, sharedSphere, armorMat, 0, 0.03, 0, 0.22, 0.20, 0.28);
      addPart(headG, sharedCone, bellyTemplate, 0, -0.04, 0.28, 0.10, 0.30, 0.10, Math.PI * 0.52, 0, 0, 'Snout');
      addPart(headG, sharedCone, accentTemplate, -0.14, 0.24, -0.04, 0.07, 0.24, 0.06, -0.15, 0, 0.22, 'EarL');
      addPart(headG, sharedCone, accentTemplate, 0.14, 0.24, -0.04, 0.07, 0.24, 0.06, -0.15, 0, -0.22, 'EarR');
      g.add(headG);

      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.36, -0.56);
      addPart(tailG, makeTaperedTubeGeo([[0, 0, 0], [0, -0.10, -0.28], [0, -0.16, -0.52]], 0.10, 0.03, 10, 8), armorMat, 0, 0, 0);
      g.add(tailG);

      addJointedQuadLeg(g, bellyTemplate, accentTemplate, accentTemplate, -0.24, 0.38, 0.24, 0.18, 0.18, 0.075, 'LegFL');
      addJointedQuadLeg(g, bellyTemplate, accentTemplate, accentTemplate, 0.24, 0.38, 0.24, 0.18, 0.18, 0.075, 'LegFR');
      addJointedQuadLeg(g, bellyTemplate, accentTemplate, accentTemplate, -0.24, 0.38, -0.26, 0.18, 0.18, 0.075, 'LegBL');
      addJointedQuadLeg(g, bellyTemplate, accentTemplate, accentTemplate, 0.24, 0.38, -0.26, 0.18, 0.18, 0.075, 'LegBR');
      break;
    }

    case 'tortoise': {
      const shellMat = getShellScuteMat('desert_tortoise_shell', '#8a734b', '#4d3e24', '#c9b07d');
      const skinMat = getSolidDetailMat('tortoise_skin', 0xa69268, 0.78);

      // High-domed scute-textured desert tortoise carapace
      addPart(g, sharedSphere, shellMat, 0, 0.52, -0.04, 0.54, 0.42, 0.62, 0, 0, 0, 'Body');
      addPart(g, sharedCyl, accentTemplate, 0, 0.34, -0.04, 0.56, 0.12, 0.64);
      addPart(g, sharedCyl, skinMat, 0, 0.48, 0.48, 0.12, 0.24, 0.12, Math.PI * 0.4, 0, 0);
      addPart(g, sharedSphere, skinMat, 0, 0.56, 0.64, 0.22, 0.21, 0.26, 0, 0, 0, 'Head');
      addPart(g, sharedCone, accentTemplate, 0, 0.34, -0.68, 0.07, 0.20, 0.07, -Math.PI * 0.5, 0, 0, 'Tail');

      addJointedQuadLeg(g, skinMat, skinMat, accentTemplate, -0.34, 0.36, 0.28, 0.17, 0.18, 0.10, 'LegFL');
      addJointedQuadLeg(g, skinMat, skinMat, accentTemplate, 0.34, 0.36, 0.28, 0.17, 0.18, 0.10, 'LegFR');
      addJointedQuadLeg(g, skinMat, skinMat, accentTemplate, -0.34, 0.36, -0.30, 0.17, 0.18, 0.10, 'LegBL');
      addJointedQuadLeg(g, skinMat, skinMat, accentTemplate, 0.34, 0.36, -0.30, 0.17, 0.18, 0.10, 'LegBR');
      break;
    }

    case 'jackrabbit': {
      addPart(g, sharedSphere, furTemplate, 0, 0.58, -0.04, 0.34, 0.34, 0.48, 0.12, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.52, 0.12, 0.24, 0.24, 0.28);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.96, 0.30);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.25, 0.23, 0.28);
      // Iconic extra-tall black-tipped jackrabbit ears!
      for (const sgn of [-1, 1]) {
        const earG = new THREE.Group();
        earG.name = sgn < 0 ? 'EarL' : 'EarR';
        earG.position.set(sgn * 0.12, 0.18, -0.04);
        earG.rotation.set(-0.14, 0, -sgn * 0.16);
        addPart(earG, sharedSphere, furTemplate, 0, 0.26, 0, 0.075, 0.34, 0.055);
        addPart(earG, sharedSphere, accentTemplate, 0, 0.54, 0, 0.055, 0.10, 0.045);
        headG.add(earG);
      }
      g.add(headG);

      addPart(g, sharedSphere, bellyTemplate, 0, 0.48, -0.52, 0.14, 0.14, 0.14, 0, 0, 0, 'Tail');
      addJointedQuadLeg(g, furTemplate, furTemplate, bellyTemplate, -0.18, 0.46, 0.22, 0.22, 0.22, 0.07, 'LegFL');
      addJointedQuadLeg(g, furTemplate, furTemplate, bellyTemplate, 0.18, 0.46, 0.22, 0.22, 0.22, 0.07, 'LegFR');
      addJointedQuadLeg(g, furTemplate, furTemplate, bellyTemplate, -0.22, 0.48, -0.24, 0.24, 0.24, 0.095, 'LegBL');
      addJointedQuadLeg(g, furTemplate, furTemplate, bellyTemplate, 0.22, 0.48, -0.24, 0.24, 0.24, 0.095, 'LegBR');
      break;
    }

    case 'camel': {
      addPart(g, sharedSphere, furTemplate, 0, 0.98, -0.06, 0.42, 0.38, 0.68, 0, 0, 0, 'Body');
      // Prominent rounded camel hump
      addPart(g, sharedSphere, furTemplate, 0, 1.38, -0.08, 0.30, 0.36, 0.38);
      // Graceful S-curved camel neck
      const neckGeo = makeTaperedTubeGeo([[0, 0.94, 0.48], [0, 1.06, 0.66], [0, 1.38, 0.72], [0, 1.56, 0.78]], 0.17, 0.13, 14, 10);
      addPart(g, neckGeo, furTemplate, 0, 0, 0);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.58, 0.80);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.23, 0.21, 0.30);
      addPart(headG, sharedSphere, bellyTemplate, 0, -0.06, 0.26, 0.15, 0.13, 0.20, 0, 0, 0, 'Snout');
      addPart(headG, sharedSphere, furTemplate, -0.16, 0.16, -0.06, 0.065, 0.09, 0.05, 0, 0, 0, 'EarL');
      addPart(headG, sharedSphere, furTemplate, 0.16, 0.16, -0.06, 0.065, 0.09, 0.05, 0, 0, 0, 'EarR');
      g.add(headG);

      addPart(g, sharedCyl, accentTemplate, 0, 0.82, -0.74, 0.045, 0.38, 0.045, 0.35, 0, 0, 'Tail');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, -0.25, 0.82, 0.34, 0.40, 0.42, 0.085, 'LegFL');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, 0.25, 0.82, 0.34, 0.40, 0.42, 0.085, 'LegFR');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, -0.25, 0.82, -0.40, 0.40, 0.42, 0.09, 'LegBL');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, 0.25, 0.82, -0.40, 0.40, 0.42, 0.09, 'LegBR');
      break;
    }

    case 'meerkat': {
      // Cute upright desert sentry meerkat with back stripes, tucked paws & tripod tail
      addPart(g, sharedSphere, furTemplate, 0, 0.58, 0, 0.25, 0.44, 0.24, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.56, 0.11, 0.18, 0.34, 0.17);
      // Subtle dark back stripes
      for (const sy of [0.44, 0.56, 0.68]) {
        addPart(g, sharedBox, accentTemplate, 0, sy, -0.20, 0.32, 0.045, 0.08);
      }
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.12, 0.06);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.23, 0.22, 0.24);
      addPart(headG, sharedCone, accentTemplate, 0, -0.05, 0.22, 0.08, 0.14, 0.08, Math.PI * 0.5, 0, 0, 'Snout');
      addPart(headG, sharedSphere, accentTemplate, -0.19, 0.10, -0.02, 0.065, 0.065, 0.04, 0, 0, 0, 'EarL');
      addPart(headG, sharedSphere, accentTemplate, 0.19, 0.10, -0.02, 0.065, 0.065, 0.04, 0, 0, 0, 'EarR');
      g.add(headG);

      // Tucked front paws
      addPart(g, sharedCyl, furTemplate, -0.16, 0.68, 0.18, 0.05, 0.22, 0.05, 0.7, 0, 0.3);
      addPart(g, sharedCyl, furTemplate, 0.16, 0.68, 0.18, 0.05, 0.22, 0.05, 0.7, 0, -0.3);
      // Tripod tail
      addPart(g, makeTaperedTubeGeo([[0, 0.30, -0.16], [0, 0.14, -0.34], [0, 0.06, -0.52]], 0.065, 0.03, 10, 8), accentTemplate, 0, 0, 0, 1, 1, 1, 0, 0, 0, 'Tail');
      addPart(g, sharedCyl, accentTemplate, -0.12, 0.16, 0.05, 0.06, 0.32, 0.06, 0, 0, 0, 'LegL');
      addPart(g, sharedCyl, accentTemplate, 0.12, 0.16, 0.05, 0.06, 0.32, 0.06, 0, 0, 0, 'LegR');
      break;
    }

    case 'vulture': {
      addPart(g, sharedSphere, furTemplate, 0, 0.76, -0.05, 0.36, 0.38, 0.46, -0.2, 0, 0, 'Body');
      // Fluffy pale neck ruff collar
      addPart(g, new THREE.TorusGeometry(0.24, 0.09, 8, 16), bellyTemplate, 0, 1.02, 0.14, 1, 1, 1, Math.PI * 0.45, 0, 0);
      addPart(g, sharedCyl, accentTemplate, 0, 1.16, 0.20, 0.09, 0.24, 0.09, 0.25, 0, 0);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.30, 0.28);
      addPart(headG, sharedSphere, accentTemplate, 0, 0, 0, 0.21, 0.20, 0.25);
      // Hooked raptorial beak
      addPart(headG, sharedCone, bellyTemplate, 0, -0.06, 0.26, 0.085, 0.26, 0.09, Math.PI * 0.58, 0, 0, 'Snout');
      g.add(headG);

      // Broad layered wings
      const wingGeo = makeFinGeo([[0, 0.18], [0.22, 0.06], [0.16, -0.34], [-0.04, -0.28]], 0.07, 0.02);
      addPart(g, wingGeo, furTemplate, -0.36, 0.80, -0.04, 1, 1, 1, 0.18, Math.PI * 0.5, 0.22, 'WingL');
      addPart(g, wingGeo, furTemplate, 0.36, 0.80, -0.04, 1, 1, 1, 0.18, -Math.PI * 0.5, -0.22, 'WingR');
      addPart(g, sharedBox, furTemplate, 0, 0.60, -0.58, 0.32, 0.06, 0.38, -0.25, 0, 0, 'Tail');
      addPart(g, sharedCyl, accentTemplate, -0.15, 0.24, 0.02, 0.055, 0.46, 0.055, 0, 0, 0, 'LegL');
      addPart(g, sharedCyl, accentTemplate, 0.15, 0.24, 0.02, 0.055, 0.46, 0.055, 0, 0, 0, 'LegR');
      break;
    }

    // ===================== ARCTIC TUNDRA (HEAVILY UPGRADED!) =====================
    case 'polar_bear': {
      const bodyGeo = makeFusiformGeo(
        [
          [-0.72, 0.18],
          [-0.42, 0.44],
          [0.0, 0.50],
          [0.42, 0.48],
          [0.64, 0.36],
        ],
        18
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.86, -0.04, 1.0, 0.96, 1.0, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.74, 0.06, 0.38, 0.32, 0.54);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.20, 0.54);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.34, 0.32, 0.36);
      addPart(headG, sharedSphere, bellyTemplate, 0, -0.07, 0.32, 0.16, 0.14, 0.20, 0, 0, 0, 'Snout');
      addPart(headG, sharedSphere, getSolidDetailMat('polar_nose', 0x1b1e24, 0.25), 0, -0.01, 0.48, 0.07, 0.055, 0.055, 0, 0, 0, 'Nose');
      addPart(headG, sharedSphere, furTemplate, -0.22, 0.26, -0.06, 0.10, 0.10, 0.07, 0, 0, 0, 'EarL');
      addPart(headG, sharedSphere, furTemplate, 0.22, 0.26, -0.06, 0.10, 0.10, 0.07, 0, 0, 0, 'EarR');
      g.add(headG);

      addPart(g, sharedSphere, furTemplate, 0, 0.84, -0.74, 0.13, 0.13, 0.13, 0, 0, 0, 'Tail');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, -0.32, 0.68, 0.34, 0.32, 0.34, 0.13, 'LegFL');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, 0.32, 0.68, 0.34, 0.32, 0.34, 0.13, 'LegFR');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, -0.32, 0.68, -0.36, 0.32, 0.34, 0.135, 'LegBL');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, 0.32, 0.68, -0.36, 0.32, 0.34, 0.135, 'LegBR');
      break;
    }

    case 'arctic_fox': {
      const bodyGeo = makeFusiformGeo(
        [
          [-0.56, 0.12],
          [-0.28, 0.28],
          [0.06, 0.32],
          [0.36, 0.30],
          [0.52, 0.22],
        ],
        16
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.66, -0.02, 1.0, 0.95, 1.0, 0, 0, 0, 'Body');
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.98, 0.42);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.26, 0.24, 0.28);
      addPart(headG, sharedCone, bellyTemplate, 0, -0.05, 0.26, 0.11, 0.26, 0.11, Math.PI * 0.5, 0, 0, 'Snout');
      addPart(headG, sharedSphere, getSolidDetailMat('fox_nose', 0x222630, 0.3), 0, -0.03, 0.39, 0.048, 0.04, 0.04, 0, 0, 0, 'Nose');
      addPart(headG, sharedCone, furTemplate, -0.14, 0.24, -0.02, 0.085, 0.22, 0.07, 0, 0, 0.18, 'EarL');
      addPart(headG, sharedCone, furTemplate, 0.14, 0.24, -0.02, 0.085, 0.22, 0.07, 0, 0, -0.18, 'EarR');
      g.add(headG);

      // Huge fluffy winter tail
      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.66, -0.54);
      addPart(tailG, makeTaperedTubeGeo([[0, 0, 0], [0, 0.10, -0.26], [0, 0.18, -0.54]], 0.16, 0.08, 12, 10), bellyTemplate, 0, 0, 0);
      g.add(tailG);

      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, -0.19, 0.54, 0.26, 0.24, 0.26, 0.07, 'LegFL');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, 0.19, 0.54, 0.26, 0.24, 0.26, 0.07, 'LegFR');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, -0.19, 0.54, -0.30, 0.24, 0.26, 0.075, 'LegBL');
      addJointedQuadLeg(g, furTemplate, bellyTemplate, accentTemplate, 0.19, 0.54, -0.30, 0.24, 0.26, 0.075, 'LegBR');
      break;
    }

    case 'penguin': {
      // Sleek Emperor penguin with hydrodynamic body, crisp white belly, golden ear patches & curved flippers
      const bodyGeo = new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.01, 0.08),
          new THREE.Vector2(0.28, 0.18),
          new THREE.Vector2(0.36, 0.44),
          new THREE.Vector2(0.34, 0.72),
          new THREE.Vector2(0.24, 0.98),
          new THREE.Vector2(0.18, 1.08),
        ],
        18
      );
      addPart(g, bodyGeo, furTemplate, 0, 0, 0, 1.0, 1.0, 0.92, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.56, 0.15, 0.27, 0.44, 0.24);
      // Warm golden Emperor neck patch
      const goldMat = getSolidDetailMat('penguin_gold', 0xffb833, 0.5);
      addPart(g, sharedSphere, goldMat, 0, 0.96, 0.14, 0.20, 0.10, 0.16);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.18, 0.04);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.25, 0.24, 0.26);
      addPart(headG, sharedCone, accentTemplate, 0, -0.05, 0.30, 0.075, 0.26, 0.08, Math.PI * 0.52, 0, 0, 'Snout');
      g.add(headG);

      const flipGeo = makeFinGeo([[0, 0.16], [0.12, -0.06], [0.06, -0.38], [-0.06, -0.26]], 0.045, 0.015);
      addPart(g, flipGeo, furTemplate, -0.34, 0.74, 0.02, 1, 1, 1, 0, Math.PI * 0.5, 0.26, 'WingL');
      addPart(g, flipGeo, furTemplate, 0.34, 0.74, 0.02, 1, 1, 1, 0, -Math.PI * 0.5, -0.26, 'WingR');

      // Webbed orange feet
      const footGeo = makeFinGeo([[0, 0], [0.12, 0.24], [0, 0.28], [-0.12, 0.24]], 0.05, 0.015);
      addPart(g, footGeo, accentTemplate, -0.14, 0.05, 0.02, 1, 1, 1, Math.PI * 0.5, 0, 0, 'LegL');
      addPart(g, footGeo, accentTemplate, 0.14, 0.05, 0.02, 1, 1, 1, Math.PI * 0.5, 0, 0, 'LegR');
      break;
    }

    case 'walrus': {
      const bodyGeo = makeFusiformGeo(
        [
          [-0.82, 0.14],
          [-0.50, 0.34],
          [-0.10, 0.50],
          [0.32, 0.48],
          [0.60, 0.36],
        ],
        18
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.56, -0.04, 1.05, 0.90, 1.0, -0.08, 0, 0, 'Body');

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.00, 0.48);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.34, 0.32, 0.34);
      // Iconic puffy whiskered mystacial muzzle pads
      addPart(headG, sharedSphere, bellyTemplate, -0.10, -0.12, 0.26, 0.15, 0.13, 0.14, 0, 0, 0, 'Snout');
      addPart(headG, sharedSphere, bellyTemplate, 0.10, -0.12, 0.26, 0.15, 0.13, 0.14);
      // Curved twin ivory tusks!
      const tuskMat = getSolidDetailMat('walrus_ivory', 0xfaf6e8, 0.28);
      const tuskGeo = makeTaperedTubeGeo([[0, 0, 0], [0, -0.20, 0.04], [0, -0.40, 0.01]], 0.048, 0.014, 10, 8);
      addPart(headG, tuskGeo, tuskMat, -0.11, -0.14, 0.30, 1, 1, 1, 0, 0, 0, 'HeadAccent_TuskL');
      addPart(headG, tuskGeo, tuskMat, 0.11, -0.14, 0.30, 1, 1, 1, 0, 0, 0, 'HeadAccent_TuskR');
      g.add(headG);

      const flipGeo = makeFinGeo([[0, 0.06], [0.36, 0.02], [0.42, -0.14], [0.10, -0.16]], 0.05, 0.018);
      addPart(g, flipGeo, furTemplate, -0.42, 0.24, 0.24, 1, 1, 1, Math.PI * 0.45, 0, Math.PI - 0.22, 'LegL');
      addPart(g, flipGeo, furTemplate, 0.42, 0.24, 0.24, 1, 1, 1, Math.PI * 0.45, 0, 0.22, 'LegR');
      addPart(g, sharedBox, furTemplate, 0, 0.32, -0.82, 0.44, 0.10, 0.26, 0, 0, 0, 'Tail');
      break;
    }

    case 'snowy_owl': {
      const owlMat = getSnowyOwlMat();
      addPart(g, sharedSphere, owlMat, 0, 0.66, 0, 0.36, 0.46, 0.36, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.64, 0.15, 0.27, 0.36, 0.22);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.16, 0.04);
      addPart(headG, sharedSphere, owlMat, 0, 0, 0, 0.32, 0.29, 0.30);
      addPart(headG, sharedCone, accentTemplate, 0, -0.06, 0.30, 0.065, 0.15, 0.065, Math.PI * 0.56, 0, 0, 'Snout');
      g.add(headG);

      const wingGeo = makeFinGeo([[0, 0.18], [0.18, 0.02], [0.12, -0.34], [-0.06, -0.26]], 0.07, 0.02);
      addPart(g, wingGeo, owlMat, -0.36, 0.72, -0.02, 1, 1, 1, 0, Math.PI * 0.5, 0.18, 'WingL');
      addPart(g, wingGeo, owlMat, 0.36, 0.72, -0.02, 1, 1, 1, 0, -Math.PI * 0.5, -0.18, 'WingR');
      addPart(g, sharedCyl, bellyTemplate, -0.13, 0.16, 0.04, 0.065, 0.32, 0.065, 0, 0, 0, 'LegL');
      addPart(g, sharedCyl, bellyTemplate, 0.13, 0.16, 0.04, 0.065, 0.32, 0.065, 0, 0, 0, 'LegR');
      break;
    }

    case 'caribou': {
      addPart(g, sharedSphere, furTemplate, 0, 0.96, -0.06, 0.38, 0.36, 0.66, 0, 0, 0, 'Body');
      // Thick white winter neck mane
      addPart(g, sharedSphere, bellyTemplate, 0, 1.14, 0.40, 0.27, 0.32, 0.28);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.46, 0.58);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.23, 0.22, 0.32);
      addPart(headG, sharedSphere, bellyTemplate, 0, -0.06, 0.26, 0.13, 0.11, 0.18, 0, 0, 0, 'Snout');

      // Multi-branched sweeping caribou antlers!
      for (const sgn of [-1, 1]) {
        const antG = new THREE.Group();
        antG.name = sgn < 0 ? 'AntlerL' : 'AntlerR';
        antG.position.set(sgn * 0.12, 0.18, -0.06);
        const mainBeam = makeTaperedTubeGeo(
          [
            [0, 0, 0],
            [sgn * 0.20, 0.24, -0.14],
            [sgn * 0.34, 0.52, -0.06],
            [sgn * 0.28, 0.68, 0.16],
          ],
          0.04,
          0.016,
          12,
          7
        );
        addPart(antG, mainBeam, accentTemplate, 0, 0, 0);
        // Brow tine & upper forks
        addPart(antG, sharedCone, accentTemplate, sgn * 0.12, 0.18, 0.14, 0.025, 0.24, 0.025, 0.85, 0, -sgn * 0.2);
        addPart(antG, sharedCone, accentTemplate, sgn * 0.32, 0.60, -0.04, 0.022, 0.22, 0.022, -0.2, 0, -sgn * 0.35);
        headG.add(antG);
      }
      g.add(headG);

      addPart(g, sharedSphere, bellyTemplate, 0, 0.98, -0.74, 0.12, 0.14, 0.14, 0, 0, 0, 'Tail');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, -0.23, 0.80, 0.34, 0.38, 0.40, 0.075, 'LegFL');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, 0.23, 0.80, 0.34, 0.38, 0.40, 0.075, 'LegFR');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, -0.23, 0.80, -0.38, 0.38, 0.40, 0.08, 'LegBL');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, 0.23, 0.80, -0.38, 0.38, 0.40, 0.08, 'LegBR');
      break;
    }

    case 'musk_ox': {
      // Shaggy heavy arctic ox with shoulder hump, draped skirt coat & sweeping bossed horns!
      addPart(g, sharedSphere, furTemplate, 0, 0.82, -0.04, 0.54, 0.48, 0.72, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, furTemplate, 0, 1.06, 0.24, 0.42, 0.36, 0.38); // heavy shoulder hump
      addPart(g, sharedCyl, bellyTemplate, 0, 0.54, -0.04, 0.52, 0.34, 0.68); // shaggy lower fleece skirt

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.04, 0.56);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.34, 0.34, 0.36);
      // Sweeping down-and-up curved musk ox horns from a thick horn boss!
      for (const sgn of [-1, 1]) {
        const hornGeo = makeTaperedTubeGeo(
          [
            [sgn * 0.06, 0.28, 0.02],
            [sgn * 0.32, 0.22, 0.04],
            [sgn * 0.46, 0.04, 0.10],
            [sgn * 0.48, 0.18, 0.22],
          ],
          0.075,
          0.02,
          12,
          8
        );
        addPart(headG, hornGeo, accentTemplate, 0, 0, 0, 1, 1, 1, 0, 0, 0, `HeadAccent_Horn${sgn > 0 ? 'R' : 'L'}`);
      }
      g.add(headG);

      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, -0.32, 0.58, 0.32, 0.28, 0.28, 0.115, 'LegFL');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, 0.32, 0.58, 0.32, 0.28, 0.28, 0.115, 'LegFR');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, -0.32, 0.58, -0.36, 0.28, 0.28, 0.115, 'LegBL');
      addJointedQuadLeg(g, furTemplate, furTemplate, accentTemplate, 0.32, 0.58, -0.36, 0.28, 0.28, 0.115, 'LegBR');
      break;
    }

    case 'narwhal': {
      const bodyGeo = makeFusiformGeo(
        [
          [-0.86, 0.08],
          [-0.56, 0.22],
          [-0.16, 0.38],
          [0.24, 0.42],
          [0.58, 0.36],
          [0.78, 0.24],
        ],
        20
      );
      addPart(g, bodyGeo, furTemplate, 0, 0.84, 0, 1.0, 0.94, 1.0, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.70, 0.06, 0.32, 0.20, 0.56);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.88, 0.58);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.32, 0.30, 0.32);
      // Long golden-ivory spiral unicorn tusk!
      const tuskMat = getSolidDetailMat('narwhal_tusk', 0xfff1c2, 0.28, 0.12);
      addPart(headG, sharedCone, tuskMat, 0, 0.04, 0.76, 0.052, 1.05, 0.052, Math.PI * 0.5, 0, 0, 'Snout');
      g.add(headG);

      const flipGeo = makeFinGeo([[0, 0.06], [0.28, 0.04], [0.34, -0.10], [0.06, -0.10]], 0.036, 0.012);
      addPart(g, flipGeo, furTemplate, -0.34, 0.72, 0.16, 1, 1, 1, 0.2, Math.PI + 0.3, -0.2, 'WingL');
      addPart(g, flipGeo, furTemplate, 0.34, 0.72, 0.16, 1, 1, 1, 0.2, -0.3, 0.2, 'WingR');

      const tailG = new THREE.Group();
      tailG.name = 'Tail';
      tailG.position.set(0, 0.84, -0.82);
      const flukeGeo = makeFinGeo(
        [
          [0, 0.08],
          [0.44, -0.10],
          [0.48, -0.24],
          [0.06, -0.12],
          [0, -0.06],
          [-0.06, -0.12],
          [-0.48, -0.24],
          [-0.44, -0.10],
        ],
        0.036,
        0.012
      );
      addPart(tailG, flukeGeo, furTemplate, 0, 0, 0, 1, 1, 1, Math.PI * 0.5, 0, 0);
      g.add(tailG);
      break;
    }

    case 'arctic_hare': {
      addPart(g, sharedSphere, furTemplate, 0, 0.56, -0.04, 0.38, 0.38, 0.48, 0.1, 0, 0, 'Body');
      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 0.96, 0.28);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.27, 0.26, 0.28);
      for (const sgn of [-1, 1]) {
        const earG = new THREE.Group();
        earG.name = sgn < 0 ? 'EarL' : 'EarR';
        earG.position.set(sgn * 0.12, 0.18, -0.04);
        earG.rotation.set(-0.1, 0, -sgn * 0.14);
        addPart(earG, sharedSphere, furTemplate, 0, 0.22, 0, 0.075, 0.28, 0.055);
        addPart(earG, sharedSphere, accentTemplate, 0, 0.46, 0, 0.055, 0.09, 0.045);
        headG.add(earG);
      }
      g.add(headG);

      addPart(g, sharedSphere, bellyTemplate, 0, 0.46, -0.52, 0.16, 0.16, 0.16, 0, 0, 0, 'Tail');
      addJointedQuadLeg(g, furTemplate, furTemplate, bellyTemplate, -0.19, 0.44, 0.18, 0.21, 0.21, 0.075, 'LegFL');
      addJointedQuadLeg(g, furTemplate, furTemplate, bellyTemplate, 0.19, 0.44, 0.18, 0.21, 0.21, 0.075, 'LegFR');
      addJointedQuadLeg(g, furTemplate, furTemplate, bellyTemplate, -0.22, 0.46, -0.22, 0.22, 0.22, 0.095, 'LegBL');
      addJointedQuadLeg(g, furTemplate, furTemplate, bellyTemplate, 0.22, 0.46, -0.22, 0.22, 0.22, 0.095, 'LegBR');
      break;
    }

    case 'puffin':
    default: {
      // Sleek Atlantic Puffin with iconic striped orange-yellow-blue parrot beak & bright webbed feet!
      addPart(g, sharedSphere, furTemplate, 0, 0.62, 0, 0.31, 0.44, 0.34, 0, 0, 0, 'Body');
      addPart(g, sharedSphere, bellyTemplate, 0, 0.58, 0.14, 0.24, 0.36, 0.23);

      const headG = new THREE.Group();
      headG.name = 'Head';
      headG.position.set(0, 1.08, 0.06);
      addPart(headG, sharedSphere, furTemplate, 0, 0, 0, 0.25, 0.24, 0.26);
      // White cheek discs
      addPart(headG, sharedSphere, bellyTemplate, -0.12, -0.02, 0.14, 0.14, 0.14, 0.10);
      addPart(headG, sharedSphere, bellyTemplate, 0.12, -0.02, 0.14, 0.14, 0.14, 0.10);
      // Tall striped triangular puffin beak
      const beakGeo = makeFinGeo([[0, 0.12], [0.28, 0.02], [0.24, -0.08], [0, -0.10]], 0.12, 0.02);
      addPart(headG, beakGeo, accentTemplate, 0, -0.03, 0.24, 1, 1, 1, 0, -Math.PI * 0.5, 0, 'Snout');
      g.add(headG);

      const wingGeo = makeFinGeo([[0, 0.14], [0.14, 0.0], [0.06, -0.32], [-0.06, -0.22]], 0.045, 0.015);
      addPart(g, wingGeo, furTemplate, -0.31, 0.68, 0.0, 1, 1, 1, 0, Math.PI * 0.5, 0.22, 'WingL');
      addPart(g, wingGeo, furTemplate, 0.31, 0.68, 0.0, 1, 1, 1, 0, -Math.PI * 0.5, -0.22, 'WingR');

      const footGeo = makeFinGeo([[0, 0], [0.10, 0.20], [0, 0.24], [-0.10, 0.20]], 0.045, 0.012);
      addPart(g, footGeo, accentTemplate, -0.12, 0.05, 0.02, 1, 1, 1, Math.PI * 0.5, 0, 0, 'LegL');
      addPart(g, footGeo, accentTemplate, 0.12, 0.05, 0.02, 1, 1, 1, Math.PI * 0.5, 0, 0, 'LegR');
      break;
    }
  }

  return g;
}
