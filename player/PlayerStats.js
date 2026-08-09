/**
 * Módulo Player: PlayerStats
 * Sistema vital inspirado no DayZ:
 * - Hidratação: drena por atividade (parado/andar/correr/sprint)
 * - Energia (fome): escala 0-5000; <300 = dano de vida
 * - Vida: estados de ferimento + recuperação baseada no sangue
 * - Sangue: 0-100 (equivale a 0-5000 do DayZ); regula corrida e cura
 * - Morte: sangue = 0
 */
import Constants from '../utils/Constants.js';

// --- Constantes DayZ-like ---

// Hidratação: perda por segundo segundo a atividade
const HYDRATION_DRAIN = {
  idle: 0.015,      // parado: 0.01-0.02 → média 0.015
  walk: 0.15,       // andando: 0.10-0.20 → média 0.15
  run: 0.45,        // correndo: 0.30-0.60 → média 0.45
  sprint: 0.90      // sprint pesado: 0.60-1.20 → média 0.90
};

// Energia (fome): escala 0-5000 (DayZ)
const MAX_ENERGY = 5000;
const ENERGY_START = 600;
const ENERGY_DRAIN_BASE = 0.35;   // dreno base por segundo (parado)
const ENERGY_DRAIN_WALK = 0.7;    // andando
const ENERGY_DRAIN_RUN = 2.5;     // correndo
const ENERGY_DRAIN_SPRINT = 5.0;  // sprint

// Limiares de fome (porcentagem de 5000)
const ENERGY_WARN_PCT = 0.16;   // 16% = 800
const ENERGY_CRIT_PCT = 0.06;   // 6% = 300
const STARVATION_DAMAGE_MIN = 0.02; // por segundo
const STARVATION_DAMAGE_MAX = 0.045;

// Vida: estados de ferimento (thresholds em %)
const HEALTH_STATES = [
  { max: 100, min: 81, label: 'healthy',      effect: null },
  { max: 80,  min: 51, label: 'slightly',     effect: null },
  { max: 50,  min: 31, label: 'moderately',   effect: 'limp' },
  { max: 30,  min: 16, label: 'seriously',    effect: 'limp_heavy' },
  { max: 15,  min: 1,  label: 'critical',     effect: 'crawl' }
];

// Recuperação de vida baseada no sangue (0-100 ≡ 0-5000 DayZ)
const HEAL_RATE = {
  low:    { bloodMax: 50,  rate: 0.5 / 60 },   // <2500 → <1/min
  medium: { bloodMax: 75,  rate: 2.0 / 60 },   // 3750+ → 2/min
  high:   { bloodMax: 100, rate: 4.0 / 60 }    // 5000  → 4/min
};

// Sangue
const BLOOD_NO_RUN_THRESHOLD = 40;        // ≤40% não corre
const BLEED_DRAIN_PER_SECOND = 6;         // sangramento com vida 0
const HITS_PER_BLOOD_BAR = 2;
const BLOOD_BAR_AMOUNT = 20;

export default class PlayerStats {
  constructor(events) {
    this.events = events;
    this.health = 100;
    this.energy = ENERGY_START;
    this.hydration = 100;
    this.blood = 100;
    this.temperature = 37.5;
    this.stamina = 100;

    this.maxHealth = 100;
    this.maxEnergy = MAX_ENERGY;
    this.maxHydration = 100;
    this.maxBlood = 100;
    this.maxTemperature = 100;
    this.maxStamina = 100;

    this.isAlive = true;
    this.hitCount = 0;
    this.currentActivity = 'idle';
    this.healthState = 'healthy';
    this.bindEvents();
  }

  bindEvents() {
    this.events.on('player:feed', ({ amount }) => this.feed(amount));
    this.events.on('player:hydrate', ({ amount }) => this.hydrate(amount));
    this.events.on('player:damage', ({ amount, type }) => this.takeDamage(amount, type));
    this.events.on('player:restoreStamina', ({ amount }) => this.restoreStamina(amount));
    this.events.on('player:revive', () => this.revive());
    this.events.on('player:healBlood', ({ amount }) => this.healBlood(amount));
    // Atualiza atividade vinda do Player (idle/walk/run/sprint)
    this.events.on('player:activity', ({ activity }) => {
      this.currentActivity = activity || 'idle';
    });
  }

  clamp(value, max) {
    return Math.max(0, Math.min(value, max));
  }

  // Determina taxa de dreno de energia segundo atividade
  getEnergyDrainRate() {
    switch (this.currentActivity) {
      case 'walk':   return ENERGY_DRAIN_WALK;
      case 'run':    return ENERGY_DRAIN_RUN;
      case 'sprint': return ENERGY_DRAIN_SPRINT;
      default:       return ENERGY_DRAIN_BASE;
    }
  }

  // Determina taxa de dreno de hidratação segundo atividade
  getHydrationDrainRate() {
    return HYDRATION_DRAIN[this.currentActivity] || HYDRATION_DRAIN.idle;
  }

  // Taxa de cura de vida baseada no nível de sangue (por segundo)
  getHealRate() {
    if (this.blood >= HEAL_RATE.high.bloodMax) return HEAL_RATE.high.rate;
    if (this.blood >= HEAL_RATE.medium.bloodMax) return HEAL_RATE.medium.rate;
    return HEAL_RATE.low.rate;
  }

  // Atualiza estado de ferimento e emite evento se mudou
  updateHealthState() {
    let newState = 'critical';
    for (const s of HEALTH_STATES) {
      if (this.health >= s.min && this.health <= s.max) {
        newState = s.label;
        break;
      }
    }
    if (newState !== this.healthState) {
      this.healthState = newState;
      this.events.emit('player:healthState', { state: newState });
    }
  }

  update(dt, elapsedTime) {
    if (!this.isAlive) return;

    // --- Hidratação por atividade ---
    this.hydration = this.clamp(this.hydration - this.getHydrationDrainRate() * dt, this.maxHydration);

    // --- Energia (fome) por atividade ---
    this.energy = this.clamp(this.energy - this.getEnergyDrainRate() * dt, this.maxEnergy);

    // --- Fome crítica → dano de vida ---
    const energyPct = this.energy / this.maxEnergy;
    if (energyPct <= ENERGY_CRIT_PCT) {
      // Dano progressivo 0.02-0.045/s conforme energia chega a 0
      const severity = 1 - energyPct / ENERGY_CRIT_PCT; // 0..1
      const dps = STARVATION_DAMAGE_MIN + (STARVATION_DAMAGE_MAX - STARVATION_DAMAGE_MIN) * severity;
      this.health = this.clamp(this.health - dps * dt, this.maxHealth);
    }

    // --- Desidratação → dano de vida ---
    if (this.hydration <= 0) {
      this.health = this.clamp(this.health - 5 * dt, this.maxHealth);
    }

    // --- Recuperação natural de vida (se não está morrendo de fome/sede) ---
    if (this.health > 0 && this.health < this.maxHealth && energyPct > ENERGY_CRIT_PCT && this.hydration > 0) {
      this.health = this.clamp(this.health + this.getHealRate() * dt, this.maxHealth);
    }

    // --- Sangramento se vida zerada ---
    if (this.health <= 0 && this.blood > 0) {
      this.blood = this.clamp(this.blood - BLEED_DRAIN_PER_SECOND * dt, this.maxBlood);
    }

    // --- Atualiza estado de ferimento ---
    this.updateHealthState();

    // --- Morte por sangue zerado ---
    if (this.blood <= 0 && this.isAlive) {
      this.blood = 0;
      this.health = 0;
      this.isAlive = false;
      this.events.emit(Constants.EVENTS.PLAYER_DEATH, { health: this.health, blood: this.blood, cause: 'blood' });
    }

    this.emitStats();
  }

  heal(amount) {
    this.health = this.clamp(this.health + amount, this.maxHealth);
    this.emitStats();
  }

  feed(amount) {
    this.energy = this.clamp(this.energy + amount, this.maxEnergy);
    this.emitStats();
  }

  hydrate(amount) {
    this.hydration = this.clamp(this.hydration + amount, this.maxHydration);
    this.emitStats();
  }

  healBlood(amount) {
    this.blood = this.clamp(this.blood + amount, this.maxBlood);
    this.emitStats();
  }

  restoreStamina(amount) {
    this.stamina = this.clamp(this.stamina + amount, this.maxStamina);
    this.emitStats();
  }

  // Jogador crítico (≤40% sangue): não corre
  canRun() {
    return this.blood > BLOOD_NO_RUN_THRESHOLD;
  }

  consumeStamina(amount) {
    this.stamina = this.clamp(this.stamina - amount, this.maxStamina);
    this.emitStats();
  }

  setStamina(value) {
    this.stamina = this.clamp(value, this.maxStamina);
    this.emitStats();
  }

  emitStats() {
    this.events.emit(Constants.EVENTS.STAT_CHANGE_BATCH, {
      health: this.health,
      energy: this.energy,
      hydration: this.hydration,
      blood: this.blood,
      stamina: this.stamina,
      healthState: this.healthState,
      energyPct: Math.round((this.energy / this.maxEnergy) * 100),
      hydrationPct: Math.round(this.hydration)
    });
  }

  takeDamage(amount, type) {
    if (!this.isAlive) return;

    this.health = this.clamp(this.health - amount, this.maxHealth);
    this.hitCount += 1;
    if (this.hitCount % HITS_PER_BLOOD_BAR === 0) {
      this.blood = this.clamp(this.blood - BLOOD_BAR_AMOUNT, this.maxBlood);
    }

    if (this.blood <= 0) {
      this.blood = 0;
      this.health = 0;
      this.isAlive = false;
      this.events.emit(Constants.EVENTS.PLAYER_DEATH, { health: this.health, blood: this.blood, cause: 'blood' });
    }

    this.emitStats();
  }

  revive() {
    this.health = this.maxHealth;
    this.energy = ENERGY_START;
    this.hydration = this.maxHydration;
    this.blood = this.maxBlood;
    this.stamina = this.maxStamina;
    this.isAlive = true;
    this.hitCount = 0;
    this.currentActivity = 'idle';
    this.healthState = 'healthy';
    this.emitStats();
  }
}