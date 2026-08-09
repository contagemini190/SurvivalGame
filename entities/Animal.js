/**
 * Módulo Entities: Animal
 * Representa animais silvestres no mundo
 * (comportamento de fuga, alimentação, reprodução).
 */
export default class Animal {
  constructor(entity, type) {
    this.entity = entity;
    this.type = type;
    this.health = 100;
    this.state = 'idle';
  }

  update(dt) {
    // Máquina de estados simples (Idle, Flee, Eat)
  }
}
