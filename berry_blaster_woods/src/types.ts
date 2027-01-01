import type * as THREE from 'three';

export type GameScreen = 'title' | 'playing' | 'paused' | 'gameover';
export type TeamMode = 'solo' | 'unbalanced' | 'squad';
export type AnimalTeam = 'enemy' | 'ally';
export type BiomeId = 'forest' | 'desert' | 'ocean' | 'tundra';
export type AmmoTier = 1 | 2 | 3;

export type AmmoId =
  | 'blueberry'
  | 'strawberry'
  | 'tangerine'
  | 'sand'
  | 'cactus_flower'
  | 'desert_rock'
  | 'seaweed'
  | 'shell'
  | 'ocean_rock'
  | 'snow'
  | 'ice'
  | 'tundra_rock';

export type ForestArchetype =
  | 'squirrel'
  | 'rabbit'
  | 'fox'
  | 'deer'
  | 'raccoon'
  | 'bear'
  | 'owl'
  | 'badger'
  | 'hedgehog'
  | 'chipmunk'
  | 'beaver'
  | 'skunk'
  | 'porcupine'
  | 'moose'
  | 'wolf'
  | 'lynx'
  | 'boar'
  | 'turkey'
  | 'duck'
  | 'frog';

export type DesertArchetype =
  | 'coyote'
  | 'roadrunner'
  | 'rattlesnake'
  | 'armadillo'
  | 'tortoise'
  | 'jackrabbit'
  | 'scorpion'
  | 'camel'
  | 'meerkat'
  | 'vulture';

export type OceanArchetype =
  | 'dolphin'
  | 'shark'
  | 'octopus'
  | 'sea_turtle'
  | 'clownfish'
  | 'crab'
  | 'stingray'
  | 'seahorse'
  | 'pufferfish'
  | 'seal';

export type TundraArchetype =
  | 'polar_bear'
  | 'arctic_fox'
  | 'penguin'
  | 'walrus'
  | 'snowy_owl'
  | 'caribou'
  | 'musk_ox'
  | 'narwhal'
  | 'arctic_hare'
  | 'puffin';

export type AnimalArchetype =
  | ForestArchetype
  | DesertArchetype
  | OceanArchetype
  | TundraArchetype;

export type AnimalAccessory = 'none';

export type PowerUpType = 'super_berry' | 'rapid_blaster' | 'acorn_shield' | 'turbo_hop';

export interface AmmoConfig {
  id: AmmoId;
  biome: BiomeId;
  tier: AmmoTier;
  name: string;
  tierLabel: string;
  emoji: string;
  colorHex: number;
  splatHex: number;
  cssColor: string;
  damage: number;
  fireCooldown: number;
  projectileSpeed: number;
  splashRadius: number;
  splatScale: number;
  magSize: number;
  maxReserve: number;
  nodeCount: number;
  nodeLabel: string;
}

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  subtitle: string;
  emoji: string;
  accentCss: string;
  bgCss: string;
  ammoIds: [AmmoId, AmmoId, AmmoId];
  bounceLabel: string;
  bounceEmoji: string;
  nodeGenericName: string;
  victoryTitle: string;
  skyZenith: string;
  skyHorizon: string;
  skyGround: string;
  fogColor: string;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  rimColor: number;
  rimIntensity: number;
}

export interface PowerUpConfig {
  type: PowerUpType;
  name: string;
  shortLabel: string;
  emoji: string;
  colorHex: number;
  cssColor: string;
  durationSec: number;
  description: string;
}

export interface ActivePowerUps {
  superBerry: number;
  rapidBlaster: number;
  turboHop: number;
  acornShieldHp: number;
  acornShieldMax: number;
}

export interface PowerUpPickup {
  id: number;
  type: PowerUpType;
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnTimer: number;
  popAnim: number;
  root: THREE.Group;
  coreMesh: THREE.Object3D;
  ringMesh: THREE.Mesh;
  labelSprite: THREE.Sprite;
}

export interface AnimalSpecies {
  id: string;
  biome: BiomeId;
  name: string;
  nickname: string;
  emoji: string;
  archetype: AnimalArchetype;
  furHex: number;
  bellyHex: number;
  accentHex: number;
  scale: number;
  speed: number;
  hopHeight: number;
  accessory: AnimalAccessory;
}

export interface TierConfig {
  tier: number;
  name: string;
  difficultyLabel: string;
  icon: string;
  playerMaxHp: number;
  animalMaxHp: number;
  squadMaxHp: number;
  animalCount: number;
  unbalancedCount: number;
  squadEnemyCount: number;
  squadAllyCount: number;
  timeLimitSec: number;
  canShootBack: boolean;
  aiShotInterval: number;
  aiDamage: number;
  usesCover: boolean;
  usesBouncePads: boolean;
  usesBushHeal: boolean;
  usesDodging: boolean;
  description: string;
}

export interface LogObstacle {
  x: number;
  z: number;
  yaw: number;
  halfLen: number;
  halfWidth: number;
  height: number;
  mesh: THREE.Object3D;
}

export interface BoulderCollider {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface PlatformBox {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  topY: number;
  mesh: THREE.Object3D;
}

export interface TreeCollider {
  x: number;
  z: number;
  radius: number;
}

export interface BounceMushroom {
  x: number;
  y: number;
  z: number;
  radius: number;
  launchVy: number;
  mesh: THREE.Object3D;
  ringMesh: THREE.Mesh;
  squish: number;
}

export interface BerryBush {
  x: number;
  y: number;
  z: number;
  radius: number;
  cooldown: number;
  ammoId: AmmoId;
  ammoTier: AmmoTier;
  mesh: THREE.Object3D;
  berryMeshes: THREE.Object3D[];
  glowRing: THREE.Mesh;
}

export type FaceMood = 'happy' | 'alert' | 'hit' | 'puffy_panic' | 'laugh' | 'surprised';

export interface AnimalEntity {
  id: number;
  team: AnimalTeam;
  species: AnimalSpecies;
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  headPivot: THREE.Object3D;
  ears: THREE.Object3D[];
  legs: THREE.Object3D[];
  tail: THREE.Object3D | null;
  teamFlag: THREE.Object3D | null;
  facePlane: THREE.Mesh;
  faceMood: FaceMood;
  hpBarSprite: THREE.Sprite;
  hpBarCanvas: HTMLCanvasElement;
  hpBarTex: THREE.CanvasTexture;
  emoteSprite: THREE.Sprite;
  emoteCanvas: HTMLCanvasElement;
  emoteTex: THREE.CanvasTexture;
  emoteTimer: number;
  contactShadow: THREE.Mesh;
  shieldBubble: THREE.Mesh;
  powerUpAura: THREE.Mesh;
  powerUpHalo: THREE.Mesh;
  powerUpOrbs: THREE.Group;
  powerUpOrbMeshes: THREE.Mesh[];
  powerUpBadgeSprite: THREE.Sprite;
  powerUpBadgeCanvas: HTMLCanvasElement;
  powerUpBadgeTex: THREE.CanvasTexture;
  lastPowerUpBadgeKey: string;
  powerUps: ActivePowerUps;
  ammoId: AmmoId;
  ammoTier: AmmoTier;
  targetPowerUpId: number | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  radius: number;
  height: number;
  state: 'wander' | 'graze' | 'startle' | 'cover' | 'peek' | 'strafe' | 'flank' | 'bush_heal' | 'powerup' | 'defeated';
  stateTimer: number;
  targetX: number;
  targetZ: number;
  coverX: number;
  coverZ: number;
  peekSide: number;
  flankSign: number;
  shotCooldown: number;
  ammoLeft: number;
  hitFlash: number;
  reactionTimer: number;
  laughCooldown: number;
  surpriseCooldown: number;
  dodgeCooldown: number;
  sawPlayerLastTick: boolean;
  defeatTimer: number;
  removed: boolean;
  animPhase: number;
  hopTimer: number;
  voiceTimer: number;
  stepPhase: number;
  stuckTimer: number;
  avoidDir: number;
  avoidTimer: number;
  lastX: number;
  lastZ: number;
  detourX: number | null;
  detourZ: number | null;
  detourTimer: number;
  steerDirX: number;
  steerDirZ: number;
  progressCheckX: number;
  progressCheckZ: number;
  progressCheckTimer: number;
  climbingPadTarget: { padX: number; padZ: number; destX: number; destZ: number; destY: number } | null;
  materials: THREE.MeshStandardMaterial[];
}

export type ProjectileOwner = 'player' | 'ally' | 'enemy';

export interface Projectile {
  active: boolean;
  owner: ProjectileOwner;
  ammoId: AmmoId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  damage: number;
  splashRadius: number;
  colorHex: number;
  splatScale: number;
  isSuper: boolean;
  mesh: THREE.Group;
  nearMissedIds: Set<number>;
}

export interface SplatParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  colorHex: number;
}

export interface GameStateSnapshot {
  screen: GameScreen;
  biome: BiomeId;
  tier: number;
  teamMode: TeamMode;
  ammoId: AmmoId;
  ammoTier: AmmoTier;
  score: number;
  lives: number;
  maxLives: number;
  ammoMag: number;
  ammoMagMax: number;
  ammoReserve: number;
  remainingAnimals: number;
  totalAnimals: number;
  allyCount: number;
  squadPlayerTeamSize: number;
  squadEnemyTeamSize: number;
  taggedCount: number;
  timeRemaining: number;
  elapsedTime: number;
  outcome: 'none' | 'cleared' | 'retreat';
  mouseSensitivity: number;
  powerUps: ActivePowerUps;
  powerUpsRemaining: number;
  radarVisibleCount: number;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    grounded: boolean;
  };
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startRound(tier?: number, teamMode?: TeamMode, biome?: BiomeId): void;
  setBiome(biome: BiomeId): void;
  setSquadSizes(yourTeam: number, enemyTeam: number): void;
  setTeamCounts(allies: number, enemies: number): void;
  setMouseSensitivity(value: number): void;
  shoot(): void;
  reload(): void;
  moveToNearestBush(tier?: AmmoTier): void;
  moveToNearestPowerUp(): void;
  aimAtNearestAnimal(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}
