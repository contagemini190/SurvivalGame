/**
 * Módulo Systems: DamageSystem
 * Responsável por calcular e aplicar dano ao jogador
 * e entidades, considerando armaduras, fraturas e sangramento.
 */
export default class DamageSystem {
  constructor() {
    this.lastDamageTime = 0;
  }

  applyDamage(target, amount, type, source) {
    // Aplica dano bruto ou mitigado por armadura
  }

  update(player, dt) {
    // Processa efeitos contínuos (sangramento, veneno, fogo)
  }
}
