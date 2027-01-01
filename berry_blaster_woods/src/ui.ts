import {
  ALLY_COUNT_DEFAULT,
  ALLY_COUNT_MAX,
  ALLY_COUNT_MIN,
  AMMO_CONFIGS,
  BIOME_ORDER,
  BIOMES,
  ENEMY_COUNT_DEFAULT,
  ENEMY_COUNT_MAX,
  ENEMY_COUNT_MIN,
  MOUSE_SENSITIVITY_DEFAULT,
  MOUSE_SENSITIVITY_MAX,
  MOUSE_SENSITIVITY_MIN,
  MOUSE_SENSITIVITY_PRESETS,
  POWERUP_CONFIGS,
  RADAR_SIGHT_RANGE,
  SPECIES_BY_BIOME,
  TIERS,
} from './config';
import type { AnimalTeam, BiomeId, GameStateSnapshot, TierConfig } from './types';

export interface RadarContact {
  relRight: number;
  relForward: number;
  team: AnimalTeam;
}

export interface UiCallbacks {
  onSelectBiome(biome: BiomeId): void;
  onSelectTier(tier: number): void;
  onChangeTeamCounts(allies: number, enemies: number): void;
  onChangeMouseSensitivity(value: number): void;
  onStartRound(): void;
  onResume(): void;
  onRestart(): void;
  onReturnMenu(): void;
  onNextTier(): void;
  onToggleMute(): boolean;
  onPause(): void;
  onToggleRosterSpecies(id: string): void;
  onSelectAllRoster(): void;
  onDeselectAllRoster(): void;
  onUiClick(): void;
}

export class GameUI {
  private titleScreen = document.getElementById('title-screen')!;
  private titleSubtitle = document.getElementById('title-subtitle')!;
  private rosterModal = document.getElementById('roster-modal')!;
  private rosterTitle = document.getElementById('roster-title')!;
  private hud = document.getElementById('hud')!;
  private pauseOverlay = document.getElementById('pause-overlay')!;
  private gameoverOverlay = document.getElementById('gameover-overlay')!;

  private biomeGrid = document.getElementById('biome-grid')!;
  private tierGrid = document.getElementById('tier-grid')!;
  private alliesSlider = document.getElementById('allies-slider') as HTMLInputElement;
  private enemiesSlider = document.getElementById('enemies-slider') as HTMLInputElement;
  private alliesReadout = document.getElementById('allies-readout')!;
  private enemiesReadout = document.getElementById('enemies-readout')!;
  private sensSliders: HTMLInputElement[] = [];
  private sensReadouts: HTMLElement[] = [];
  private sensPresetBtns: HTMLButtonElement[] = [];
  private rosterGrid = document.getElementById('roster-grid')!;
  private btnStart = document.getElementById('btn-start') as HTMLButtonElement;
  private btnRoster = document.getElementById('btn-roster') as HTMLButtonElement;
  private btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  private btnNextTier = document.getElementById('btn-next-tier') as HTMLButtonElement;

  private hudTierIcon = document.getElementById('hud-tier-icon')!;
  private hudTierName = document.getElementById('hud-tier-name')!;
  private hudRemaining = document.getElementById('hud-remaining')!;
  private hudAllyPill = document.getElementById('hud-ally-pill')!;
  private hudAllies = document.getElementById('hud-allies')!;
  private hudTimer = document.getElementById('hud-timer')!;
  private hudScore = document.getElementById('hud-score')!;
  private hudHpText = document.getElementById('hud-hp-text')!;
  private hudHpBar = document.getElementById('hud-hp-bar')!;
  private hudShieldTrack = document.getElementById('hud-shield-track')!;
  private hudShieldBar = document.getElementById('hud-shield-bar')!;
  private hudAmmoName = document.getElementById('hud-ammo-name')!;
  private hudAmmoHint = document.getElementById('hud-ammo-hint')!;
  private hudAmmoMag = document.getElementById('hud-ammo-mag')!;
  private hudAmmoRes = document.getElementById('hud-ammo-res')!;
  private powerupBar = document.getElementById('powerup-bar')!;
  private radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement;
  private radarCtx = (document.getElementById('radar-canvas') as HTMLCanvasElement).getContext('2d')!;

  private crosshair = document.getElementById('crosshair')!;
  private toastBanner = document.getElementById('toast-banner')!;
  private actionPrompt = document.getElementById('action-prompt')!;
  private damageFlash = document.getElementById('damage-flash')!;
  private controlsHint = document.getElementById('controls-hint')!;

  private goTitle = document.getElementById('go-title')!;
  private goStars = document.getElementById('go-stars')!;
  private goSubtitle = document.getElementById('go-subtitle')!;
  private goTagged = document.getElementById('go-tagged')!;
  private goTime = document.getElementById('go-time')!;
  private goTimeBonus = document.getElementById('go-time-bonus')!;
  private goBest = document.getElementById('go-best')!;
  private goTotal = document.getElementById('go-total')!;

  private toastTimer = 0;
  private hitTimer = 0;
  private flashTimer = 0;
  private allyCount = ALLY_COUNT_DEFAULT;
  private enemyCount = ENEMY_COUNT_DEFAULT;

  constructor(
    private cb: UiCallbacks,
    selectedRoster: Set<string>,
    initialBiome: BiomeId,
    initialTier: number,
    initialAllies = ALLY_COUNT_DEFAULT,
    initialEnemies = ENEMY_COUNT_DEFAULT,
    initialMouseSensitivity = MOUSE_SENSITIVITY_DEFAULT
  ) {
    this.allyCount = initialAllies;
    this.enemyCount = initialEnemies;
    this.buildBiomeButtons(initialBiome);
    this.buildTierButtons(initialTier);
    this.setupTeamSliders(initialAllies, initialEnemies);
    this.setupSensitivityControls(initialMouseSensitivity);
    this.buildRosterGrid(selectedRoster, initialBiome);
    this.updateControlCopy();

    this.btnStart.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onStartRound();
    });
    this.btnRoster.addEventListener('click', () => {
      this.cb.onUiClick();
      this.rosterModal.classList.remove('hidden');
    });
    document.getElementById('btn-roster-close')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.rosterModal.classList.add('hidden');
    });
    document.getElementById('btn-roster-all')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onSelectAllRoster();
    });
    document.getElementById('btn-roster-none')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onDeselectAllRoster();
    });

    document.getElementById('btn-pause')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onPause();
    });
    this.btnMute.addEventListener('click', () => {
      const muted = this.cb.onToggleMute();
      this.btnMute.textContent = muted ? '🔇' : '🔊';
    });

    document.getElementById('btn-resume')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onResume();
    });
    document.getElementById('btn-pause-restart')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onRestart();
    });
    document.getElementById('btn-pause-menu')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onReturnMenu();
    });

    this.btnNextTier.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onNextTier();
    });
    document.getElementById('btn-play-again')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onRestart();
    });
    document.getElementById('btn-go-menu')!.addEventListener('click', () => {
      this.cb.onUiClick();
      this.cb.onReturnMenu();
    });
  }

  private buildBiomeButtons(selectedBiome: BiomeId): void {
    this.biomeGrid.innerHTML = '';
    for (const id of BIOME_ORDER) {
      const b = BIOMES[id];
      const ammoEmojis = b.ammoIds.map((aid) => AMMO_CONFIGS[aid].emoji).join(' ');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'biome-btn' + (id === selectedBiome ? ' selected' : '');
      btn.dataset.biome = id;
      btn.innerHTML = `
        <span class="biome-icon">${b.emoji}</span>
        <span class="biome-name">${b.name}</span>
        <span class="biome-ammo">${ammoEmojis}</span>
      `;
      btn.addEventListener('click', () => {
        this.cb.onUiClick();
        this.cb.onSelectBiome(id);
        this.highlightBiome(id);
      });
      this.biomeGrid.appendChild(btn);
    }
    this.highlightBiome(selectedBiome);
  }

  public highlightBiome(biome: BiomeId): void {
    const btns = this.biomeGrid.querySelectorAll<HTMLButtonElement>('.biome-btn');
    btns.forEach((b) => {
      b.classList.toggle('selected', b.dataset.biome === biome);
    });
    const cfg = BIOMES[biome];
    this.titleSubtitle.textContent = cfg.subtitle;
    document.body.style.background = cfg.bgCss;
  }

  private setupTeamSliders(initialAllies: number, initialEnemies: number): void {
    this.alliesSlider.min = String(ALLY_COUNT_MIN);
    this.alliesSlider.max = String(ALLY_COUNT_MAX);
    this.alliesSlider.step = '1';

    this.enemiesSlider.min = String(ENEMY_COUNT_MIN);
    this.enemiesSlider.max = String(ENEMY_COUNT_MAX);
    this.enemiesSlider.step = '1';

    this.alliesSlider.addEventListener('input', () => {
      const val = Math.round(Number(this.alliesSlider.value));
      if (Number.isFinite(val)) {
        this.updateTeamCounts(val, this.enemyCount);
        this.cb.onChangeTeamCounts(this.allyCount, this.enemyCount);
      }
    });

    this.enemiesSlider.addEventListener('input', () => {
      const val = Math.round(Number(this.enemiesSlider.value));
      if (Number.isFinite(val)) {
        this.updateTeamCounts(this.allyCount, val);
        this.cb.onChangeTeamCounts(this.allyCount, this.enemyCount);
      }
    });

    this.updateTeamCounts(initialAllies, initialEnemies);
  }

  public updateTeamCounts(allies: number, enemies: number): void {
    this.allyCount = Math.max(ALLY_COUNT_MIN, Math.min(ALLY_COUNT_MAX, Math.round(allies)));
    this.enemyCount = Math.max(ENEMY_COUNT_MIN, Math.min(ENEMY_COUNT_MAX, Math.round(enemies)));

    this.alliesSlider.value = String(this.allyCount);
    this.enemiesSlider.value = String(this.enemyCount);

    this.alliesReadout.textContent =
      this.allyCount === 0
        ? '0 (Solo)'
        : this.allyCount === 1
          ? '1 Ally'
          : `${this.allyCount} Allies`;
    this.enemiesReadout.textContent =
      this.enemyCount === 1 ? '1 Enemy' : `${this.enemyCount} Enemies`;
  }

  private setupSensitivityControls(initialValue: number): void {
    this.sensSliders = Array.from(document.querySelectorAll<HTMLInputElement>('.sens-slider'));
    this.sensReadouts = Array.from(document.querySelectorAll<HTMLElement>('.sens-readout'));
    this.sensPresetBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.sens-preset-btn'));

    for (const slider of this.sensSliders) {
      slider.min = String(MOUSE_SENSITIVITY_MIN);
      slider.max = String(MOUSE_SENSITIVITY_MAX);
      slider.step = '0.05';
      slider.addEventListener('input', () => {
        const val = Number(slider.value);
        if (Number.isFinite(val)) {
          this.updateMouseSensitivity(val);
          this.cb.onChangeMouseSensitivity(val);
        }
      });
    }

    for (const btn of this.sensPresetBtns) {
      btn.addEventListener('click', () => {
        this.cb.onUiClick();
        const presetId = btn.dataset.preset;
        const preset = MOUSE_SENSITIVITY_PRESETS.find((p) => p.id === presetId);
        if (preset) {
          this.updateMouseSensitivity(preset.value);
          this.cb.onChangeMouseSensitivity(preset.value);
        }
      });
    }

    this.updateMouseSensitivity(initialValue);
  }

  public updateMouseSensitivity(value: number): void {
    const clamped = Math.max(MOUSE_SENSITIVITY_MIN, Math.min(MOUSE_SENSITIVITY_MAX, Math.round(value * 20) / 20));
    const pct = Math.round(clamped * 100);
    const label =
      clamped <= 0.6
        ? '🐢 Slow'
        : clamped <= 1.25
          ? '🦊 Medium'
          : '🐇 Fast';

    for (const slider of this.sensSliders) {
      slider.value = clamped.toFixed(2);
    }
    for (const readout of this.sensReadouts) {
      readout.textContent = `${pct}% (${label})`;
    }
    for (const btn of this.sensPresetBtns) {
      const preset = MOUSE_SENSITIVITY_PRESETS.find((p) => p.id === btn.dataset.preset);
      const isMatch = preset ? Math.abs(clamped - preset.value) < 0.03 : false;
      btn.classList.toggle('selected', isMatch);
    }
  }

  private updateControlCopy(): void {
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    if (isTouch) {
      this.controlsHint.textContent =
        'Left Stick: Move • Right Stick: Aim & Tap to Shoot • BLAST: Rapid Fire • Walk Into Nodes to Refill!';
      document.querySelectorAll<HTMLElement>('.sens-title').forEach((el) => {
        el.textContent = '🎯 Aim Speed';
      });
    }
  }

  public setReady(): void {
    this.btnStart.disabled = false;
    this.btnStart.setAttribute('data-gate', 'ready');
    this.btnStart.textContent = '🍓 PLAY NOW!';
  }

  private buildTierButtons(selectedTier: number): void {
    this.tierGrid.innerHTML = '';
    for (const t of TIERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tier-btn' + (t.tier === selectedTier ? ' selected' : '');
      btn.dataset.tier = String(t.tier);
      btn.innerHTML = `
        <span class="tier-icon">${t.icon}</span>
        <span class="tier-name">Tier ${t.tier}: ${t.name}</span>
        <span class="tier-meta">${t.difficultyLabel} AI</span>
      `;
      btn.addEventListener('click', () => {
        this.cb.onUiClick();
        this.cb.onSelectTier(t.tier);
        this.highlightTier(t.tier);
      });
      this.tierGrid.appendChild(btn);
    }
  }

  public highlightTier(tier: number): void {
    const btns = this.tierGrid.querySelectorAll<HTMLButtonElement>('.tier-btn');
    btns.forEach((b) => {
      b.classList.toggle('selected', Number(b.dataset.tier) === tier);
    });
  }

  public buildRosterGrid(selected: Set<string>, biome: BiomeId): void {
    const biomeSpecies = SPECIES_BY_BIOME[biome];
    const bCfg = BIOMES[biome];
    this.rosterTitle.textContent = `${bCfg.emoji} Pick Your ${bCfg.name} Critters (${biomeSpecies.length})`;

    this.rosterGrid.innerHTML = '';
    let selectedCount = 0;
    for (const sp of biomeSpecies) {
      const isSel = selected.has(sp.id);
      if (isSel) selectedCount += 1;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'critter-chip' + (isSel ? ' selected' : '');
      chip.innerHTML = `<span class="critter-emoji">${sp.emoji}</span><span><strong>${sp.name}</strong><br><small style="opacity:0.78">${sp.nickname}</small></span>`;
      chip.addEventListener('click', () => {
        this.cb.onUiClick();
        this.cb.onToggleRosterSpecies(sp.id);
      });
      this.rosterGrid.appendChild(chip);
    }
    this.btnRoster.textContent =
      selectedCount === 0
        ? `${bCfg.emoji} Critters (Random)`
        : `${bCfg.emoji} Critters (${selectedCount}/${biomeSpecies.length})`;
  }

  public setScreen(screen: GameStateSnapshot['screen']): void {
    this.titleScreen.classList.toggle('hidden', screen !== 'title');
    this.hud.classList.toggle('hidden', screen !== 'playing' && screen !== 'paused');
    this.pauseOverlay.classList.toggle('hidden', screen !== 'paused');
    this.gameoverOverlay.classList.toggle('hidden', screen !== 'gameover');
    if (screen !== 'title') {
      this.rosterModal.classList.add('hidden');
    }
  }

  public showToast(text: string, duration = 1.4): void {
    this.toastBanner.textContent = text;
    this.toastBanner.classList.add('show');
    this.toastTimer = duration;
  }

  public setPrompt(text: string | null): void {
    if (text) {
      this.actionPrompt.textContent = text;
      this.actionPrompt.classList.remove('hidden');
    } else {
      this.actionPrompt.classList.add('hidden');
    }
  }

  public triggerHitMarker(): void {
    this.crosshair.classList.add('hit');
    this.hitTimer = 0.14;
  }

  public triggerDamageFlash(): void {
    this.damageFlash.style.opacity = '1';
    this.flashTimer = 0.22;
  }

  public tickFeedback(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastBanner.classList.remove('show');
    }
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      if (this.hitTimer <= 0) this.crosshair.classList.remove('hit');
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.damageFlash.style.opacity = '0';
    }
  }

  /** Draw the kid-friendly circular Line-of-Sight Radar (only visible contacts!). */
  public updateRadar(contacts: RadarContact[]): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radius = Math.min(cx, cy) - 5;

    ctx.clearRect(0, 0, w, h);

    const bgGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    bgGrad.addColorStop(0, 'rgba(26, 70, 40, 0.86)');
    bgGrad.addColorStop(1, 'rgba(10, 30, 18, 0.92)');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius - 2, -Math.PI * 0.5 - 0.62, -Math.PI * 0.5 + 0.62);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 240, 150, 0.14)';
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(170, 235, 180, 0.24)';
    ctx.lineWidth = 1.2;
    for (const frac of [0.38, 0.72]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, cy - radius + 4);
    ctx.lineTo(cx, cy + radius - 4);
    ctx.moveTo(cx - radius + 4, cy);
    ctx.lineTo(cx + radius - 4, cy);
    ctx.stroke();

    const maxDrawR = radius - 9;
    for (const c of contacts) {
      const nx = c.relRight / RADAR_SIGHT_RANGE;
      const ny = c.relForward / RADAR_SIGHT_RANGE;
      const mag = Math.hypot(nx, ny);
      const clampedMag = Math.min(1, mag);
      const scale = mag > 1e-4 ? clampedMag / mag : 0;
      const px = cx + nx * scale * maxDrawR;
      const py = cy - ny * scale * maxDrawR;

      ctx.beginPath();
      ctx.arc(px, py, c.team === 'ally' ? 5.2 : 5.6, 0, Math.PI * 2);
      ctx.fillStyle = c.team === 'ally' ? '#38e6ff' : '#ff4d42';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = c.team === 'ally' ? '#082a38' : '#3a0a08';
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5.5, 5.5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5.5, 5.5);
    ctx.closePath();
    ctx.fillStyle = '#ffe875';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#1b2b18';
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 224, 125, 0.85)';
    ctx.stroke();
  }

  public updateHud(state: GameStateSnapshot, tier: TierConfig): void {
    const bCfg = BIOMES[state.biome];
    const ammoCfg = AMMO_CONFIGS[state.ammoId];

    this.hudTierIcon.textContent = bCfg.emoji;
    this.hudTierName.innerHTML = `<span class="hud-biome-label">${bCfg.name} • </span><span class="hud-tier-full">Tier ${tier.tier}</span><span class="hud-tier-compact">T${tier.tier}</span>`;
    this.hudRemaining.textContent = `${state.remainingAnimals}/${state.totalAnimals}`;

    if (state.teamMode === 'squad') {
      this.hudAllyPill.classList.remove('hidden');
      this.hudAllies.textContent = String(state.allyCount);
    } else {
      this.hudAllyPill.classList.add('hidden');
    }

    const secs = Math.max(0, Math.ceil(state.timeRemaining));
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    this.hudTimer.textContent = `${m}:${s < 10 ? '0' : ''}${s}`;
    this.hudScore.textContent = String(state.score);

    const hpPct = Math.max(0, Math.min(100, (state.lives / state.maxLives) * 100));
    this.hudHpText.textContent = `${Math.ceil(state.lives)} / ${state.maxLives}`;
    this.hudHpBar.style.width = `${hpPct}%`;
    this.hudHpBar.style.background =
      hpPct > 55
        ? 'linear-gradient(90deg, #42d96b, #8ff052)'
        : hpPct > 28
          ? 'linear-gradient(90deg, #f5b726, #ffe359)'
          : 'linear-gradient(90deg, #e63950, #ff6b7d)';

    if (state.powerUps.acornShieldHp > 0) {
      this.hudShieldTrack.classList.remove('hidden');
      const spct = Math.max(0, Math.min(100, (state.powerUps.acornShieldHp / state.powerUps.acornShieldMax) * 100));
      this.hudShieldBar.style.width = `${spct}%`;
    } else {
      this.hudShieldTrack.classList.add('hidden');
    }

    const badges: string[] = [];
    if (state.powerUps.superBerry > 0) {
      const c = POWERUP_CONFIGS.super_berry;
      badges.push(`<span class="pu-badge" style="border-color:${c.cssColor}">${c.emoji} ${c.shortLabel} ${Math.ceil(state.powerUps.superBerry)}s</span>`);
    }
    if (state.powerUps.rapidBlaster > 0) {
      const c = POWERUP_CONFIGS.rapid_blaster;
      badges.push(`<span class="pu-badge" style="border-color:${c.cssColor}">${c.emoji} ${c.shortLabel} ${Math.ceil(state.powerUps.rapidBlaster)}s</span>`);
    }
    if (state.powerUps.turboHop > 0) {
      const c = POWERUP_CONFIGS.turbo_hop;
      badges.push(`<span class="pu-badge" style="border-color:${c.cssColor}">${c.emoji} ${c.shortLabel} ${Math.ceil(state.powerUps.turboHop)}s</span>`);
    }
    if (state.powerUps.acornShieldHp > 0) {
      const c = POWERUP_CONFIGS.acorn_shield;
      badges.push(`<span class="pu-badge" style="border-color:${c.cssColor}">${c.emoji} ${Math.ceil(state.powerUps.acornShieldHp)}</span>`);
    }
    this.powerupBar.innerHTML = badges.join('');

    this.hudAmmoName.textContent = `${ammoCfg.emoji} ${ammoCfg.name}`;
    this.hudAmmoName.style.color = ammoCfg.cssColor;
    this.hudAmmoMag.textContent = `${state.ammoMag} / ${state.ammoMagMax}`;
    this.hudAmmoRes.textContent = `Bag: ${state.ammoReserve}`;
    this.hudAmmoHint.textContent =
      state.ammoMag === 0
        ? `Press R or visit a ${bCfg.nodeGenericName}!`
        : ammoCfg.tierLabel;
  }

  public showGameOver(
    state: GameStateSnapshot,
    timeBonus: number,
    bestScore: number,
    tier: TierConfig
  ): void {
    const bCfg = BIOMES[state.biome];
    const cleared = state.outcome === 'cleared';
    this.goTitle.textContent = cleared ? bCfg.victoryTitle : '🏕️ RESCUE RETREAT!';
    this.goSubtitle.textContent = cleared
      ? `Awesome! You tagged all ${state.totalAnimals} ${bCfg.name.toLowerCase()} critters!`
      : `Good try, Ranger! You tagged ${state.taggedCount} of ${state.totalAnimals} critters before retreating.`;

    const ratio = state.taggedCount / Math.max(1, state.totalAnimals);
    const stars = cleared && state.timeRemaining > tier.timeLimitSec * 0.35
      ? '⭐⭐⭐'
      : cleared || ratio >= 0.65
        ? '⭐⭐☆'
        : '⭐☆☆';
    this.goStars.textContent = stars;

    const elapsed = Math.max(0, Math.round(state.elapsedTime));
    const em = Math.floor(elapsed / 60);
    const es = elapsed % 60;
    this.goTagged.textContent = `${state.taggedCount} / ${state.totalAnimals}`;
    this.goTime.textContent = `${em}:${es < 10 ? '0' : ''}${es}`;
    this.goTimeBonus.textContent = `+${timeBonus}`;
    this.goBest.textContent = String(bestScore);
    this.goTotal.textContent = String(state.score);

    this.btnNextTier.classList.toggle('hidden', !cleared || tier.tier >= TIERS.length);
  }
}
