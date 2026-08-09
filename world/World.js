/**
 * Módulo World: World
 * Responsável por coordenar todos os elementos do mundo
 * (terreno, vegetação, entidades, clima) e gerenciar chunks.
 */
import Terrain from './Terrain.js';
import Vegetation from './Vegetation.js';
import SpawnSystem from './SpawnSystem.js';

export default class World {
  constructor() {
    this.terrain = new Terrain();
    this.vegetation = new Vegetation();
    this.spawn = new SpawnSystem();
    this.chunks = new Map();
  }

  update(dt) {
    this.terrain.update(dt);
    this.vegetation.update(dt);
    this.spawn.update(dt);
  }
}
