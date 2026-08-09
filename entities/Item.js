/**
 * Módulo Entities: Item
 * Representa itens físicos no mundo (loot, drops)
 * com peso, durabilidade e tipo.
 */
export default class Item {
  constructor(config) {
    this.id = config.id;
    this.name = config.name;
    this.type = config.type;
    this.weight = config.weight || 0;
    this.durability = config.durability || 100;
    this.mesh = null;
  }
}
