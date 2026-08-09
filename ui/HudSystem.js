/**
 * Módulo UI: HudSystem
 * Responsável por atualizar elementos heads-up display
 * (porcentagem das stats + ícones com cor por estado, stamina, crosshair).
 */
import Constants from '../utils/Constants.js';

// Limiares (%) para o estado do ícone/porcentagem:
// - bom      (verde):   > GOOD_THRESHOLD
// - alerta   (amarelo): > WARN_THRESHOLD
// - crítico  (vermelho): <= WARN_THRESHOLD
const GOOD_THRESHOLD = 50;
const WARN_THRESHOLD = 25;

// Mapeia cada stat do batch de eventos para o elemento do HUD (ícone + %).
// energy e hydration usam pct calculado pelo PlayerStats (energy 0-5000, hydration 0-100)
const STAT_ICONS = {
  energy: { pctKey: 'energyPct', pctEl: 'pct-energy', iconEl: 'icon-energy' },
  blood: { pctKey: 'blood', pctEl: 'pct-blood', iconEl: 'icon-blood' },
  hydration: { pctKey: 'hydrationPct', pctEl: 'pct-hydration', iconEl: 'icon-hydration' },
  health: { pctKey: 'health', pctEl: 'pct-health', iconEl: 'icon-health' }
};

export default class HudSystem {
  constructor(events) {
    this.events = events;
    this.init();
  }

  init() {
    this.staminaFill = document.getElementById('stamina-fill');
    this.bindStats();
  }

  bindStats() {
    this.events.on(Constants.EVENTS.STAT_CHANGE_BATCH, (stats) => {
      this.renderStamina(stats.stamina);

      for (const key of Object.keys(STAT_ICONS)) {
        const def = STAT_ICONS[key];
        const pct = stats[def.pctKey];
        if (typeof pct !== 'number') continue;
        this.renderStat(def, pct);
      }
    });
  }

  renderStat(def, pct) {
    const state = this.getState(pct);
    const pctEl = document.getElementById(def.pctEl);
    if (pctEl) {
      pctEl.textContent = `${Math.round(pct)}%`;
      pctEl.className = `stat-pct state-${state}`;
    }
    const iconEl = document.getElementById(def.iconEl);
    if (iconEl) {
      iconEl.className = `stat-icon state-${state}`;
    }
  }

  getState(pct) {
    if (pct > GOOD_THRESHOLD) return 'good';
    if (pct > WARN_THRESHOLD) return 'warn';
    return 'crit';
  }

  renderStamina(value) {
    if (!this.staminaFill) return;
    this.staminaFill.style.width = `${value}%`;
    this.staminaFill.style.background = value < 25 ? '#e0655a' : '#e6c13d';
  }
}