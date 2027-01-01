import * as THREE from 'three';
import type { AmmoId, Projectile, ProjectileOwner, SplatParticle } from './types';
import { GRAVITY } from './config';
import { createDetailedAmmoMesh } from './ammoVisuals';

const MAX_PROJECTILES = 72;
const MAX_PARTICLES = 260;
const MAX_SPLASH_RINGS = 16;

interface SplashRing {
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
  mesh: THREE.Mesh;
}

export class VfxSystem {
  public projectiles: Projectile[] = [];
  private particles: SplatParticle[] = [];
  private splashRings: SplashRing[] = [];
  private splatInstanced: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private ammoTemplates = new Map<AmmoId, THREE.Group>();

  constructor(scene: THREE.Scene, _berryTemplate: THREE.Group) {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const container = new THREE.Group();
      container.visible = false;
      scene.add(container);
      this.projectiles.push({
        active: false,
        owner: 'player',
        ammoId: 'blueberry',
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        damage: 12,
        splashRadius: 0,
        colorHex: 0x3b66e8,
        splatScale: 1.0,
        isSuper: false,
        mesh: container,
        nearMissedIds: new Set<number>(),
      });
    }

    // Expanding splash-zone shockwave rings for Tier 2/3 & Super Charge splatter impacts!
    const ringGeo = new THREE.RingGeometry(0.62, 1.0, 24);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SPLASH_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff8c1a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.splashRings.push({ active: false, life: 0, maxLife: 0.42, maxRadius: 4, mesh });
    }

    const geo = new THREE.SphereGeometry(0.11, 8, 6);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.0,
    });
    this.splatInstanced = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.splatInstanced.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        scale: 0,
        colorHex: 0xff385c,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.splatInstanced.setMatrixAt(i, this.dummy.matrix);
      this.splatInstanced.setColorAt(i, this.tmpColor.setHex(0xff385c));
    }
    this.splatInstanced.instanceMatrix.needsUpdate = true;
    if (this.splatInstanced.instanceColor) {
      this.splatInstanced.instanceColor.needsUpdate = true;
    }
    scene.add(this.splatInstanced);
  }

  private getAmmoVisual(ammoId: AmmoId): THREE.Group {
    if (!this.ammoTemplates.has(ammoId)) {
      this.ammoTemplates.set(ammoId, createDetailedAmmoMesh(ammoId, 1.0));
    }
    return this.ammoTemplates.get(ammoId)!.clone();
  }

  public spawnProjectile(
    owner: ProjectileOwner,
    ammoId: AmmoId,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    damage: number,
    colorHex: number,
    splatScale = 1.0,
    splashRadius = 0,
    isSuper = false
  ): void {
    const slot = this.projectiles.find((p) => !p.active);
    if (!slot) return;

    // Swap child mesh only if ammoId changed or empty
    if (slot.mesh.children.length === 0 || slot.ammoId !== ammoId) {
      while (slot.mesh.children.length > 0) {
        slot.mesh.remove(slot.mesh.children[0]);
      }
      slot.mesh.add(this.getAmmoVisual(ammoId));
    }

    slot.active = true;
    slot.owner = owner;
    slot.ammoId = ammoId;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = 2.8;
    slot.damage = damage;
    slot.splashRadius = splashRadius;
    slot.colorHex = colorHex;
    slot.splatScale = splatScale;
    slot.isSuper = isSuper;
    slot.nearMissedIds.clear();
    slot.mesh.position.set(x, y, z);

    const baseScale = owner === 'player' ? 0.92 : 1.02;
    const sizeMult = (splatScale >= 1.6 ? 1.45 : splatScale >= 1.1 ? 1.15 : 0.92) * (isSuper ? 1.22 : 1.0);
    slot.mesh.scale.setScalar(baseScale * sizeMult);
    slot.mesh.visible = true;
  }

  public spawnSplashRing(x: number, y: number, z: number, radius: number, colorHex: number): void {
    const ring = this.splashRings.find((r) => !r.active);
    if (!ring) return;
    ring.active = true;
    ring.maxLife = 0.42;
    ring.life = ring.maxLife;
    ring.maxRadius = Math.max(1.2, radius);
    ring.mesh.position.set(x, y + 0.14, z);
    ring.mesh.scale.setScalar(0.35);
    const mat = ring.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.85;
    ring.mesh.visible = true;
  }

  public spawnSplatBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count = 16,
    scaleMult = 1.0
  ): void {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.28;
      p.y = y + (Math.random() - 0.5) * 0.28;
      p.z = z + (Math.random() - 0.5) * 0.28;
      const a = Math.random() * Math.PI * 2;
      const spd = (2.4 + Math.random() * 5.2) * Math.min(1.5, scaleMult);
      p.vx = Math.cos(a) * spd;
      p.vy = (2.2 + Math.random() * 4.5) * Math.min(1.35, scaleMult);
      p.vz = Math.sin(a) * spd;
      p.maxLife = 0.42 + Math.random() * 0.34;
      p.life = p.maxLife;
      p.scale = (0.7 + Math.random() * 1.1) * scaleMult;
      p.colorHex = colorHex;
      this.splatInstanced.setColorAt(i, this.tmpColor.setHex(colorHex));
      spawned++;
    }
    if (this.splatInstanced.instanceColor) {
      this.splatInstanced.instanceColor.needsUpdate = true;
    }
  }

  public clearAll(): void {
    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
      p.nearMissedIds.clear();
    }
    for (const r of this.splashRings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.splatInstanced.setMatrixAt(i, this.dummy.matrix);
    }
    this.splatInstanced.instanceMatrix.needsUpdate = true;
  }

  public updateParticles(dt: number, getTerrainHeight: (x: number, z: number) => number): void {
    for (const r of this.splashRings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      const sc = 0.35 + t * r.maxRadius;
      r.mesh.scale.setScalar(sc);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.8;
    }

    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.splatInstanced.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vy -= GRAVITY * 0.75 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const gy = getTerrainHeight(p.x, p.z) + 0.06;
      if (p.y < gy) {
        p.y = gy;
        p.vx *= 0.45;
        p.vz *= 0.45;
        p.vy = Math.abs(p.vy) * 0.25;
      }
      const ratio = p.life / p.maxLife;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.scale.setScalar(p.scale * Math.min(1, ratio * 1.4));
      this.dummy.updateMatrix();
      this.splatInstanced.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) {
      this.splatInstanced.instanceMatrix.needsUpdate = true;
    }
  }
}
