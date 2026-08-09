/**
 * Módulo Systems: SaveSystem
 * Responsável por persistir e carregar o estado do jogador
 * e mundo (inventory, stats, posição, construções).
 */
export default class SaveSystem {
  constructor() {
    this.storageKey = 'survival_save_v1';
  }

  save(data) {
    // Serializa e salva em localStorage/IndexedDB/Backend
  }

  load() {
    // Recupera dados salvos
  }
}
