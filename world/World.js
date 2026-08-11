/**
 * Módulo World: World
 * Responsável por coordenar todos os elementos do mundo
 * (terreno, vegetação, entidades, clima) e gerenciar chunks.
 */
import Terrain from './Terrain.js';
import Vegetation from './Vegetation.js';
import SpawnSystem from './SpawnSystem.js';

export default class World {
  constructor(engine, events, game) {
    this.engine = engine;
    this.events = events;
    this.game = game;
    this.terrain = new Terrain(engine, this);
    this.vegetation = new Vegetation(engine, this);
    this.spawn = new SpawnSystem();
    this.chunks = new Map();
    this.activeChunks = new Set();
    this.chunkSize = 64; // Same as Terrain's chunk size

    // Gera o terreno imediatamente para não depender do primeiro frame do loop.
    this.updateChunks();
  }

  update(dt) {
    this.updateChunks();
    this.terrain.update(dt);
    this.vegetation.update(dt);
    this.spawn.update(dt);
  }

  updateChunks() {
    if (!this.engine.playerEntity) return;

    const pos = this.engine.playerEntity.getPosition();
    const cx = Math.floor(pos.x / this.chunkSize);
    const cz = Math.floor(pos.z / this.chunkSize);

    const viewDistance = 2; // Chunks around player
    const newActiveChunks = new Set();

    for (let x = -viewDistance; x <= viewDistance; x++) {
      for (let z = -viewDistance; z <= viewDistance; z++) {
        const chunkX = cx + x;
        const chunkZ = cz + z;
        const key = `${chunkX},${chunkZ}`;
        newActiveChunks.add(key);

        if (!this.chunks.has(key)) {
          this.loadChunk(chunkX, chunkZ, key);
        }
      }
    }

    // Unload chunks that are out of view distance to save memory
    for (const key of this.activeChunks) {
      if (!newActiveChunks.has(key)) {
        this.unloadChunk(key);
      }
    }
    this.activeChunks = newActiveChunks;
  }

  loadChunk(x, z, key) {
    const chunkData = {
      x,
      z,
      terrainEntity: this.terrain.generateChunk(x, z),
      vegetationEntities: this.vegetation.spawnChunk(x, z)
    };
    this.chunks.set(key, chunkData);
  }

  unloadChunk(key) {
    const chunkData = this.chunks.get(key);
    if (chunkData) {
      if (chunkData.terrainEntity) {
        chunkData.terrainEntity.destroy();
      }
      for (const ent of chunkData.vegetationEntities) {
        if (ent.obstacleAabb) {
          const idx = this.engine.obstacles.indexOf(ent.obstacleAabb);
          if (idx !== -1) this.engine.obstacles.splice(idx, 1);
        }
        ent.destroy();
      }
      this.chunks.delete(key);
    }
  }
}
