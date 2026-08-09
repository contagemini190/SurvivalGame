/**
 * Módulo Systems: WeatherSystem
 * Responsável por gerenciar ciclos climáticos (sol, chuva, neve)
 * e influenciar jogabilidade (visibilidade, temperatura, áudio).
 */
import DayNightSystem from './DayNightSystem.js';

export default class WeatherSystem {
  constructor() {
    this.current = 'clear';
    this.intensity = 0;
    this.dayNight = new DayNightSystem();
  }

  update(dt) {
    this.dayNight.update(dt);
    // Atualiza estado climático e transições
  }
}
