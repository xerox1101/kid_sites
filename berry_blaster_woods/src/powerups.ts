import * as THREE from 'three';
import { POWERUP_CONFIGS, POWERUP_RESPAWN_SEC } from './config';
import type { AnimalEntity, PowerUpPickup, PowerUpType } from './types';
import type { ForestWorld } from './world';

function makeLabelTexture(type: PowerUpType): THREE.CanvasTexture {
  const cfg = POWERUP_CONFIGS[type];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 76;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(14, 30, 18, 0.86)';
  ctx.strokeStyle = cfg.cssColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "Varela Round", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${cfg.emoji} ${cfg.name}`, canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PowerUpSystem {
  public pickups: PowerUpPickup[] = [];
  private labelTextures: Partial<Record<PowerUpType, THREE.CanvasTexture>> = {};

  constructor(scene: THREE.Scene, powerupTemplate: THREE.Group, world: ForestWorld) {
    const ringGeo = new THREE.RingGeometry(0.85, 1.25, 24);
    ringGeo.rotateX(-Math.PI / 2);

    const spawns = world.powerUpSpawns;

    spawns.forEach((sp, idx) => {
      const cfg = POWERUP_CONFIGS[sp.type];
      if (!this.labelTextures[sp.type]) {
        this.labelTextures[sp.type] = makeLabelTexture(sp.type);
      }

      const y = sp.onPlatform
        ? world.getSupportHeight(sp.x, sp.z, 10)
        : world.getTerrainHeight(sp.x, sp.z);

      const root = new THREE.Group();
      root.position.set(sp.x, y, sp.z);

      const coreMesh = powerupTemplate.clone();
      coreMesh.position.y = 0.55;
      coreMesh.scale.setScalar(1.1);
      coreMesh.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          if (m.name === 'PowerupCore') {
            mat.color.setHex(cfg.colorHex);
            mat.emissive.setHex(cfg.colorHex);
            mat.emissiveIntensity = 0.72;
          } else {
            mat.emissive.setHex(cfg.colorHex);
            mat.emissiveIntensity = 0.35;
          }
          m.material = mat;
        }
      });
      root.add(coreMesh);

      const ringMesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: cfg.colorHex,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ringMesh.position.y = 0.08;
      root.add(ringMesh);

      const labelSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.labelTextures[sp.type],
          transparent: true,
          depthTest: true,
          depthWrite: false,
        })
      );
      labelSprite.position.set(0, 2.35, 0);
      labelSprite.scale.set(2.2, 0.65, 1);
      root.add(labelSprite);

      scene.add(root);

      this.pickups.push({
        id: idx + 1,
        type: sp.type,
        x: sp.x,
        y,
        z: sp.z,
        active: true,
        respawnTimer: 0,
        popAnim: 0,
        root,
        coreMesh,
        ringMesh,
        labelSprite,
      });
    });
  }

  public resetAll(): void {
    for (const p of this.pickups) {
      p.active = true;
      p.respawnTimer = 0;
      p.popAnim = 0;
      p.root.visible = true;
      p.root.scale.setScalar(1);
    }
  }

  public reposition(world: ForestWorld): void {
    const spawns = world.powerUpSpawns;
    this.pickups.forEach((p, idx) => {
      const sp = spawns[idx % spawns.length];
      if (sp) {
        p.x = sp.x;
        p.z = sp.z;
      }
      const y = sp?.onPlatform
        ? world.getSupportHeight(p.x, p.z, 10)
        : world.getTerrainHeight(p.x, p.z);
      p.y = y;
      p.root.position.set(p.x, y, p.z);
    });
  }

  public getRemainingCount(): number {
    let activeCount = 0;
    for (const p of this.pickups) {
      if (p.active) activeCount += 1;
    }
    return activeCount;
  }

  private consumePickup(p: PowerUpPickup): void {
    p.active = false;
    p.root.visible = false;
    p.respawnTimer = POWERUP_RESPAWN_SEC;
    p.popAnim = 0;
  }

  public update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    animals: AnimalEntity[],
    onPlayerCollect: (pickup: PowerUpPickup) => void,
    onAnimalCollect?: (animal: AnimalEntity, pickup: PowerUpPickup) => void,
    onRespawn?: (pickup: PowerUpPickup) => void
  ): void {
    for (const p of this.pickups) {
      if (!p.active) {
        if (p.respawnTimer > 0) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.active = true;
            p.respawnTimer = 0;
            p.popAnim = 1.0;
            p.root.visible = true;
            p.root.scale.setScalar(0.2);
            onRespawn?.(p);
          }
        }
        continue;
      }

      // Subtle pop-in bounce animation on respawn
      if (p.popAnim > 0) {
        p.popAnim = Math.max(0, p.popAnim - dt * 2.8);
        const t = 1 - p.popAnim;
        const sc = t < 0.7 ? 0.2 + (t / 0.7) * 0.98 : 1.18 - ((t - 0.7) / 0.3) * 0.18;
        p.root.scale.setScalar(Math.max(0.2, sc));
      } else {
        p.root.scale.setScalar(1);
      }

      // Spin & gentle levitation bob
      p.coreMesh.rotation.y = elapsed * 1.9 + p.id;
      p.coreMesh.position.y = 0.62 + Math.sin(elapsed * 3.0 + p.id) * 0.18;
      const pulse = 1.0 + Math.sin(elapsed * 4.2 + p.id) * 0.1;
      p.ringMesh.scale.setScalar(pulse);
      (p.ringMesh.material as THREE.MeshBasicMaterial).opacity =
        0.45 + Math.sin(elapsed * 4.2 + p.id) * 0.2;

      // Player pickup check
      const dist = Math.hypot(playerX - p.x, playerZ - p.z);
      if (dist < 1.85 && Math.abs(playerY - p.y) < 2.2) {
        this.consumePickup(p);
        onPlayerCollect(p);
        continue;
      }

      // AI Animal pickup check
      if (onAnimalCollect) {
        for (const a of animals) {
          if (a.removed || a.state === 'defeated') continue;
          const adist = Math.hypot(a.x - p.x, a.z - p.z);
          if (adist < 1.85 + a.radius * 0.45 && Math.abs(a.y - p.y) < 2.2) {
            this.consumePickup(p);
            onAnimalCollect(a, p);
            break;
          }
        }
      }
    }
  }
}
