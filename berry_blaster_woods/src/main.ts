import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createAudio } from '@pillowfort/web-kit/audio';
import { loadState, saveState, setTouchControls } from '@pillowfort/web-kit/platform';
import {
  ACORN_SHIELD_MAX,
  ALLY_COUNT_DEFAULT,
  ALLY_COUNT_MAX,
  ALLY_COUNT_MIN,
  AMMO_CONFIGS,
  ANIMAL_SPECIES,
  BIOMES,
  ENEMY_COUNT_DEFAULT,
  ENEMY_COUNT_MAX,
  ENEMY_COUNT_MIN,
  GRAVITY,
  MOUSE_SENSITIVITY_DEFAULT,
  MOUSE_SENSITIVITY_MAX,
  MOUSE_SENSITIVITY_MIN,
  PLAYER_EYE_HEIGHT,
  PLAYER_JUMP_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPAWN_Z,
  PLAYER_WALK_SPEED,
  POWERUP_CONFIGS,
  RADAR_SIGHT_RANGE,
  SPECIES_BY_BIOME,
  TIERS,
} from './config';
import type {
  AmmoId,
  AmmoTier,
  AnimalEntity,
  BiomeId,
  ForestArchetype,
  GameStateSnapshot,
  TeamMode,
  TierConfig,
} from './types';
import { buildBiomeWorld, type ForestWorld, type LoadedModels } from './world';
import { createDetailedAmmoMesh } from './ammoVisuals';
import {
  applyPowerUpToAnimal,
  createAnimalEntity,
  damageAnimal,
  triggerAnimalLaugh,
  updateAnimals,
} from './animals';
import { PowerUpSystem } from './powerups';
import { VfxSystem } from './vfx';
import { GameUI, type RadarContact } from './ui';
import { SpatialForestAudio } from './spatialAudio';
import { warmupShaders } from './shaderWarmup';

async function loadGltf(loader: GLTFLoader, path: string): Promise<THREE.Group> {
  const gltf = await loader.loadAsync(path);
  return gltf.scene;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

  // 1. Renderer setup
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c8f0df');
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1200);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // 2. Balanced sunlit 3-point lighting rig (constant light count for zero recompiles)
  const hemiLight = new THREE.HemisphereLight(0xcbeeff, 0x45733b, 1.35);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff4d6, 2.45);
  sunLight.position.set(28, 48, 22);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 130;
  const sBounds = 38;
  sunLight.shadow.camera.left = -sBounds;
  sunLight.shadow.camera.right = sBounds;
  sunLight.shadow.camera.top = sBounds;
  sunLight.shadow.camera.bottom = -sBounds;
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0xc2e6ff, 0.6);
  rimLight.position.set(-28, 20, -28);
  scene.add(rimLight);

  // 3. Audio manager + True 3D Spatial Biome Audio
  const audio = createAudio({ bgmVolume: 0.34, sfxVolume: 0.78, defaultSfxMinGapMs: 45 });
  const spatialAudio = new SpatialForestAudio(audio);
  const audioForwardVec = new THREE.Vector3();
  const audioUpVec = new THREE.Vector3();
  const audioLoadPromise = audio.load({
    bgm: 'assets/audio/forest_bgm.mp3',
    shoot: 'assets/audio/shoot.wav',
    splat: 'assets/audio/splat.wav',
    giggle: 'assets/audio/giggle.wav',
    defeat_pop: 'assets/audio/defeat_pop.wav',
    bounce: 'assets/audio/bounce.wav',
    reload: 'assets/audio/reload.wav',
    hurt: 'assets/audio/hurt.wav',
    victory: 'assets/audio/victory.wav',
    click: 'assets/audio/click.wav',
    powerup: 'assets/audio/powerup.wav',
    laugh: 'assets/audio/laugh.wav',
    surprise: 'assets/audio/surprise.wav',
    shield_hit: 'assets/audio/shield_hit.wav',
  });

  // 4. Load textures & sculpted Blender .glb models in parallel
  const texLoader = new THREE.TextureLoader();
  const gltfLoader = new GLTFLoader();

  const forestArchetypes: ForestArchetype[] = [
    'squirrel', 'rabbit', 'fox', 'deer', 'raccoon',
    'bear', 'owl', 'badger', 'hedgehog', 'chipmunk',
    'beaver', 'skunk', 'porcupine', 'moose', 'wolf',
    'lynx', 'boar', 'turkey', 'duck', 'frog',
  ];

  const [
    groundTex,
    barkTex,
    blaster,
    pine,
    oak,
    log,
    boulder,
    powerup,
    mushroom,
    bush,
    berry,
    ...loadedAnimals
  ] = await Promise.all([
    texLoader.loadAsync('assets/textures/forest_ground.png'),
    texLoader.loadAsync('assets/textures/tree_bark.png'),
    loadGltf(gltfLoader, 'assets/models/blaster.glb'),
    loadGltf(gltfLoader, 'assets/models/tree_pine.glb'),
    loadGltf(gltfLoader, 'assets/models/tree_oak.glb'),
    loadGltf(gltfLoader, 'assets/models/log_cover.glb'),
    loadGltf(gltfLoader, 'assets/models/boulder.glb'),
    loadGltf(gltfLoader, 'assets/models/powerup.glb'),
    loadGltf(gltfLoader, 'assets/models/bounce_mushroom.glb'),
    loadGltf(gltfLoader, 'assets/models/berry_bush.glb'),
    loadGltf(gltfLoader, 'assets/models/berry_ammo.glb'),
    ...forestArchetypes.map((id) => loadGltf(gltfLoader, `assets/models/animal_${id}.glb`)),
  ]);

  const animalModels = {} as Record<ForestArchetype, THREE.Group>;
  forestArchetypes.forEach((id, idx) => {
    animalModels[id] = loadedAnimals[idx];
  });

  const models: LoadedModels = {
    blaster,
    pine,
    oak,
    log,
    boulder,
    powerup,
    mushroom,
    bush,
    berry,
    animals: animalModels,
  };

  // 5. Build initial Forest World, Power-Ups & VFX pool
  let selectedBiome: BiomeId = 'forest';
  let world: ForestWorld = buildBiomeWorld(scene, selectedBiome, models, groundTex, barkTex);
  const powerUps = new PowerUpSystem(scene, models.powerup, world);
  const vfx = new VfxSystem(scene, models.berry);

  function applyBiomeLighting(biome: BiomeId): void {
    const bCfg = BIOMES[biome];
    hemiLight.color.setHex(bCfg.hemiSky);
    hemiLight.groundColor.setHex(bCfg.hemiGround);
    hemiLight.intensity = bCfg.hemiIntensity;
    sunLight.color.setHex(bCfg.sunColor);
    sunLight.intensity = bCfg.sunIntensity;
    rimLight.color.setHex(bCfg.rimColor);
    rimLight.intensity = bCfg.rimIntensity;
  }

  // 6. First-person Berry Blaster Viewmodel with Detailed Hopper Ammo & 3D Power-Up Indicators!
  const blasterPivot = new THREE.Group();
  const blasterModel = models.blaster.clone();
  blasterModel.rotation.y = Math.PI;
  blasterModel.scale.setScalar(1.05);

  // Measure the glass BerryHopper dome bounds in blasterModel local space so
  // every ammo type scales and packs cleanly inside without clipping the glass.
  const hopperCenter = new THREE.Vector3(0, 0.155, 0.02);
  const hopperHalf = new THREE.Vector3(0.095, 0.085, 0.11);
  blasterModel.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      const m = c as THREE.Mesh;
      if (m.name.startsWith('HopperBerry_')) {
        // Hide the old plain sphere blobs so detailed sculpted ammo fills the hopper
        m.visible = false;
      } else if (m.name === 'BerryHopper') {
        m.geometry.computeBoundingBox();
        if (m.geometry.boundingBox) {
          m.updateMatrix();
          const localBox = m.geometry.boundingBox.clone().applyMatrix4(m.matrix);
          localBox.getCenter(hopperCenter);
          localBox.getSize(hopperHalf).multiplyScalar(0.5);
        }
        m.renderOrder = 2;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat && 'transparent' in mat && mat.transparent) {
            mat.depthWrite = false;
          }
        }
      }
    }
  });

  const hopperAmmoGroup = new THREE.Group();
  blasterModel.add(hopperAmmoGroup);
  blasterPivot.add(blasterModel);

  // Normalized slot layouts inside the safe inner ellipsoid (hopperHalf - margin - itemRadius)
  const HOPPER_LAYOUTS: Record<1 | 2 | 3, { radiusFrac: number; slots: [number, number, number][] }> = {
    1: {
      radiusFrac: 0.36,
      slots: [
        [-0.48, -0.32, 0.34],
        [0.48, -0.28, 0.28],
        [0.0, -0.32, -0.4],
        [-0.34, 0.34, -0.1],
        [0.34, 0.34, 0.1],
      ],
    },
    2: {
      radiusFrac: 0.41,
      slots: [
        [-0.46, -0.3, 0.3],
        [0.46, -0.3, 0.3],
        [0.0, -0.3, -0.4],
        [0.0, 0.36, 0.04],
      ],
    },
    3: {
      radiusFrac: 0.45,
      slots: [
        [-0.46, -0.22, 0.28],
        [0.46, -0.22, 0.28],
        [0.0, 0.18, -0.34],
      ],
    },
  };

  const ammoUnitBoundsCache = new Map<AmmoId, { center: THREE.Vector3; radius: number }>();
  function getAmmoUnitBounds(ammoId: AmmoId): { center: THREE.Vector3; radius: number } {
    const cached = ammoUnitBoundsCache.get(ammoId);
    if (cached) return cached;
    const sample = createDetailedAmmoMesh(ammoId, 1.0);
    sample.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(sample);
    const center = box.getCenter(new THREE.Vector3());
    let maxDistSq = 0.0001;
    const v = new THREE.Vector3();
    sample.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const posAttr = mesh.geometry.attributes.position;
        if (!posAttr) return;
        for (let i = 0; i < posAttr.count; i++) {
          v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
          const dSq = v.distanceToSquared(center);
          if (dSq > maxDistSq) maxDistSq = dSq;
        }
      }
    });
    const bounds = { center, radius: Math.sqrt(maxDistSq) };
    ammoUnitBoundsCache.set(ammoId, bounds);
    return bounds;
  }

  function rebuildBlasterHopper(ammoId: AmmoId): void {
    while (hopperAmmoGroup.children.length > 0) {
      hopperAmmoGroup.remove(hopperAmmoGroup.children[0]);
    }
    const tier = AMMO_CONFIGS[ammoId].tier;
    const layout = HOPPER_LAYOUTS[tier];
    const bounds = getAmmoUnitBounds(ammoId);
    const glassMargin = 0.008;
    const minHalf = Math.min(hopperHalf.x, hopperHalf.y, hopperHalf.z);
    const targetRadius = minHalf * layout.radiusFrac;
    const itemScale = targetRadius / bounds.radius;
    const availX = Math.max(0.005, hopperHalf.x - glassMargin - targetRadius);
    const availY = Math.max(0.005, hopperHalf.y - glassMargin - targetRadius);
    const availZ = Math.max(0.005, hopperHalf.z - glassMargin - targetRadius);

    layout.slots.forEach(([nx, ny, nz], idx) => {
      const slotGroup = new THREE.Group();
      slotGroup.position.set(
        hopperCenter.x + nx * availX,
        hopperCenter.y + ny * availY,
        hopperCenter.z + nz * availZ
      );
      slotGroup.rotation.set(idx * 0.55, idx * 1.45, idx * 0.35);

      const item = createDetailedAmmoMesh(ammoId, itemScale);
      item.position.copy(bounds.center).multiplyScalar(-itemScale);
      item.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.renderOrder = 1;
        }
      });
      slotGroup.add(item);
      hopperAmmoGroup.add(slotGroup);
    });
  }
  rebuildBlasterHopper('blueberry');

  // Blue/Teal Ranger team bandana cuff on the blaster barrel
  const rangerCuffMat = new THREE.MeshStandardMaterial({
    color: 0x00d4ff,
    emissive: 0x0082b3,
    emissiveIntensity: 0.42,
    roughness: 0.4,
  });
  const rangerCuff = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 16), rangerCuffMat);
  rangerCuff.position.set(0, 0.02, -0.34);
  blasterPivot.add(rangerCuff);

  // === BLASTER 3D POWER-UP INDICATORS ===
  // 1. Glowing barrel energy coils (visible whenever ANY bonus mode is active)
  const blasterCoilMat = new THREE.MeshBasicMaterial({ color: 0xff2b5e, transparent: true, opacity: 0.9 });
  const blasterCoilFront = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 8, 20), blasterCoilMat);
  blasterCoilFront.position.set(0, 0.02, -0.48);
  blasterCoilFront.visible = false;
  blasterPivot.add(blasterCoilFront);

  const blasterCoilMid = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.016, 8, 20), blasterCoilMat);
  blasterCoilMid.position.set(0, 0.02, -0.22);
  blasterCoilMid.visible = false;
  blasterPivot.add(blasterCoilMid);

  // 2. Orbiting muzzle energy sparks (visible whenever ANY bonus mode is active)
  const blasterSparkGroup = new THREE.Group();
  blasterSparkGroup.position.set(0, 0.02, -0.52);
  blasterSparkGroup.visible = false;
  const blasterSparkMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const sp = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd43b })
    );
    sp.position.set(Math.cos(ang) * 0.13, Math.sin(ang) * 0.13, 0);
    blasterSparkGroup.add(sp);
    blasterSparkMeshes.push(sp);
  }
  blasterPivot.add(blasterSparkGroup);

  // 3. Super Charge (2x DMG) glowing crimson-gold energy fins on top rail
  const superFinsGroup = new THREE.Group();
  const superFinMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.92 });
  for (const sx of [-0.075, 0.075]) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.16, 4), superFinMat);
    fin.position.set(sx, 0.12, -0.36);
    fin.rotation.x = -0.35;
    fin.rotation.z = sx > 0 ? -0.3 : 0.3;
    superFinsGroup.add(fin);
  }
  superFinsGroup.visible = false;
  blasterPivot.add(superFinsGroup);

  // 4. Rapid Blaster spinning yellow lightning ring
  const rapidCoilMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.122, 0.014, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd43b })
  );
  rapidCoilMesh.position.set(0, 0.02, -0.40);
  rapidCoilMesh.visible = false;
  blasterPivot.add(rapidCoilMesh);

  // 5. Acorn Shield translucent cyan mini-shield plate mounted beside the barrel
  const shieldPlateMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.22, 12, 1, true, -Math.PI * 0.38, Math.PI * 0.76),
    new THREE.MeshBasicMaterial({
      color: 0x38d9ff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  shieldPlateMesh.position.set(-0.04, 0.04, -0.44);
  shieldPlateMesh.rotation.y = Math.PI;
  shieldPlateMesh.visible = false;
  blasterPivot.add(shieldPlateMesh);

  // 6. Turbo Hop glowing green speed-wing accents on sides of blaster
  const turboWingsGroup = new THREE.Group();
  const turboWingMat = new THREE.MeshBasicMaterial({ color: 0x4ef068, transparent: true, opacity: 0.85 });
  for (const sx of [-0.12, 0.12]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.016, 0.26), turboWingMat);
    wing.position.set(sx, 0.01, -0.28);
    wing.rotation.z = sx > 0 ? 0.28 : -0.28;
    turboWingsGroup.add(wing);
  }
  turboWingsGroup.visible = false;
  blasterPivot.add(turboWingsGroup);

  blasterPivot.position.set(0.36, -0.32, -0.62);
  blasterPivot.visible = false;
  camera.add(blasterPivot);

  function updateBlasterPowerUpVisuals(elapsed: number): void {
    const hasSuper = state.powerUps.superBerry > 0;
    const hasRapid = state.powerUps.rapidBlaster > 0;
    const hasTurbo = state.powerUps.turboHop > 0;
    const hasShield = state.powerUps.acornShieldHp > 0;

    const activeColors: number[] = [];
    if (hasSuper) activeColors.push(POWERUP_CONFIGS.super_berry.colorHex);
    if (hasRapid) activeColors.push(POWERUP_CONFIGS.rapid_blaster.colorHex);
    if (hasTurbo) activeColors.push(POWERUP_CONFIGS.turbo_hop.colorHex);
    if (hasShield) activeColors.push(POWERUP_CONFIGS.acorn_shield.colorHex);

    const anyActive = activeColors.length > 0;
    blasterCoilFront.visible = anyActive;
    blasterCoilMid.visible = anyActive;
    blasterSparkGroup.visible = anyActive;

    if (anyActive) {
      const pulse = 1.0 + Math.sin(elapsed * 9.0) * 0.1;
      blasterCoilMat.color.setHex(activeColors[0]);
      blasterCoilFront.scale.setScalar(pulse);
      blasterCoilMid.scale.setScalar(1.0 + Math.cos(elapsed * 9.0) * 0.08);

      blasterSparkGroup.rotation.z = elapsed * (hasRapid ? 8.5 : 4.2);
      for (let i = 0; i < blasterSparkMeshes.length; i++) {
        (blasterSparkMeshes[i].material as THREE.MeshBasicMaterial).color.setHex(
          activeColors[i % activeColors.length]
        );
      }
    }

    superFinsGroup.visible = hasSuper;
    if (hasSuper) {
      superFinsGroup.scale.setScalar(1.0 + Math.sin(elapsed * 11.0) * 0.12);
    }

    rapidCoilMesh.visible = hasRapid;
    if (hasRapid) {
      rapidCoilMesh.rotation.z = -elapsed * 10.0;
    }

    shieldPlateMesh.visible = hasShield;
    if (hasShield) {
      (shieldPlateMesh.material as THREE.MeshBasicMaterial).opacity =
        0.34 + Math.sin(elapsed * 5.0) * 0.12;
    }

    turboWingsGroup.visible = hasTurbo;
    if (hasTurbo) {
      turboWingsGroup.position.z = Math.sin(elapsed * 12.0) * 0.025;
    }
  }

  // 7. Game State
  let selectedTierIdx = 0;
  let selectedAllies = ALLY_COUNT_DEFAULT;
  let selectedEnemies = ENEMY_COUNT_DEFAULT;
  const selectedRoster = new Set<string>(ANIMAL_SPECIES.map((s) => s.id));
  let bestScore = await loadState<number>('berry_blaster_best_score', 0);
  const rawSavedSens = await loadState<number>('berry_blaster_mouse_sensitivity', MOUSE_SENSITIVITY_DEFAULT);
  function clampMouseSensitivity(v: number): number {
    if (!Number.isFinite(v)) return MOUSE_SENSITIVITY_DEFAULT;
    return Math.max(MOUSE_SENSITIVITY_MIN, Math.min(MOUSE_SENSITIVITY_MAX, Math.round(v * 20) / 20));
  }
  let mouseSensitivity = clampMouseSensitivity(rawSavedSens);
  let animals: AnimalEntity[] = [];

  function clampAllies(n: number): number {
    return Math.max(ALLY_COUNT_MIN, Math.min(ALLY_COUNT_MAX, Math.round(n)));
  }

  function clampEnemies(n: number): number {
    return Math.max(ENEMY_COUNT_MIN, Math.min(ENEMY_COUNT_MAX, Math.round(n)));
  }

  function deriveTeamMode(allies: number): TeamMode {
    return allies > 0 ? 'squad' : 'solo';
  }

  const initialAmmoId = BIOMES[selectedBiome].ammoIds[0];
  const initialAmmoCfg = AMMO_CONFIGS[initialAmmoId];

  const state: GameStateSnapshot = {
    screen: 'title',
    biome: selectedBiome,
    tier: 1,
    teamMode: deriveTeamMode(selectedAllies),
    ammoId: initialAmmoId,
    ammoTier: initialAmmoCfg.tier,
    score: 0,
    lives: TIERS[0].playerMaxHp,
    maxLives: TIERS[0].playerMaxHp,
    ammoMag: initialAmmoCfg.magSize,
    ammoMagMax: initialAmmoCfg.magSize,
    ammoReserve: Math.round(initialAmmoCfg.maxReserve * 0.75),
    remainingAnimals: selectedEnemies,
    totalAnimals: selectedEnemies,
    allyCount: selectedAllies,
    squadPlayerTeamSize: selectedAllies + 1,
    squadEnemyTeamSize: selectedEnemies,
    taggedCount: 0,
    timeRemaining: TIERS[0].timeLimitSec,
    elapsedTime: 0,
    outcome: 'none',
    mouseSensitivity,
    powerUps: {
      superBerry: 0,
      rapidBlaster: 0,
      turboHop: 0,
      acornShieldHp: 0,
      acornShieldMax: ACORN_SHIELD_MAX,
    },
    powerUpsRemaining: powerUps.getRemainingCount(),
    radarVisibleCount: 0,
    player: {
      x: 0,
      y: world.getSupportHeight(0, PLAYER_SPAWN_Z, 2),
      z: PLAYER_SPAWN_Z,
      yaw: 0,
      pitch: -0.05,
      grounded: true,
    },
  };

  let playerVy = 0;
  let fireCooldown = 0;
  let reloadTimer = 0;
  let blasterRecoil = 0;
  let autoJumpCooldown = 0;
  let walkBobPhase = 0;
  let titleOrbitTime = 0;
  let worldElapsed = 0;
  let bgmStarted = false;

  const keys = new Set<string>();
  let mouseDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let touchFireHeld = false;
  let touchJumpHeld = false;
  let isTouchDevice =
    window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints ?? 0) > 0;

  function activeTier(): TierConfig {
    return TIERS[selectedTierIdx] ?? TIERS[0];
  }

  function setPlayerAmmo(ammoId: AmmoId, refillFull = true): void {
    const cfg = AMMO_CONFIGS[ammoId];
    state.ammoId = ammoId;
    state.ammoTier = cfg.tier;
    state.ammoMagMax = cfg.magSize;
    if (refillFull) {
      state.ammoMag = cfg.magSize;
      state.ammoReserve = cfg.maxReserve;
      reloadTimer = 0;
    } else {
      state.ammoMag = Math.min(state.ammoMag, cfg.magSize);
      state.ammoReserve = Math.min(state.ammoReserve, cfg.maxReserve);
    }
    rebuildBlasterHopper(ammoId);
  }

  function requestCanvasPointerLock(): void {
    if (window.matchMedia('(pointer: coarse)').matches) return;
    if (document.pointerLockElement === canvas) return;
    try {
      const result = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch {
      // Ignore pointer-lock errors in non-gesture or restricted contexts
    }
  }

  function unlockAndPlayBgm(): void {
    audio.unlock();
    spatialAudio.warmUp();
    if (!bgmStarted) {
      bgmStarted = true;
      audioLoadPromise.then(() => {
        audio.playBgm('bgm', { loop: true, fadeMs: 600 });
      });
    }
  }

  function clearAnimals(): void {
    for (const a of animals) {
      if (!a.removed) {
        scene.remove(a.root);
        a.hpBarTex.dispose();
        a.emoteTex.dispose();
        a.powerUpBadgeTex.dispose();
        (a.shieldBubble.material as THREE.Material).dispose();
        (a.powerUpAura.material as THREE.Material).dispose();
        (a.powerUpHalo.material as THREE.Material).dispose();
        for (const om of a.powerUpOrbMeshes) (om.material as THREE.Material).dispose();
        for (const m of a.materials) m.dispose();
      }
    }
    animals = [];
  }

  function spawnRoundAnimals(tier: TierConfig, allyCount: number, enemyCount: number): void {
    clearAnimals();
    const biomeSpecies = SPECIES_BY_BIOME[selectedBiome];
    const pool = biomeSpecies.filter((s) => selectedRoster.has(s.id));
    const source = pool.length > 0 ? pool : biomeSpecies;
    const shuffled = [...source].sort(() => Math.random() - 0.5);

    const mode = deriveTeamMode(allyCount);
    let nextId = 1;

    const findClearSpawn = (rawX: number, rawZ: number): { x: number; y: number; z: number } => {
      let sx = Math.max(-62, Math.min(62, rawX));
      let sz = Math.max(-58, Math.min(44, rawZ));
      // Push out of any raised platform so animals never start stuck in a platform wall
      for (const p of world.platforms) {
        if (p.topY <= world.getTerrainHeight(p.x, p.z) + 0.9) continue;
        const hw = p.halfW + 2.2;
        const hd = p.halfD + 2.2;
        if (Math.abs(sx - p.x) < hw && Math.abs(sz - p.z) < hd) {
          const penX = hw - Math.abs(sx - p.x);
          const penZ = hd - Math.abs(sz - p.z);
          if (penX < penZ) sx = p.x + (sx >= p.x ? hw : -hw);
          else sz = p.z + (sz >= p.z ? hd : -hd);
        }
      }
      const gy0 = world.getTerrainHeight(sx, sz);
      const pos = world.resolveCircleCollisions(sx, sz, gy0, 1.0, 1.8);
      const gy = world.getSupportHeight(pos.x, pos.z, gy0 + 0.4);
      return { x: pos.x, y: gy, z: pos.z };
    };

    if (allyCount > 0) {
      for (let i = 0; i < enemyCount; i++) {
        const sp = shuffled[i % shuffled.length];
        const frac = enemyCount > 1 ? i / (enemyCount - 1) : 0.5;
        const rawX = -48 + frac * 96 + (Math.random() - 0.5) * 8;
        const ax0 = Math.max(-58, Math.min(58, rawX));
        const maxNorthZ = Math.min(-24, world.sampleWaterZ(ax0) - 12);
        const az0 = Math.max(-58, maxNorthZ - (i % 3) * 8 - Math.random() * 6);
        const pt = findClearSpawn(ax0, az0);
        const entity = createAnimalEntity(nextId++, sp, 'enemy', tier, mode, models, scene, pt.x, pt.z, pt.y);
        entity.yaw = 0;
        animals.push(entity);
      }

      const perRow = Math.min(6, Math.max(1, allyCount));
      for (let i = 0; i < allyCount; i++) {
        const sp = shuffled[(enemyCount + i) % shuffled.length];
        const row = Math.floor(i / perRow);
        const col = i % perRow;
        const rowCount = Math.min(perRow, allyCount - row * perRow);
        const spacing = rowCount > 1 ? Math.min(11.0, 76 / (rowCount - 1)) : 0;
        const rawX = (col - (rowCount - 1) * 0.5) * spacing;
        const ax0 = Math.max(-54, Math.min(54, Math.abs(rawX) < 2.2 ? (col % 2 === 0 ? -4.5 : 4.5) : rawX));
        const az0 = Math.max(PLAYER_SPAWN_Z - 5 - row * 5.5 - (col % 2) * 2.2, world.sampleWaterZ(ax0) + 18);
        const pt = findClearSpawn(ax0, az0);
        const entity = createAnimalEntity(nextId++, sp, 'ally', tier, mode, models, scene, pt.x, pt.z, pt.y);
        entity.yaw = Math.PI;
        animals.push(entity);
      }
      return;
    }

    for (let i = 0; i < enemyCount; i++) {
      const sp = shuffled[i % shuffled.length];
      const angle = (i / Math.max(1, enemyCount)) * Math.PI * 1.65 - Math.PI * 0.825;
      const dist = 20 + (i % 4) * 12.5 + Math.random() * 7;
      const ax0 = Math.max(-62, Math.min(62, Math.sin(angle) * dist));
      const az0 = Math.max(-56, Math.min(18, 22 - Math.cos(angle) * dist));
      const pt = findClearSpawn(ax0, az0);
      animals.push(createAnimalEntity(nextId++, sp, 'enemy', tier, mode, models, scene, pt.x, pt.z, pt.y));
    }
  }

  function switchBiome(newBiome: BiomeId): void {
    if (selectedBiome === newBiome && world.biome === newBiome) return;
    selectedBiome = newBiome;
    state.biome = newBiome;

    world.dispose();
    world = buildBiomeWorld(scene, newBiome, models, groundTex, barkTex);
    applyBiomeLighting(newBiome);
    powerUps.reposition(world);
    spatialAudio.setBiome(newBiome);

    setPlayerAmmo(BIOMES[newBiome].ammoIds[0], true);
    ui.highlightBiome(newBiome);
    ui.buildRosterGrid(selectedRoster, newBiome);

    if (state.screen === 'title') {
      spawnRoundAnimals(TIERS[0], 0, 6);
    }
  }

  const touchAimZone = document.getElementById('touch-aim-zone') as HTMLDivElement | null;
  const mobileActionControls = document.getElementById('mobile-action-controls') as HTMLDivElement | null;
  const btnTouchFire = document.getElementById('btn-touch-fire') as HTMLButtonElement | null;
  const btnTouchJump = document.getElementById('btn-touch-jump') as HTMLButtonElement | null;
  const btnTouchReload = document.getElementById('btn-touch-reload') as HTMLButtonElement | null;

  const AIM_DRAG_THRESHOLD_PX = 10;
  const HOLD_FIRE_DELAY_MS = 190;
  let aimPointerId: number | null = null;
  let aimStartX = 0;
  let aimStartY = 0;
  let aimLastX = 0;
  let aimLastY = 0;
  let aimDragged = false;
  let aimDownTime = 0;

  let firePointerId: number | null = null;
  let fireStartX = 0;
  let fireStartY = 0;
  let fireLastX = 0;
  let fireLastY = 0;
  let fireDragMode = false;
  let fireHasShot = false;
  let holdFireTimer: number | null = null;
  let tapFlashTimer: number | null = null;

  let clusterAnchorX = 0;
  let clusterAnchorY = 0;
  let clusterInitialized = false;

  function clampClusterPosition(rawX: number, rawY: number): { x: number; y: number } {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const minX = Math.min(w - 54, Math.max(124, w * 0.44));
    const maxX = Math.max(minX, w - 52);
    const minY = Math.min(h - 56, 174);
    const maxY = Math.max(minY, h - 56);
    return {
      x: Math.max(minX, Math.min(maxX, rawX)),
      y: Math.max(minY, Math.min(maxY, rawY)),
    };
  }

  function positionMobileCluster(x: number, y: number, immediate = false): void {
    const clamped = clampClusterPosition(x, y);
    clusterAnchorX = clamped.x;
    clusterAnchorY = clamped.y;
    clusterInitialized = true;
    if (!mobileActionControls) return;
    if (immediate) {
      mobileActionControls.style.transition = 'none';
      mobileActionControls.style.transform = `translate3d(${clamped.x}px, ${clamped.y}px, 0)`;
      // Force reflow so subsequent moves animate smoothly
      void mobileActionControls.offsetWidth;
      mobileActionControls.style.transition = '';
    } else {
      mobileActionControls.style.transform = `translate3d(${clamped.x}px, ${clamped.y}px, 0)`;
    }
  }

  function resetMobileClusterToDefault(immediate = true): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const defaultX = w - 66;
    const defaultY = Math.min(h - 70, h * 0.72);
    positionMobileCluster(defaultX, defaultY, immediate);
  }

  function clearHoldFireTimer(): void {
    if (holdFireTimer !== null) {
      window.clearTimeout(holdFireTimer);
      holdFireTimer = null;
    }
  }

  function flashFireButton(): void {
    if (!btnTouchFire) return;
    btnTouchFire.classList.add('active');
    if (tapFlashTimer !== null) window.clearTimeout(tapFlashTimer);
    tapFlashTimer = window.setTimeout(() => {
      tapFlashTimer = null;
      if (firePointerId === null) {
        btnTouchFire.classList.remove('active');
      }
    }, 110);
  }

  function applyTouchLook(dx: number, dy: number): void {
    if (state.screen !== 'playing') return;
    state.player.yaw -= dx * 0.0055 * mouseSensitivity;
    state.player.pitch = Math.max(-1.15, Math.min(1.15, state.player.pitch - dy * 0.0045 * mouseSensitivity));
  }

  function resetTouchActionState(): void {
    touchFireHeld = false;
    touchJumpHeld = false;
    aimPointerId = null;
    aimDragged = false;
    firePointerId = null;
    fireDragMode = false;
    fireHasShot = false;
    clearHoldFireTimer();
    if (tapFlashTimer !== null) {
      window.clearTimeout(tapFlashTimer);
      tapFlashTimer = null;
    }
    mobileActionControls?.classList.remove('aiming');
    btnTouchFire?.classList.remove('active');
    btnTouchJump?.classList.remove('active');
    btnTouchReload?.classList.remove('active');
  }

  function applyMobileTouchControls(active: boolean): void {
    if (!active) {
      resetTouchActionState();
      document.body.classList.remove('mobile-controls-active');
      setTouchControls(null);
      return;
    }
    document.body.classList.toggle('mobile-controls-active', isTouchDevice);
    if (!clusterInitialized) {
      resetMobileClusterToDefault(true);
    } else {
      positionMobileCluster(clusterAnchorX, clusterAnchorY, true);
    }
    setTouchControls({
      dpad: 'wasd',
    });
  }

  function setTeamCounts(allies: number, enemies: number): void {
    selectedAllies = clampAllies(allies);
    selectedEnemies = clampEnemies(enemies);
    state.squadPlayerTeamSize = selectedAllies + 1;
    state.squadEnemyTeamSize = selectedEnemies;
    state.teamMode = deriveTeamMode(selectedAllies);
    ui.updateTeamCounts(selectedAllies, selectedEnemies);
  }

  function startRound(tierNum?: number, teamMode?: TeamMode, biomeOverride?: BiomeId): void {
    unlockAndPlayBgm();
    if (biomeOverride && biomeOverride !== selectedBiome) {
      switchBiome(biomeOverride);
    }
    if (tierNum !== undefined) {
      selectedTierIdx = Math.max(0, Math.min(TIERS.length - 1, tierNum - 1));
      ui.highlightTier(selectedTierIdx + 1);
    }
    if (teamMode === 'squad' && selectedAllies === 0) {
      setTeamCounts(Math.max(1, activeTier().squadAllyCount), selectedEnemies);
    } else if (teamMode === 'solo' && selectedAllies > 0) {
      setTeamCounts(0, selectedEnemies);
    }

    const tier = activeTier();
    const bCfg = BIOMES[selectedBiome];
    const enemyCount = clampEnemies(selectedEnemies);
    const allyCount = clampAllies(selectedAllies);
    const mode = deriveTeamMode(allyCount);

    vfx.clearAll();
    powerUps.resetAll();
    for (const b of world.bushes) b.cooldown = 0;

    // Start round with Tier 1 (Light / Fast) ammo for the active biome!
    const startAmmoId = bCfg.ammoIds[0];
    setPlayerAmmo(startAmmoId, true);

    const playerMaxHp = mode === 'squad' ? tier.squadMaxHp : tier.playerMaxHp;

    state.screen = 'playing';
    state.biome = selectedBiome;
    state.tier = tier.tier;
    state.teamMode = mode;
    state.score = 0;
    state.lives = playerMaxHp;
    state.maxLives = playerMaxHp;
    state.totalAnimals = enemyCount;
    state.remainingAnimals = enemyCount;
    state.allyCount = allyCount;
    state.squadPlayerTeamSize = allyCount + 1;
    state.squadEnemyTeamSize = enemyCount;
    state.taggedCount = 0;
    state.timeRemaining = tier.timeLimitSec;
    state.elapsedTime = 0;
    state.outcome = 'none';
    state.powerUps.superBerry = 0;
    state.powerUps.rapidBlaster = 0;
    state.powerUps.turboHop = 0;
    state.powerUps.acornShieldHp = 0;
    state.powerUpsRemaining = powerUps.getRemainingCount();
    state.radarVisibleCount = 0;
    mouseDragging = false;
    autoJumpCooldown = 0;
    resetTouchActionState();

    const spawnZ = mode === 'squad' ? PLAYER_SPAWN_Z + 2 : PLAYER_SPAWN_Z;
    state.player.x = 0;
    state.player.z = spawnZ;
    state.player.y = world.getSupportHeight(0, spawnZ, 2);
    state.player.yaw = 0;
    state.player.pitch = -0.05;
    state.player.grounded = true;
    playerVy = 0;
    fireCooldown = 0;
    reloadTimer = 0;
    blasterRecoil = 0;

    spawnRoundAnimals(tier, allyCount, enemyCount);
    blasterPivot.visible = true;
    updateBlasterPowerUpVisuals(worldElapsed);
    ui.setScreen('playing');
    ui.updateHud(state, tier);
    ui.updateRadar([]);
    const modeLabel =
      allyCount > 0
        ? ` (🔵 ${allyCount + 1} vs 🔴 ${enemyCount})`
        : ` (1 vs ${enemyCount} Critters)`;
    ui.showToast(`${bCfg.emoji} ${bCfg.name} • Tier ${tier.tier}: ${tier.name}${modeLabel}`, 2.2);
    applyMobileTouchControls(true);
    requestCanvasPointerLock();
  }

  function finishRound(outcome: 'cleared' | 'retreat'): void {
    if (state.screen === 'gameover') return;
    state.screen = 'gameover';
    state.outcome = outcome;
    mouseDragging = false;
    blasterPivot.visible = false;
    applyMobileTouchControls(false);
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock?.();
    }

    const tier = activeTier();
    const timeBonus = outcome === 'cleared' ? Math.round(state.timeRemaining * 15) : 0;
    const hpBonus = outcome === 'cleared' ? Math.round(state.lives * 3) : 0;
    state.score += timeBonus + hpBonus;
    if (state.score > bestScore) {
      bestScore = state.score;
      saveState('berry_blaster_best_score', bestScore);
    }

    audio.playSfx('victory');
    ui.setScreen('gameover');
    ui.showGameOver(state, timeBonus, bestScore, tier);
  }

  function pauseGame(): void {
    if (state.screen !== 'playing') return;
    state.screen = 'paused';
    mouseDragging = false;
    applyMobileTouchControls(false);
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock?.();
    }
    ui.setScreen('paused');
  }

  function resumeGame(): void {
    if (state.screen !== 'paused') return;
    state.screen = 'playing';
    mouseDragging = false;
    ui.setScreen('playing');
    applyMobileTouchControls(true);
    requestCanvasPointerLock();
  }

  function returnToMenu(): void {
    state.screen = 'title';
    mouseDragging = false;
    blasterPivot.visible = false;
    applyMobileTouchControls(false);
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock?.();
    }
    vfx.clearAll();
    spawnRoundAnimals(TIERS[0], 0, 6);
    ui.setScreen('title');
  }

  function tryReload(
    fromBush = false,
    bushPos?: { x: number; y: number; z: number },
    nodeAmmoId?: AmmoId
  ): void {
    if (state.screen !== 'playing') return;
    const bCfg = BIOMES[selectedBiome];
    if (fromBush && nodeAmmoId) {
      const switched = nodeAmmoId !== state.ammoId;
      const cfg = AMMO_CONFIGS[nodeAmmoId];
      setPlayerAmmo(nodeAmmoId, true);
      if (bushPos) {
        spatialAudio.playSpatialSfx('reload', bushPos.x, bushPos.y + 0.9, bushPos.z, { volume: 0.9 });
      } else {
        audio.playSfx('reload');
      }
      ui.showToast(
        switched
          ? `${cfg.emoji} SWITCHED TO ${cfg.name.toUpperCase()}! (${cfg.tierLabel})`
          : `${cfg.emoji} ${cfg.name.toUpperCase()} REFILLED!`,
        1.45
      );
      return;
    }
    const ammoCfg = AMMO_CONFIGS[state.ammoId];
    if (reloadTimer > 0 || state.ammoMag >= ammoCfg.magSize) return;
    if (state.ammoReserve <= 0) {
      ui.showToast(`🌿 Visit a ${bCfg.nodeGenericName} to Refill!`, 1.2);
      return;
    }
    reloadTimer = state.powerUps.rapidBlaster > 0 ? 0.24 : 0.55;
    audio.playSfx('reload');
    ui.showToast('Reloading...', reloadTimer);
  }

  function firePlayerBlaster(): void {
    if (state.screen !== 'playing' || fireCooldown > 0 || reloadTimer > 0) return;
    if (state.ammoMag <= 0) {
      tryReload(false);
      return;
    }
    unlockAndPlayBgm();
    const ammoCfg = AMMO_CONFIGS[state.ammoId];
    state.ammoMag -= 1;
    const isRapid = state.powerUps.rapidBlaster > 0;
    const isSuper = state.powerUps.superBerry > 0;

    // Tier 1 fires fastest, Tier 2 medium, Tier 3 heavy & slower for fairness!
    fireCooldown = ammoCfg.fireCooldown * (isRapid ? 0.45 : 1.0);
    blasterRecoil = ammoCfg.tier === 3 ? 1.35 : ammoCfg.tier === 2 ? 1.0 : 0.72;
    if (isRapid) blasterRecoil *= 0.65;

    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    const muzzle = new THREE.Vector3(0.24, -0.18, -0.75).applyQuaternion(camera.quaternion);
    const sx = camera.position.x + muzzle.x;
    const sy = camera.position.y + muzzle.y;
    const sz = camera.position.z + muzzle.z;

    const speed = ammoCfg.projectileSpeed;
    const dmg = ammoCfg.damage * (isSuper ? 2 : 1);
    const splashR = ammoCfg.splashRadius * (isSuper ? 1.25 : 1.0);
    const splatScale = ammoCfg.splatScale * (isSuper ? 1.35 : 1.0);

    vfx.spawnProjectile(
      'player',
      ammoCfg.id,
      sx,
      sy,
      sz,
      dir.x * speed,
      dir.y * speed + (ammoCfg.tier === 3 ? 2.4 : 1.6),
      dir.z * speed,
      dmg,
      isSuper ? 0xff2b5e : ammoCfg.splatHex,
      splatScale,
      splashR,
      isSuper
    );
    const rate = isRapid ? 1.25 : ammoCfg.tier === 3 ? 0.78 : ammoCfg.tier === 1 ? 1.18 : 1.0;
    audio.playSfx('shoot', { jitter: 0.08, rate });
    navigator.vibrate?.(ammoCfg.tier === 3 ? 22 : 12);
    if (state.ammoMag === 0 && state.ammoReserve > 0) {
      tryReload(false);
    }
  }

  function applySplashDamageToEnemies(
    cx: number,
    cy: number,
    cz: number,
    splashRadius: number,
    baseDamage: number,
    colorHex: number,
    owner: 'player' | 'ally',
    directHitId: number | null,
    tier: TierConfig
  ): void {
    if (splashRadius <= 0) return;
    vfx.spawnSplashRing(cx, world.getTerrainHeight(cx, cz), cz, splashRadius, colorHex);
    for (const a of animals) {
      if (a.team !== 'enemy' || a.state === 'defeated' || a.removed || a.id === directHitId) continue;
      const dist = Math.hypot(a.x - cx, a.z - cz);
      if (dist > splashRadius + a.radius) continue;
      const falloff = Math.max(0.35, 1 - dist / (splashRadius + a.radius));
      const splashDmg = Math.round(baseDamage * 0.75 * falloff);
      if (splashDmg <= 0) continue;

      const defeated = damageAnimal(a, splashDmg, state.player.x, state.player.z, tier, () => {
        spatialAudio.playSpatialSfx('shield_hit', a.x, a.y + 0.8, a.z, { volume: 0.7 });
        vfx.spawnSplatBurst(a.x, a.y + 0.8, a.z, 0x38d9ff, 8);
      });
      if (defeated) {
        state.taggedCount += 1;
        state.remainingAnimals = Math.max(0, state.totalAnimals - state.taggedCount);
        state.score += 250 * tier.tier;
        spatialAudio.playSpatialSfx('defeat_pop', a.x, a.y + a.height * 0.7, a.z, { volume: 0.88 });
        spatialAudio.playAnimalVoice(a.species.archetype, 'defeat', a.x, a.y + a.height * 0.7, a.z);
        ui.showToast(`💥 Splash Tagged ${a.species.nickname} the ${a.species.name}! +${250 * tier.tier}`, 1.45);
      } else if (owner === 'player') {
        state.score += 15;
        ui.triggerHitMarker();
      }
    }
  }

  function setMouseSensitivity(val: number): void {
    mouseSensitivity = clampMouseSensitivity(val);
    state.mouseSensitivity = mouseSensitivity;
    ui.updateMouseSensitivity(mouseSensitivity);
    saveState('berry_blaster_mouse_sensitivity', mouseSensitivity);
  }

  // 8. UI Wiring
  const ui = new GameUI(
    {
      onSelectBiome: (b) => {
        switchBiome(b);
      },
      onSelectTier: (t) => {
        selectedTierIdx = t - 1;
      },
      onChangeTeamCounts: (allies, enemies) => {
        setTeamCounts(allies, enemies);
      },
      onChangeMouseSensitivity: (val) => {
        setMouseSensitivity(val);
      },
      onStartRound: () => startRound(),
      onResume: () => resumeGame(),
      onRestart: () => startRound(),
      onReturnMenu: () => returnToMenu(),
      onNextTier: () => startRound(Math.min(TIERS.length, state.tier + 1)),
      onToggleMute: () => audio.toggleMute(),
      onPause: () => pauseGame(),
      onToggleRosterSpecies: (id) => {
        if (selectedRoster.has(id)) selectedRoster.delete(id);
        else selectedRoster.add(id);
        ui.buildRosterGrid(selectedRoster, selectedBiome);
      },
      onSelectAllRoster: () => {
        for (const s of SPECIES_BY_BIOME[selectedBiome]) selectedRoster.add(s.id);
        ui.buildRosterGrid(selectedRoster, selectedBiome);
      },
      onDeselectAllRoster: () => {
        for (const s of SPECIES_BY_BIOME[selectedBiome]) selectedRoster.delete(s.id);
        ui.buildRosterGrid(selectedRoster, selectedBiome);
      },
      onUiClick: () => {
        unlockAndPlayBgm();
        audio.playSfx('click');
      },
    },
    selectedRoster,
    selectedBiome,
    1,
    selectedAllies,
    selectedEnemies,
    mouseSensitivity
  );

  // 9. Input Listeners
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (state.screen === 'playing') pauseGame();
      else if (state.screen === 'paused') resumeGame();
      return;
    }
    if (state.screen !== 'playing') return;
    keys.add(e.code);
    if (e.code === 'KeyR') tryReload(false);
    if (e.code === 'KeyF') firePlayerBlaster();
    if (e.code === 'Space') e.preventDefault();
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  canvas.addEventListener('mousedown', (e) => {
    if (state.screen !== 'playing') return;
    unlockAndPlayBgm();
    if (document.pointerLockElement !== canvas) {
      requestCanvasPointerLock();
    }
    if (e.button === 0) {
      firePlayerBlaster();
      mouseDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    }
  });

  window.addEventListener('mouseup', () => {
    mouseDragging = false;
  });

  window.addEventListener('blur', () => {
    mouseDragging = false;
    resetTouchActionState();
    keys.clear();
  });

  // Detect touch interaction dynamically for hybrid devices
  window.addEventListener(
    'touchstart',
    () => {
      if (!isTouchDevice) {
        isTouchDevice = true;
        if (state.screen === 'playing') {
          document.body.classList.add('mobile-controls-active');
          if (!clusterInitialized) {
            resetMobileClusterToDefault(true);
          }
        }
      }
    },
    { passive: true }
  );

  // Stop touch propagation on custom mobile zones/buttons so canvas/gamepad listeners never double-fire
  for (const el of [touchAimZone, btnTouchFire, btnTouchJump, btnTouchReload]) {
    if (!el) continue;
    for (const evtName of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      el.addEventListener(evtName, (e) => {
        e.stopPropagation();
      }, { passive: true });
    }
  }

  // Right-thumb aim zone: immediately moves the Shoot/Jump cluster under the thumb on aim start,
  // dragging ONLY aims (never fires), and quick tap shoots right where the thumb landed!
  if (touchAimZone) {
    touchAimZone.addEventListener('pointerdown', (e) => {
      if (state.screen !== 'playing' || aimPointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      unlockAndPlayBgm();
      aimPointerId = e.pointerId;
      aimStartX = e.clientX;
      aimStartY = e.clientY;
      aimLastX = e.clientX;
      aimLastY = e.clientY;
      aimDragged = false;
      aimDownTime = performance.now();
      positionMobileCluster(e.clientX, e.clientY, false);
      try {
        touchAimZone.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic events
      }
    });

    touchAimZone.addEventListener('pointermove', (e) => {
      if (aimPointerId !== e.pointerId || state.screen !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      const dx = e.clientX - aimLastX;
      const dy = e.clientY - aimLastY;
      aimLastX = e.clientX;
      aimLastY = e.clientY;
      if (!aimDragged && Math.hypot(e.clientX - aimStartX, e.clientY - aimStartY) > AIM_DRAG_THRESHOLD_PX) {
        aimDragged = true;
        mobileActionControls?.classList.add('aiming');
      }
      if (aimDragged) {
        positionMobileCluster(e.clientX, e.clientY, true);
      }
      applyTouchLook(dx, dy);
    });

    const endAimTouch = (e: PointerEvent) => {
      if (aimPointerId !== e.pointerId) return;
      e.stopPropagation();
      const wasDragged = aimDragged;
      const elapsedMs = performance.now() - aimDownTime;
      aimPointerId = null;
      aimDragged = false;
      mobileActionControls?.classList.remove('aiming');

      if (e.type === 'pointerup' && state.screen === 'playing') {
        positionMobileCluster(e.clientX, e.clientY, false);
        // Quick tap on right side shoots AND keeps the Shoot/Jump cluster right under the thumb
        if (!wasDragged && elapsedMs < 280) {
          firePlayerBlaster();
          flashFireButton();
        }
      }
    };
    touchAimZone.addEventListener('pointerup', endAimTouch);
    touchAimZone.addEventListener('pointercancel', endAimTouch);
    touchAimZone.addEventListener('lostpointercapture', endAimTouch);
  }

  // Floating BLAST button: tap to shoot (or hold still to fire steadily); dragging from it aims ONLY without firing!
  if (btnTouchFire) {
    btnTouchFire.addEventListener('pointerdown', (e) => {
      if (state.screen !== 'playing' || firePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      unlockAndPlayBgm();
      firePointerId = e.pointerId;
      fireStartX = e.clientX;
      fireStartY = e.clientY;
      fireLastX = e.clientX;
      fireLastY = e.clientY;
      fireDragMode = false;
      fireHasShot = false;
      touchFireHeld = false;
      btnTouchFire.classList.add('active');
      try {
        btnTouchFire.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic events
      }
      clearHoldFireTimer();
      holdFireTimer = window.setTimeout(() => {
        holdFireTimer = null;
        if (firePointerId === e.pointerId && !fireDragMode && state.screen === 'playing') {
          touchFireHeld = true;
          fireHasShot = true;
          firePlayerBlaster();
        }
      }, HOLD_FIRE_DELAY_MS);
    });

    btnTouchFire.addEventListener('pointermove', (e) => {
      if (firePointerId !== e.pointerId || state.screen !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      const dx = e.clientX - fireLastX;
      const dy = e.clientY - fireLastY;
      fireLastX = e.clientX;
      fireLastY = e.clientY;
      if (!fireDragMode && Math.hypot(e.clientX - fireStartX, e.clientY - fireStartY) > AIM_DRAG_THRESHOLD_PX) {
        fireDragMode = true;
        clearHoldFireTimer();
        touchFireHeld = false;
        btnTouchFire.classList.remove('active');
        mobileActionControls?.classList.add('aiming');
      }
      if (fireDragMode) {
        positionMobileCluster(e.clientX, e.clientY, true);
        applyTouchLook(dx, dy);
      }
    });

    const endFireTouch = (e: PointerEvent) => {
      if (firePointerId !== e.pointerId) return;
      e.stopPropagation();
      const wasDragging = fireDragMode;
      const alreadyShot = fireHasShot;
      firePointerId = null;
      fireDragMode = false;
      fireHasShot = false;
      clearHoldFireTimer();
      touchFireHeld = false;
      btnTouchFire.classList.remove('active');
      mobileActionControls?.classList.remove('aiming');

      if (e.type === 'pointerup' && state.screen === 'playing') {
        if (wasDragging) {
          positionMobileCluster(e.clientX, e.clientY, false);
        } else if (!alreadyShot) {
          firePlayerBlaster();
          flashFireButton();
        }
      }
    };
    btnTouchFire.addEventListener('pointerup', endFireTouch);
    btnTouchFire.addEventListener('pointercancel', endFireTouch);
    btnTouchFire.addEventListener('lostpointercapture', endFireTouch);
  }

  // Mobile manual Jump button (works alongside auto-jump for deliberate jumps)
  if (btnTouchJump) {
    let jumpPointerId: number | null = null;
    btnTouchJump.addEventListener('pointerdown', (e) => {
      if (state.screen !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      unlockAndPlayBgm();
      jumpPointerId = e.pointerId;
      touchJumpHeld = true;
      btnTouchJump.classList.add('active');
      try {
        btnTouchJump.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer capture errors
      }
    });
    const endJump = (e: PointerEvent) => {
      if (jumpPointerId !== e.pointerId) return;
      e.stopPropagation();
      jumpPointerId = null;
      touchJumpHeld = false;
      btnTouchJump.classList.remove('active');
    };
    btnTouchJump.addEventListener('pointerup', endJump);
    btnTouchJump.addEventListener('pointercancel', endJump);
    btnTouchJump.addEventListener('lostpointercapture', endJump);
  }

  // Mobile Reload button
  if (btnTouchReload) {
    btnTouchReload.addEventListener('pointerdown', (e) => {
      if (state.screen !== 'playing') return;
      e.preventDefault();
      e.stopPropagation();
      unlockAndPlayBgm();
      btnTouchReload.classList.add('active');
      tryReload(false);
    });
    const endReload = (e: PointerEvent) => {
      e.stopPropagation();
      btnTouchReload.classList.remove('active');
    };
    btnTouchReload.addEventListener('pointerup', endReload);
    btnTouchReload.addEventListener('pointercancel', endReload);
  }

  window.addEventListener('mousemove', (e) => {
    if (state.screen !== 'playing') return;
    if (document.pointerLockElement === canvas) {
      state.player.yaw -= e.movementX * 0.0024 * mouseSensitivity;
      state.player.pitch = Math.max(-1.15, Math.min(1.15, state.player.pitch - e.movementY * 0.0022 * mouseSensitivity));
    } else if (mouseDragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      state.player.yaw -= dx * 0.0042 * mouseSensitivity;
      state.player.pitch = Math.max(-1.15, Math.min(1.15, state.player.pitch - dy * 0.0038 * mouseSensitivity));
    }
  });

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (clusterInitialized) {
      positionMobileCluster(clusterAnchorX, clusterAnchorY, true);
    }
  };
  window.addEventListener('resize', onResize);

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (state.screen === 'playing') pauseGame();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.screen === 'playing') {
      pauseGame();
    }
  });

  // 10. Fixed-Step Simulation
  function stepSimulation(dt: number): void {
    worldElapsed += dt;
    world.updateProps(dt, worldElapsed);
    vfx.updateParticles(dt, world.getTerrainHeight);
    ui.tickFeedback(dt);

    if (state.screen === 'title') {
      titleOrbitTime += dt * 0.14;
      camera.position.set(
        Math.sin(titleOrbitTime) * 34,
        12.0 + Math.sin(titleOrbitTime * 1.4) * 1.4,
        Math.cos(titleOrbitTime) * 34
      );
      camera.lookAt(0, 2.0, -4);
      powerUps.update(dt, worldElapsed, 999, 0, 999, [], () => {});
      updateAnimals(
        animals,
        vfx.projectiles,
        powerUps.pickups,
        dt,
        999, 0, 999, 999, 0, 999,
        TIERS[0],
        world,
        { onAnimalShoot: () => {}, onAnimalBounce: () => {}, onAnimalSurprise: () => {} },
        scene
      );
      return;
    }

    if (state.screen !== 'playing') return;

    const tier = activeTier();
    const bCfg = BIOMES[selectedBiome];
    const ammoCfg = AMMO_CONFIGS[state.ammoId];
    state.elapsedTime += dt;
    state.timeRemaining = Math.max(0, state.timeRemaining - dt);
    if (state.timeRemaining <= 0) {
      finishRound('retreat');
      return;
    }

    // Tick active power-up timers
    if (state.powerUps.superBerry > 0) state.powerUps.superBerry = Math.max(0, state.powerUps.superBerry - dt);
    if (state.powerUps.rapidBlaster > 0) state.powerUps.rapidBlaster = Math.max(0, state.powerUps.rapidBlaster - dt);
    if (state.powerUps.turboHop > 0) state.powerUps.turboHop = Math.max(0, state.powerUps.turboHop - dt);

    updateBlasterPowerUpVisuals(worldElapsed);

    if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - dt);
    if (blasterRecoil > 0) blasterRecoil = Math.max(0, blasterRecoil - dt * 5.5);
    if (autoJumpCooldown > 0) autoJumpCooldown = Math.max(0, autoJumpCooldown - dt);

    if (reloadTimer > 0) {
      reloadTimer -= dt;
      if (reloadTimer <= 0) {
        const needed = ammoCfg.magSize - state.ammoMag;
        const take = Math.min(needed, state.ammoReserve);
        state.ammoMag += take;
        state.ammoReserve -= take;
      }
    }

    // Continuous firing while holding the mobile drag-to-aim Fire button
    if (touchFireHeld) {
      firePlayerBlaster();
    }

    // Read Keyboard + Hardware Gamepad axes
    let moveForward = 0;
    let moveRight = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveForward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveForward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveRight += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveRight -= 1;
    let wantJump = keys.has('Space') || touchJumpHeld;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads?.[0];
    if (pad) {
      if (Math.abs(pad.axes[0] ?? 0) > 0.18) moveRight += pad.axes[0];
      if (Math.abs(pad.axes[1] ?? 0) > 0.18) moveForward -= pad.axes[1];
      if (Math.abs(pad.axes[2] ?? 0) > 0.18) state.player.yaw -= pad.axes[2] * dt * 2.4 * mouseSensitivity;
      if (Math.abs(pad.axes[3] ?? 0) > 0.18) {
        state.player.pitch = Math.max(-1.15, Math.min(1.15, state.player.pitch - pad.axes[3] * dt * 2.0 * mouseSensitivity));
      }
      if (pad.buttons[0]?.pressed) wantJump = true;
      if (pad.buttons[7]?.pressed) firePlayerBlaster();
      if (pad.buttons[2]?.pressed) tryReload(false);
    }

    const len = Math.hypot(moveForward, moveRight);
    if (len > 1) {
      moveForward /= len;
      moveRight /= len;
    }

    const speedMult = state.powerUps.turboHop > 0 ? 1.45 : 1.0;
    const jumpMult = state.powerUps.turboHop > 0 ? 1.38 : 1.0;
    const walkSpeed = PLAYER_WALK_SPEED * speedMult;

    const sinY = Math.sin(state.player.yaw);
    const cosY = Math.cos(state.player.yaw);
    const vx = (-sinY * moveForward + cosY * moveRight) * walkSpeed;
    const vz = (-cosY * moveForward - sinY * moveRight) * walkSpeed;

    // Auto-jump when moving forward into low obstacles (logs, rocks, small ledges) or bounce mushrooms
    let triggeredAutoJump = false;
    if (!wantJump && state.player.grounded && autoJumpCooldown <= 0 && moveForward > 0.25) {
      const jumpSpeed = PLAYER_JUMP_SPEED * jumpMult;
      const maxClearHeight = (jumpSpeed * jumpSpeed) / (2 * GRAVITY) + 0.12;
      if (
        world.shouldAutoJump(
          state.player.x,
          state.player.y,
          state.player.z,
          vx,
          vz,
          PLAYER_RADIUS,
          maxClearHeight
        )
      ) {
        wantJump = true;
        triggeredAutoJump = true;
      }
    }

    if (wantJump && state.player.grounded) {
      playerVy = PLAYER_JUMP_SPEED * jumpMult;
      state.player.grounded = false;
      if (triggeredAutoJump) {
        autoJumpCooldown = 0.35;
      }
    }

    playerVy -= GRAVITY * dt;
    state.player.x += vx * dt;
    state.player.z += vz * dt;
    state.player.y += playerVy * dt;

    const resolved = world.resolveCircleCollisions(
      state.player.x,
      state.player.z,
      state.player.y,
      PLAYER_RADIUS,
      PLAYER_EYE_HEIGHT
    );
    state.player.x = resolved.x;
    state.player.z = resolved.z;

    const supportY = world.getSupportHeight(state.player.x, state.player.z, state.player.y);
    if (state.player.y <= supportY) {
      state.player.y = supportY;
      playerVy = 0;
      state.player.grounded = true;
    } else {
      state.player.grounded = false;
    }

    // Biome Bounce Pads check!
    for (const m of world.mushrooms) {
      const dist = Math.hypot(state.player.x - m.x, state.player.z - m.z);
      if (dist < m.radius + 0.25 && Math.abs(state.player.y - m.y) < 1.85 && playerVy <= 1.5) {
        playerVy = m.launchVy * (state.powerUps.turboHop > 0 ? 1.15 : 1.0);
        state.player.grounded = false;
        m.squish = 1.0;
        spatialAudio.playSpatialSfx('bounce', m.x, m.y + 0.8, m.z, { volume: 0.9 });
        ui.showToast(`${bCfg.bounceEmoji} ${bCfg.bounceLabel}`, 0.85);
        vfx.spawnSplatBurst(m.x, m.y + 1.4, m.z, 0xffe86e, 14);
        navigator.vibrate?.(20);
      }
    }

    // Power-Up Pickups (Player + AI Animals)
    powerUps.update(
      dt,
      worldElapsed,
      state.player.x,
      state.player.y,
      state.player.z,
      animals,
      (pickup) => {
        const cfg = POWERUP_CONFIGS[pickup.type];
        if (pickup.type === 'super_berry') {
          state.powerUps.superBerry = cfg.durationSec;
          // Bonus: if on Tier 1 ammo, upgrade to Tier 2 ammo!
          if (state.ammoTier === 1) {
            setPlayerAmmo(bCfg.ammoIds[1], true);
          }
        } else if (pickup.type === 'rapid_blaster') {
          state.powerUps.rapidBlaster = cfg.durationSec;
        } else if (pickup.type === 'turbo_hop') {
          state.powerUps.turboHop = cfg.durationSec;
        } else if (pickup.type === 'acorn_shield') {
          state.powerUps.acornShieldHp = ACORN_SHIELD_MAX;
          state.powerUps.acornShieldMax = ACORN_SHIELD_MAX;
        }
        spatialAudio.playSpatialSfx('powerup', pickup.x, pickup.y + 1.0, pickup.z, { volume: 0.95 });
        vfx.spawnSplatBurst(pickup.x, pickup.y + 1.0, pickup.z, cfg.colorHex, 20, 1.25);
        ui.showToast(`${cfg.emoji} ${cfg.name.toUpperCase()}! ${cfg.description}`, 1.9);
        navigator.vibrate?.(25);
      },
      (animal, pickup) => {
        const cfg = POWERUP_CONFIGS[pickup.type];
        applyPowerUpToAnimal(animal, pickup.type);
        spatialAudio.playSpatialSfx('powerup', pickup.x, pickup.y + 1.0, pickup.z, { volume: 0.72, rate: 1.08 });
        spatialAudio.playAnimalVoice(animal.species.archetype, 'alert', animal.x, animal.y + animal.height * 0.7, animal.z);
        vfx.spawnSplatBurst(pickup.x, pickup.y + 1.0, pickup.z, cfg.colorHex, 16, 1.1);
        const badge = animal.team === 'ally' ? '🔵 Ally' : '🔴 Rival';
        ui.showToast(`${badge} ${animal.species.name} grabbed ${cfg.emoji} ${cfg.name}!`, 1.5);
      },
      (pickup) => {
        const cfg = POWERUP_CONFIGS[pickup.type];
        vfx.spawnSplatBurst(pickup.x, pickup.y + 1.0, pickup.z, cfg.colorHex, 12, 0.9);
        spatialAudio.playSpatialSfx('powerup', pickup.x, pickup.y + 1.0, pickup.z, {
          volume: 0.44,
          rate: 1.35,
          maxDistance: 52,
        });
      }
    );
    state.powerUpsRemaining = powerUps.getRemainingCount();

    // Tiered Ammo Reload Nodes: walking into any node switches ammo & refills!
    let nearNodeAmmo: AmmoId | null = null;
    for (const b of world.bushes) {
      const dist = Math.hypot(state.player.x - b.x, state.player.z - b.z);
      if (dist < b.radius + 0.55) {
        nearNodeAmmo = b.ammoId;
        const isDifferentAmmo = b.ammoId !== state.ammoId;
        const needsRefill = state.ammoMag < ammoCfg.magSize || state.ammoReserve < ammoCfg.maxReserve;
        if (b.cooldown <= 0 && (isDifferentAmmo || needsRefill)) {
          b.cooldown = 5.5;
          tryReload(true, { x: b.x, y: b.y, z: b.z }, b.ammoId);
          vfx.spawnSplatBurst(b.x, b.y + 1.0, b.z, AMMO_CONFIGS[b.ammoId].splatHex, 14);
        }
      }
    }
    if (nearNodeAmmo && nearNodeAmmo === state.ammoId && state.ammoMag === state.ammoMagMax && state.ammoReserve === AMMO_CONFIGS[state.ammoId].maxReserve) {
      const curCfg = AMMO_CONFIGS[state.ammoId];
      ui.setPrompt(`${curCfg.emoji} ${curCfg.name} Canister Full!`);
    } else if (state.ammoMag === 0 && state.ammoReserve === 0) {
      ui.setPrompt(`🌿 Walk into a ${bCfg.nodeGenericName} to Refill!`);
    } else {
      ui.setPrompt(null);
    }

    // Camera, viewmodel bob, footsteps & recoil
    const speedMag = Math.hypot(vx, vz);
    if (state.player.grounded && speedMag > 0.5) {
      const prevBob = walkBobPhase;
      walkBobPhase += dt * (10.5 * speedMult);
      if (Math.floor(walkBobPhase / Math.PI) > Math.floor(prevBob / Math.PI)) {
        spatialAudio.playFootstep(state.player.x, state.player.y + 0.1, state.player.z, 0.18, 0.95 + Math.random() * 0.15);
      }
    }
    const bobY = Math.sin(walkBobPhase * 2) * 0.045 * Math.min(1, speedMag / walkSpeed);
    const bobX = Math.cos(walkBobPhase) * 0.025 * Math.min(1, speedMag / walkSpeed);

    const camX = state.player.x;
    const camZ = state.player.z;
    const camY = state.player.y + PLAYER_EYE_HEIGHT + bobY;

    camera.position.set(camX, camY, camZ);
    camera.rotation.set(state.player.pitch, state.player.yaw, 0, 'YXZ');

    spatialAudio.updateListener(camera, audioForwardVec, audioUpVec);
    spatialAudio.updateForestAmbience(dt, camX, camY, camZ);

    blasterPivot.position.set(
      0.36 + bobX,
      -0.32 + bobY * 0.5 - blasterRecoil * 0.04,
      -0.62 + blasterRecoil * 0.14
    );
    blasterPivot.rotation.set(blasterRecoil * 0.22, 0, 0);

    sunLight.position.set(state.player.x + 26, 48, state.player.z + 22);
    sunLight.target.position.set(state.player.x, 0, state.player.z);
    sunLight.target.updateMatrixWorld();

    // Update AI Animals
    updateAnimals(
      animals,
      vfx.projectiles,
      powerUps.pickups,
      dt,
      state.player.x,
      state.player.y + PLAYER_EYE_HEIGHT,
      state.player.z,
      camX,
      camY,
      camZ,
      tier,
      world,
      {
        onAnimalShoot: (animal, aimX, aimY, aimZ) => {
          const sx = animal.x;
          const sy = animal.y + animal.height * 0.65;
          const sz = animal.z;
          const dx = aimX - sx;
          const dy = aimY - sy;
          const dz = aimZ - sz;
          const dist = Math.max(0.5, Math.hypot(dx, dy, dz));
          const aAmmo = AMMO_CONFIGS[animal.ammoId];
          const spd = animal.team === 'ally' ? 28.0 : Math.min(25.0, aAmmo.projectileSpeed * 0.58);
          const tFlight = dist / spd;
          const isSuper = animal.powerUps.superBerry > 0;
          const tierDmgScale = animal.ammoTier === 3 ? 1.45 : animal.ammoTier === 2 ? 1.15 : 0.9;
          const baseDmg = (animal.team === 'ally' ? 16 : tier.aiDamage) * tierDmgScale;
          const dmg = Math.round(isSuper ? baseDmg * 2 : baseDmg);
          const projColor = isSuper
            ? 0xff2b5e
            : animal.team === 'ally'
              ? 0x26e3ff
              : aAmmo.splatHex;
          vfx.spawnProjectile(
            animal.team === 'ally' ? 'ally' : 'enemy',
            animal.ammoId,
            sx,
            sy,
            sz,
            (dx / dist) * spd,
            (dy / dist) * spd + 0.5 * GRAVITY * 0.35 * tFlight,
            (dz / dist) * spd,
            dmg,
            projColor,
            aAmmo.splatScale * (isSuper ? 1.35 : 1.0),
            animal.team === 'ally' ? aAmmo.splashRadius * 0.7 : 0,
            isSuper
          );
          spatialAudio.playSpatialSfx('shoot', sx, sy, sz, {
            volume: 0.72,
            rate: isSuper ? 0.85 : animal.team === 'ally' ? 1.35 : 1.15,
          });
        },
        onAnimalBounce: (animal) => {
          spatialAudio.playSpatialSfx('bounce', animal.x, animal.y + 0.5, animal.z, { volume: 0.75, rate: 1.15 });
          vfx.spawnSplatBurst(animal.x, animal.y + 0.4, animal.z, 0xffe86e, 8);
        },
        onAnimalSurprise: (animal) => {
          spatialAudio.playSpatialSfx('surprise', animal.x, animal.y + animal.height * 0.7, animal.z, { volume: 0.78, jitter: 0.1 });
          spatialAudio.playAnimalVoice(animal.species.archetype, 'alert', animal.x, animal.y + animal.height * 0.7, animal.z);
        },
        onAnimalVoice: (animal, mood) => {
          spatialAudio.playAnimalVoice(animal.species.archetype, mood, animal.x, animal.y + animal.height * 0.7, animal.z);
        },
        onAnimalStep: (animal) => {
          spatialAudio.playFootstep(animal.x, animal.y + 0.1, animal.z, 0.22, animal.species.scale > 1.1 ? 0.78 : 1.15);
        },
      },
      scene
    );

    state.allyCount = animals.filter((a) => a.team === 'ally' && a.state !== 'defeated' && !a.removed).length;

    // Update Projectiles, Hits, Splash Zones & Near-Miss Laughs!
    for (const p of vfx.projectiles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= GRAVITY * 0.35 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.rotation.x += dt * 10;
      p.mesh.rotation.z += dt * 8;

      const gy = world.getTerrainHeight(p.x, p.z);
      if (p.y <= gy + 0.12) {
        p.active = false;
        p.mesh.visible = false;
        vfx.spawnSplatBurst(p.x, gy + 0.18, p.z, p.colorHex, Math.round(12 * p.splatScale), p.splatScale);
        spatialAudio.playSpatialSfx('splat', p.x, gy + 0.2, p.z, { volume: 0.75, jitter: 0.12 });

        if ((p.owner === 'player' || p.owner === 'ally') && p.splashRadius > 0) {
          applySplashDamageToEnemies(p.x, gy + 0.2, p.z, p.splashRadius, p.damage, p.colorHex, p.owner, null, tier);
        }

        if (p.owner === 'player') {
          for (const a of animals) {
            if (a.team !== 'enemy' || a.state === 'defeated' || a.removed || p.nearMissedIds.has(a.id)) continue;
            const d = Math.hypot(p.x - a.x, p.z - a.z);
            if (d < 4.2 && d > p.splashRadius + a.radius && triggerAnimalLaugh(a)) {
              p.nearMissedIds.add(a.id);
              spatialAudio.playSpatialSfx('laugh', a.x, a.y + a.height * 0.7, a.z, { volume: 0.78, jitter: 0.12 });
              spatialAudio.playAnimalVoice(a.species.archetype, 'laugh', a.x, a.y + a.height * 0.7, a.z);
              break;
            }
          }
        }
        continue;
      }

      if (p.owner === 'player' || p.owner === 'ally') {
        let hitSomething = false;
        for (const a of animals) {
          if (a.team !== 'enemy' || a.state === 'defeated' || a.removed) continue;
          const dx = p.x - a.x;
          const dz = p.z - a.z;
          const distSq = dx * dx + dz * dz;
          const hitR = a.radius + (p.splatScale > 1.3 ? 0.65 : 0.48);
          if (distSq <= hitR * hitR && p.y >= a.y - 0.1 && p.y <= a.y + a.height + 0.55) {
            p.active = false;
            p.mesh.visible = false;
            hitSomething = true;
            vfx.spawnSplatBurst(p.x, p.y, p.z, p.colorHex, Math.round(20 * p.splatScale), p.splatScale);
            if (p.owner === 'player') ui.triggerHitMarker();
            spatialAudio.playSpatialSfx('splat', p.x, p.y, p.z, { volume: 0.9, jitter: 0.1 });

            const defeated = damageAnimal(a, p.damage, state.player.x, state.player.z, tier, () => {
              spatialAudio.playSpatialSfx('shield_hit', p.x, p.y, p.z, { volume: 0.85 });
              vfx.spawnSplatBurst(p.x, p.y, p.z, 0x38d9ff, 12);
            });
            if (defeated) {
              state.taggedCount += 1;
              state.remainingAnimals = Math.max(0, state.totalAnimals - state.taggedCount);
              state.score += 250 * tier.tier;
              spatialAudio.playSpatialSfx('defeat_pop', a.x, a.y + a.height * 0.7, a.z, { volume: 0.92 });
              spatialAudio.playAnimalVoice(a.species.archetype, 'defeat', a.x, a.y + a.height * 0.7, a.z);
              const byAlly = p.owner === 'ally' ? ' (Ally Assist!)' : '';
              ui.showToast(`${a.species.emoji} Tagged ${a.species.nickname} the ${a.species.name}!${byAlly} +${250 * tier.tier}`, 1.45);
            } else {
              if (p.owner === 'player') state.score += 25;
              spatialAudio.playSpatialSfx('giggle', a.x, a.y + a.height * 0.7, a.z, { volume: 0.62, jitter: 0.12 });
              spatialAudio.playAnimalVoice(a.species.archetype, 'hit', a.x, a.y + a.height * 0.7, a.z);
            }

            if (p.splashRadius > 0) {
              applySplashDamageToEnemies(p.x, p.y, p.z, p.splashRadius, p.damage, p.colorHex, p.owner, a.id, tier);
            }
            break;
          } else if (
            p.owner === 'player' &&
            !p.nearMissedIds.has(a.id) &&
            distSq <= 2.9 * 2.9 &&
            p.y >= a.y &&
            p.y <= a.y + a.height + 1.1
          ) {
            const movingAway = dx * p.vx + dz * p.vz > 0;
            if (movingAway) {
              p.nearMissedIds.add(a.id);
              if (triggerAnimalLaugh(a)) {
                spatialAudio.playSpatialSfx('laugh', a.x, a.y + a.height * 0.7, a.z, { volume: 0.78, jitter: 0.12 });
                spatialAudio.playAnimalVoice(a.species.archetype, 'laugh', a.x, a.y + a.height * 0.7, a.z);
              }
            }
          }
        }
        if (hitSomething) continue;
      } else {
        const dx = p.x - camX;
        const dz = p.z - camZ;
        if (
          dx * dx + dz * dz <= 0.85 * 0.85 &&
          p.y >= state.player.y &&
          p.y <= state.player.y + PLAYER_EYE_HEIGHT + 0.35
        ) {
          p.active = false;
          p.mesh.visible = false;
          let remainingDmg = p.damage;
          if (state.powerUps.acornShieldHp > 0) {
            const absorbed = Math.min(state.powerUps.acornShieldHp, remainingDmg);
            state.powerUps.acornShieldHp -= absorbed;
            remainingDmg -= absorbed;
            audio.playSfx('shield_hit');
            vfx.spawnSplatBurst(p.x, p.y, p.z, 0x38d9ff, 12);
            if (state.powerUps.acornShieldHp <= 0) {
              ui.showToast('🛡️ Acorn Shield Popped!', 1.0);
            }
          }
          if (remainingDmg > 0) {
            state.lives = Math.max(0, state.lives - remainingDmg);
            audio.playSfx('hurt');
            ui.triggerDamageFlash();
            navigator.vibrate?.(35);
            if (state.lives <= 0) {
              finishRound('retreat');
              return;
            }
          }
          continue;
        }

        for (const a of animals) {
          if (a.team !== 'ally' || a.state === 'defeated' || a.removed) continue;
          const adx = p.x - a.x;
          const adz = p.z - a.z;
          const hitR = a.radius + 0.45;
          if (adx * adx + adz * adz <= hitR * hitR && p.y >= a.y && p.y <= a.y + a.height + 0.4) {
            p.active = false;
            p.mesh.visible = false;
            vfx.spawnSplatBurst(p.x, p.y, p.z, p.colorHex, 12);
            spatialAudio.playSpatialSfx('splat', p.x, p.y, p.z, { volume: 0.72 });
            damageAnimal(a, p.damage, p.x, p.z, tier, () => {
              spatialAudio.playSpatialSfx('shield_hit', p.x, p.y, p.z, { volume: 0.75 });
              vfx.spawnSplatBurst(p.x, p.y, p.z, 0x38d9ff, 12);
            });
            spatialAudio.playAnimalVoice(a.species.archetype, 'hit', a.x, a.y + a.height * 0.7, a.z);
            break;
          }
        }
      }
    }

    // Update Line-of-Sight Radar
    const radarContacts: RadarContact[] = [];
    for (const a of animals) {
      if (a.removed || a.state === 'defeated') continue;
      const dx = a.x - camX;
      const dz = a.z - camZ;
      const dist = Math.hypot(dx, dz);
      if (dist > RADAR_SIGHT_RANGE) continue;

      const canSee =
        world.hasLineOfSight(camX, camY, camZ, a.x, a.y + a.height * 0.65, a.z) ||
        world.hasLineOfSight(camX, camY, camZ, a.x, a.y + a.height * 0.92, a.z);
      if (!canSee) continue;

      const relForward = dx * -sinY + dz * -cosY;
      const relRight = dx * cosY + dz * -sinY;
      radarContacts.push({ relRight, relForward, team: a.team });
    }
    state.radarVisibleCount = radarContacts.length;
    ui.updateRadar(radarContacts);

    // Check victory condition
    if (state.taggedCount >= state.totalAnimals) {
      const anyEnemyStillFading = animals.some((a) => a.team === 'enemy' && !a.removed);
      if (!anyEnemyStillFading) {
        finishRound('cleared');
        return;
      }
    }

    ui.updateHud(state, tier);
  }

  // 11. Spawn initial showcase critters & warm up WebGL2 shaders
  spawnRoundAnimals(TIERS[0], 0, 6);
  await warmupShaders({
    renderer,
    scene,
    camera,
    deferredObjects: [blasterPivot],
    textures: [groundTex, barkTex],
  });
  ui.setReady();

  // 12. Expose deterministic window.game handle
  window.game = {
    state,
    sim(seconds: number) {
      const steps = Math.max(1, Math.round(seconds * 60));
      const dt = seconds / steps;
      for (let i = 0; i < steps; i++) stepSimulation(dt);
    },
    pause: pauseGame,
    resume: resumeGame,
    startRound,
    setBiome: switchBiome,
    setSquadSizes(yourTeam: number, enemyTeam: number) {
      setTeamCounts(Math.max(0, yourTeam - 1), enemyTeam);
    },
    setTeamCounts,
    setMouseSensitivity,
    shoot: firePlayerBlaster,
    reload: () => tryReload(false),
    moveToNearestBush(tierFilter?: AmmoTier) {
      const b =
        (tierFilter ? world.bushes.find((bu) => bu.ammoTier === tierFilter) : world.bushes[0]) ??
        world.bushes[0];
      if (!b) return;
      state.player.x = b.x;
      state.player.z = b.z + 1.4;
      state.player.y = world.getSupportHeight(state.player.x, state.player.z, 2);
    },
    moveToNearestPowerUp() {
      const pu = powerUps.pickups.find((p) => p.active);
      if (!pu) return;
      state.player.x = pu.x;
      state.player.z = pu.z;
      state.player.y = pu.y;
    },
    aimAtNearestAnimal() {
      const a = animals.find((an) => an.team === 'enemy' && an.state !== 'defeated' && !an.removed);
      if (!a) return;
      const dx = a.x - state.player.x;
      const dz = a.z - state.player.z;
      const dy = a.y + a.height * 0.55 - (state.player.y + PLAYER_EYE_HEIGHT);
      state.player.yaw = Math.atan2(-dx, -dz);
      state.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
  };

  // 13. Main THREE.Timer loop
  const timer = new THREE.Timer();
  let accumulator = 0;
  const FIXED_DT = 1 / 60;

  function animate(now: number): void {
    requestAnimationFrame(animate);
    timer.update(now);
    const frameDt = Math.min(0.05, timer.getDelta());
    accumulator += frameDt;
    while (accumulator >= FIXED_DT) {
      stepSimulation(FIXED_DT);
      accumulator -= FIXED_DT;
    }
    world.syncSkyToCamera(camera.position.x, camera.position.y, camera.position.z);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

boot().catch((err) => {
  console.error('Berry Blaster Woods boot error:', err);
});
