/**
 * Módulo Utils: Constants
 * Centraliza constantes do jogo evitando números mágicos.
 * Inclui tags, eventos, tipos de entidade, estados e chaves de config.
 */
export default class Constants {
  static TAGS = {
    PLAYER: 'player',
    ZOMBIE: 'zombie',
    ANIMAL: 'animal',
    ITEM: 'item',
    WORLD: 'world'
  };

  static EVENTS = {
    PLAYER_SPAWN: 'player:spawn',
    ZOMBIE_MODEL_READY: 'zombie:model:ready',
    TRUCK_SPAWNED: 'truck:spawned',
    PLAYER_DEATH: 'player:death',
    ITEM_PICKUP: 'item:pickup',
    DAMAGE_TAKEN: 'damage:taken',
    STAT_CHANGE: 'stat:change',
    STAT_CHANGE_BATCH: 'stat:change:batch',
    SAVE_COMPLETE: 'save:complete',
    INVENTORY_TOGGLE: 'inventory:toggle',
    PAUSE_TOGGLE: 'pause:toggle'
  };

  static FILLING_MODES = {
    FOK: 0,
    IOC: 1,
    RETURN: 2
  };
}
