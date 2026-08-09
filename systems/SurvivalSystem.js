/**
 * Módulo Systems: SurvivalSystem
 * Responsável por regras globais de sobrevivência:
 * fome, sede, fadiga, doenças e efeitos cumulativos.
 */
import TemperatureSystem from './TemperatureSystem.js';
import DamageSystem from './DamageSystem.js';

export default class SurvivalSystem {
  constructor() {
    this.temperature = new TemperatureSystem();
    this.damage = new DamageSystem();
  }

  update(player, dt) {
    this.temperature.update(player, dt);
    this.damage.update(player, dt);
  }
}
