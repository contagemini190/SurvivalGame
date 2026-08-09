/**
 * Módulo Core: Config
 * Responsável por centralizar todas as configurações do jogo
 * (gameplay, gráficos, controles, rede). Nunca hardcode valores.
 */
export default class Config {
  constructor() {
    this.gameplay = {
      dayDuration: 1200,
      playerSpeed: 5.0,
      runMultiplier: 1.8,
      jumpForce: 8.0,
      gravity: 22.0
    };
    this.graphics = {
      shadowDistance: 70,
      farClip: 180,
      fov: 60
    };
    this.stats = {
      maxHealth: 100,
      maxEnergy: 100,
      maxHydration: 100,
      maxBlood: 100,
      maxTemperature: 100
    };
  }

  get(path) {
    return path.split('.').reduce((obj, key) => obj && obj[key], this);
  }
}
