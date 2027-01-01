import * as THREE from 'three';
import type { AmmoId, BiomeId } from './types';

const ammoTexCache = new Map<AmmoId, THREE.CanvasTexture>();
const ammoBumpCache = new Map<AmmoId, THREE.CanvasTexture>();
const ammoMatCache = new Map<AmmoId, THREE.MeshStandardMaterial>();
const biomeGroundTexCache = new Map<BiomeId, THREE.CanvasTexture>();

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeAmmoTextures(id: AmmoId): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (ammoTexCache.has(id) && ammoBumpCache.has(id)) {
    return { map: ammoTexCache.get(id)!, bump: ammoBumpCache.get(id)! };
  }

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

  const rand = seededRand(id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17));

  if (id === 'strawberry') {
    // Rich ruby-red gradient from lighter shoulder to deep crimson tip
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#ff4d5a');
    grad.addColorStop(0.28, '#e81c34');
    grad.addColorStop(0.82, '#c7122a');
    grad.addColorStop(1, '#9e0b1f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle skin sheen mottling
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 130, 140, 0.14)' : 'rgba(120, 8, 22, 0.14)';
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, 6 + rand() * 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Recessed dimples + golden achenes (seeds) in staggered botanical grid
    const rows = 9;
    const cols = 11;
    for (let r = 1; r < rows; r++) {
      const y = (r / rows) * size;
      const offset = (r % 2) * (size / cols) * 0.5;
      for (let col = 0; col < cols; col++) {
        const x = ((col / cols) * size + offset + (rand() - 0.5) * 4 + size) % size;
        // Dark recessed dimple halo
        ctx.fillStyle = 'rgba(115, 8, 24, 0.65)';
        ctx.beginPath();
        ctx.ellipse(x, y + 1.5, 5.2, 6.4, 0, 0, Math.PI * 2);
        ctx.fill();
        // Glossy rim highlight on lower dimple edge
        ctx.fillStyle = 'rgba(255, 170, 175, 0.35)';
        ctx.beginPath();
        ctx.ellipse(x, y + 4.5, 3.6, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();
        // Crisp golden seed
        ctx.fillStyle = '#ffe17d';
        ctx.beginPath();
        ctx.ellipse(x, y, 2.3, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#c48a1d';
        ctx.beginPath();
        ctx.ellipse(x + 0.6, y + 0.8, 1.0, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Bump map dimple + raised seed center
        bctx.fillStyle = '#383838';
        bctx.beginPath();
        bctx.ellipse(x, y, 5.4, 6.6, 0, 0, Math.PI * 2);
        bctx.fill();
        bctx.fillStyle = '#e8e8e8';
        bctx.beginPath();
        bctx.ellipse(x, y, 2.2, 3.5, 0, 0, Math.PI * 2);
        bctx.fill();
      }
    }
  } else if (id === 'blueberry') {
    // Deep indigo-violet skin with pale dusty waxy bloom clouds
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#3a56b8');
    grad.addColorStop(0.5, '#25398c');
    grad.addColorStop(1, '#1a2766');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Dusty pale-blue waxy bloom patches
    for (let i = 0; i < 65; i++) {
      const bx = rand() * size;
      const by = rand() * size;
      const br = 12 + rand() * 34;
      const rg = ctx.createRadialGradient(bx, by, 2, bx, by, br);
      rg.addColorStop(0, 'rgba(175, 210, 255, 0.28)');
      rg.addColorStop(1, 'rgba(120, 160, 235, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine skin micro-specks
    for (let i = 0; i < 240; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(205, 228, 255, 0.25)' : 'rgba(18, 24, 64, 0.25)';
      ctx.fillRect(x, y, 2, 2);
      bctx.fillStyle = rand() > 0.5 ? '#969696' : '#6c6c6c';
      bctx.fillRect(x, y, 2, 2);
    }
  } else if (id === 'tangerine') {
    // Vibrant orange citrus peel with dense dimpled oil pores
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#ffa326');
    grad.addColorStop(0.5, '#ff7d14');
    grad.addColorStop(1, '#db5c08');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle vertical citrus segment shading
    for (let s = 0; s < 10; s++) {
      const sx = (s / 10) * size;
      ctx.fillStyle = 'rgba(180, 62, 0, 0.08)';
      ctx.fillRect(sx, 0, 4, size);
    }

    // Dense citrus peel pores (dimples + bright specular edges)
    for (let i = 0; i < 520; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.6 + rand() * 2.4;
      ctx.fillStyle = 'rgba(190, 68, 4, 0.42)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 210, 120, 0.32)';
      ctx.beginPath();
      ctx.arc(x - 0.8, y - 0.8, r * 0.55, 0, Math.PI * 2);
      ctx.fill();

      bctx.fillStyle = '#484848';
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
  } else if (id === 'sand') {
    ctx.fillStyle = '#e2ba74';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const palette = ['#f5dca4', '#c9974e', '#edd092', '#b07b38', '#fff0c8'];
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      const s = 1.5 + rand() * 3.0;
      ctx.fillRect(x, y, s, s);
      bctx.fillStyle = rand() > 0.5 ? '#c4c4c4' : '#525252';
      bctx.fillRect(x, y, s, s);
    }
  } else if (id === 'cactus_flower') {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#ff85c0');
    grad.addColorStop(0.5, '#ff3388');
    grad.addColorStop(1, '#c4125a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Delicate petal veins
    ctx.strokeStyle = 'rgba(255, 210, 232, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const x = (i / 24) * size;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + (rand() - 0.5) * 14, size * 0.5, x, size);
      ctx.stroke();
      bctx.strokeStyle = '#b8b8b8';
      bctx.beginPath();
      bctx.moveTo(x, 0);
      bctx.lineTo(x, size);
      bctx.stroke();
    }
  } else if (id === 'desert_rock') {
    // Striated red-rock canyon sandstone
    ctx.fillStyle = '#b8683f';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 6) {
      const cols = ['#c97848', '#a35430', '#d99362', '#8c4223', '#bf6e43'];
      ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
      ctx.fillRect(0, y, size, 4 + rand() * 8);
      bctx.fillStyle = rand() > 0.5 ? '#a8a8a8' : '#585858';
      bctx.fillRect(0, y, size, 4 + rand() * 6);
    }
    for (let i = 0; i < 380; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 220, 180, 0.22)' : 'rgba(60, 24, 10, 0.28)';
      ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 5, 2 + rand() * 4);
    }
  } else if (id === 'seaweed') {
    // Ribbed emerald kelp fronds
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#1e8c54');
    grad.addColorStop(0.5, '#2cb86e');
    grad.addColorStop(1, '#14663c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 18; i++) {
      const y = (i / 18) * size;
      ctx.strokeStyle = 'rgba(120, 255, 175, 0.32)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.33, y + 12, size * 0.66, y - 12, size, y);
      ctx.stroke();
      bctx.strokeStyle = '#c8c8c8';
      bctx.lineWidth = 3;
      bctx.beginPath();
      bctx.moveTo(0, y);
      bctx.lineTo(size, y);
      bctx.stroke();
    }
  } else if (id === 'shell') {
    // Pearlescent fluted scallop shell
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#fff5ed');
    grad.addColorStop(0.45, '#ffc4b8');
    grad.addColorStop(1, '#e88b7d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 14; i++) {
      const x = (i / 14) * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.34)' : 'rgba(195,95,82,0.22)';
      ctx.fillRect(x, 0, size / 28, size);
      bctx.fillStyle = i % 2 === 0 ? '#dadada' : '#4a4a4a';
      bctx.fillRect(x, 0, size / 14, size);
    }
  } else if (id === 'ocean_rock') {
    ctx.fillStyle = '#4e6b80';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 360; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 2 + rand() * 8;
      ctx.fillStyle =
        rand() > 0.72
          ? 'rgba(54, 148, 108, 0.35)' // algae
          : rand() > 0.4
            ? 'rgba(175, 205, 224, 0.25)' // barnacle speck
            : 'rgba(28, 42, 54, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = rand() > 0.5 ? '#b4b4b4' : '#4e4e4e';
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
  } else if (id === 'snow') {
    ctx.fillStyle = '#eef8ff';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 320; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 2 + rand() * 9;
      ctx.fillStyle = rand() > 0.4 ? 'rgba(255, 255, 255, 0.65)' : 'rgba(166, 214, 245, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = rand() > 0.5 ? '#b0b0b0' : '#646464';
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
  } else if (id === 'ice') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#c8f8ff');
    grad.addColorStop(0.5, '#62dcff');
    grad.addColorStop(1, '#2ea4db');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Crisp crystal fracture lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const x1 = rand() * size;
      const y1 = rand() * size;
      const x2 = x1 + (rand() - 0.5) * 90;
      const y2 = y1 + (rand() - 0.5) * 90;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      bctx.strokeStyle = '#ececec';
      bctx.beginPath();
      bctx.moveTo(x1, y1);
      bctx.lineTo(x2, y2);
      bctx.stroke();
    }
  } else {
    // tundra_rock: frost-dusted granite
    ctx.fillStyle = '#6c7c8c';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 2 + rand() * 7;
      ctx.fillStyle =
        rand() > 0.65
          ? 'rgba(235, 248, 255, 0.48)' // frost snow dusting
          : rand() > 0.35
            ? 'rgba(72, 84, 98, 0.45)'
            : 'rgba(130, 148, 166, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      bctx.fillStyle = rand() > 0.5 ? '#c0c0c0' : '#4a4a4a';
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;

  ammoTexCache.set(id, map);
  ammoBumpCache.set(id, bump);
  return { map, bump };
}

export function getAmmoMaterial(id: AmmoId): THREE.MeshStandardMaterial {
  if (ammoMatCache.has(id)) return ammoMatCache.get(id)!;
  const { map, bump } = makeAmmoTextures(id);
  const isGlossy = id === 'strawberry' || id === 'tangerine' || id === 'ice' || id === 'shell';
  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap: bump,
    bumpScale: id === 'sand' || id.endsWith('_rock') ? 0.045 : 0.028,
    roughness: id === 'ice' ? 0.14 : isGlossy ? 0.32 : 0.72,
    metalness: id === 'ice' || id === 'shell' ? 0.14 : 0.02,
    transparent: id === 'ice',
    opacity: id === 'ice' ? 0.88 : 1.0,
  });
  ammoMatCache.set(id, mat);
  return mat;
}

const leafGreenMat = new THREE.MeshStandardMaterial({
  color: 0x38a832,
  roughness: 0.55,
  side: THREE.DoubleSide,
});
const stemDarkMat = new THREE.MeshStandardMaterial({ color: 0x2d6b22, roughness: 0.65 });
const crownBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e2c6b, roughness: 0.75 });
const pollenYellowMat = new THREE.MeshStandardMaterial({
  color: 0xffdc38,
  emissive: 0xffa800,
  emissiveIntensity: 0.25,
  roughness: 0.45,
});

// Cached unit-scale geometries (~0.24m radius) so cloning is super lightweight
function makeStrawberryBodyGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.22, 16, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Taper bottom to heart-like point, plump upper shoulder
    const t = (y + 0.22) / 0.44; // 0 at bottom, 1 at top
    const radialScale = 0.28 + Math.sin(Math.pow(t, 0.72) * Math.PI * 0.85) * 0.86;
    pos.setXYZ(i, x * radialScale, y * 1.18, z * radialScale);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeRockGeo(seed: number, radius = 0.24): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const rand = seededRand(seed);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const vMap = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    let mult = vMap.get(key);
    if (mult === undefined) {
      mult = 0.82 + rand() * 0.34;
      vMap.set(key, mult);
    }
    pos.setXYZ(i, x * mult, y * mult * 0.88, z * mult);
  }
  geo.computeVertexNormals();
  return geo;
}

const strawberryGeo = makeStrawberryBodyGeo();
const blueberryGeo = new THREE.SphereGeometry(0.19, 14, 10);
const tangerineGeo = new THREE.SphereGeometry(0.26, 16, 12);
const sandGeo = makeRockGeo(901, 0.21);
const desertRockGeo = makeRockGeo(104, 0.28);
const oceanRockGeo = makeRockGeo(209, 0.28);
const tundraRockGeo = makeRockGeo(311, 0.28);
const snowballGeo = makeRockGeo(415, 0.21);

/**
 * Builds a rich, sculpted, textured 3D ammo mesh group (~0.22–0.28m radius)
 * suitable for the blaster hopper, reload bushes/nodes, and flying projectiles.
 */
export function createDetailedAmmoMesh(id: AmmoId, scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const mat = getAmmoMaterial(id);

  if (id === 'strawberry') {
    const body = new THREE.Mesh(strawberryGeo, mat);
    body.name = 'AmmoCore';
    g.add(body);
    // 5-leaf green calyx cap + tiny stem
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.16, 4), leafGreenMat);
      leaf.position.set(Math.cos(ang) * 0.085, 0.22, Math.sin(ang) * 0.085);
      leaf.rotation.z = -Math.cos(ang) * 1.18;
      leaf.rotation.x = Math.sin(ang) * 1.18;
      g.add(leaf);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.09, 5), stemDarkMat);
    stem.position.y = 0.28;
    g.add(stem);
  } else if (id === 'blueberry') {
    const body = new THREE.Mesh(blueberryGeo, mat);
    body.name = 'AmmoCore';
    body.scale.set(1.06, 0.88, 1.06);
    g.add(body);
    // 5-point crown calyx on top
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.055, 4), crownBlueMat);
      tip.position.set(Math.cos(ang) * 0.048, 0.165, Math.sin(ang) * 0.048);
      tip.rotation.z = -Math.cos(ang) * 0.35;
      tip.rotation.x = Math.sin(ang) * 0.35;
      g.add(tip);
    }
  } else if (id === 'tangerine') {
    const body = new THREE.Mesh(tangerineGeo, mat);
    body.name = 'AmmoCore';
    body.scale.set(1.08, 0.84, 1.08);
    g.add(body);
    // Green stem button + bright citrus leaf
    const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.05, 6), stemDarkMat);
    nub.position.y = 0.22;
    g.add(nub);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), leafGreenMat);
    leaf.scale.set(1.5, 0.22, 0.72);
    leaf.position.set(0.11, 0.24, 0.02);
    leaf.rotation.z = 0.35;
    g.add(leaf);
  } else if (id === 'sand') {
    const body = new THREE.Mesh(sandGeo, mat);
    body.name = 'AmmoCore';
    g.add(body);
    // Extra sand clod nubs
    const nub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), mat);
    nub.position.set(0.11, -0.04, 0.08);
    g.add(nub);
  } else if (id === 'cactus_flower') {
    // Green bud base + radiating layered petals + golden stamen center
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.11, 7), leafGreenMat);
    base.position.y = -0.09;
    g.add(base);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat);
      petal.name = i === 0 ? 'AmmoCore' : 'Petal';
      petal.scale.set(0.65, 0.34, 1.35);
      petal.position.set(Math.sin(ang) * 0.14, 0.02 + (i % 2) * 0.035, Math.cos(ang) * 0.14);
      petal.rotation.y = ang;
      petal.rotation.x = -0.35;
      g.add(petal);
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), pollenYellowMat);
    center.position.y = 0.06;
    g.add(center);
  } else if (id === 'desert_rock') {
    const body = new THREE.Mesh(desertRockGeo, mat);
    body.name = 'AmmoCore';
    g.add(body);
  } else if (id === 'seaweed') {
    // Bundled twisted kelp fronds
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mat);
    core.name = 'AmmoCore';
    core.scale.set(1.1, 0.78, 1.1);
    g.add(core);
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.035), mat);
      frond.position.set(Math.cos(ang) * 0.11, 0.05, Math.sin(ang) * 0.11);
      frond.rotation.y = ang;
      frond.rotation.z = 0.55;
      g.add(frond);
    }
  } else if (id === 'shell') {
    // Fluted scallop fan shell
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.1, 0.11, 10), mat);
    fan.name = 'AmmoCore';
    fan.scale.set(1.05, 0.75, 1.18);
    fan.rotation.x = Math.PI * 0.32;
    g.add(fan);
    const hinge = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat);
    hinge.position.set(0, -0.06, -0.14);
    g.add(hinge);
  } else if (id === 'ocean_rock') {
    const body = new THREE.Mesh(oceanRockGeo, mat);
    body.name = 'AmmoCore';
    g.add(body);
  } else if (id === 'snow') {
    const body = new THREE.Mesh(snowballGeo, mat);
    body.name = 'AmmoCore';
    g.add(body);
  } else if (id === 'ice') {
    // Crystalline ice shard cluster
    const mainShard = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), mat);
    mainShard.name = 'AmmoCore';
    mainShard.scale.set(0.75, 1.35, 0.75);
    g.add(mainShard);
    for (let i = 0; i < 2; i++) {
      const side = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), mat);
      side.scale.set(0.68, 1.25, 0.68);
      side.position.set(i === 0 ? 0.11 : -0.1, -0.04, i === 0 ? 0.06 : -0.07);
      side.rotation.z = i === 0 ? -0.45 : 0.42;
      g.add(side);
    }
  } else {
    // tundra_rock
    const body = new THREE.Mesh(tundraRockGeo, mat);
    body.name = 'AmmoCore';
    g.add(body);
  }

  g.scale.setScalar(scale);
  return g;
}

/**
 * Generates seamless tileable terrain textures for Desert, Ocean, and Arctic Tundra.
 */
export function getBiomeGroundTexture(biome: BiomeId): THREE.CanvasTexture {
  if (biomeGroundTexCache.has(biome)) return biomeGroundTexCache.get(biome)!;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(biome === 'desert' ? 42 : biome === 'ocean' ? 84 : 126);

  if (biome === 'desert') {
    ctx.fillStyle = '#dfb572';
    ctx.fillRect(0, 0, size, size);
    // Soft wind-rippled desert sand waves (tileable horizontally)
    for (let y = 0; y < size; y += 16) {
      ctx.strokeStyle = y % 32 === 0 ? 'rgba(250, 224, 165, 0.45)' : 'rgba(178, 124, 62, 0.25)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const wy = y + Math.sin((x / size) * Math.PI * 4) * 5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 240, 200, 0.28)' : 'rgba(160, 102, 46, 0.24)';
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
    }
  } else if (biome === 'ocean') {
    // Sunlit sandy seabed with turquoise caustic ripples
    ctx.fillStyle = '#5eb8b0';
    ctx.fillRect(0, 0, size, size);
    // Warm sand patches
    for (let i = 0; i < 55; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 24 + rand() * 64;
      const rg = ctx.createRadialGradient(x, y, 4, x, y, r);
      rg.addColorStop(0, 'rgba(205, 226, 186, 0.38)');
      rg.addColorStop(1, 'rgba(94, 184, 176, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Bright caustic web lines
    ctx.strokeStyle = 'rgba(180, 255, 255, 0.34)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      const y = (i / 26) * size;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 24) {
        const wy = y + Math.sin((x / size) * Math.PI * 4 + i) * 14;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(235, 255, 255, 0.25)' : 'rgba(24, 96, 114, 0.22)';
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
    }
  } else {
    // Arctic tundra sparkling snow & glacial ice crust
    ctx.fillStyle = '#e6f4ff';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 70; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 20 + rand() * 70;
      const rg = ctx.createRadialGradient(x, y, 4, x, y, r);
      rg.addColorStop(0, rand() > 0.45 ? 'rgba(255, 255, 255, 0.55)' : 'rgba(155, 208, 242, 0.35)');
      rg.addColorStop(1, 'rgba(230, 244, 255, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Crisp wind-swept snow drifts & frost sparkles
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = rand() > 0.35 ? 'rgba(255, 255, 255, 0.6)' : 'rgba(128, 186, 224, 0.28)';
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 2, 2 + rand() * 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = 4;
  biomeGroundTexCache.set(biome, tex);
  return tex;
}
