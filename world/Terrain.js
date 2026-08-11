/**
 * Módulo World: Terrain
 * Responsável por gerar e gerenciar o terreno do mapa
 * (altitudes, colisões, texturas, chunks).
 */
import groundTextureUrl from '../assets/Polytope Studio/Lowpoly_Environments/Sources/Textures/PT_Ground_Grass_Green_01.png?url';

export default class Terrain {
  constructor(engine, world) {
    this.engine = engine;
    this.world = world;
    this.chunkSize = world.chunkSize;
    this.groundMaterial = new pc.StandardMaterial({ diffuse: new pc.Color(0.18, 0.41, 0.21) });
    this.groundMaterial.update();
    
    // Load texture
    this.engine.app.assets.loadFromUrl(groundTextureUrl, 'texture', (err, asset) => {
      if (!err && asset && asset.resource) {
        this.groundMaterial.diffuseMap = asset.resource;
        // Adjust tiling so it looks good on chunks
        this.groundMaterial.diffuseMapTiling = new pc.Vec2(this.chunkSize / 5, this.chunkSize / 5);
        this.groundMaterial.update();
      }
    });
  }

  generateChunk(x, z) {
    const chunkEntity = new pc.Entity(`chunk_${x}_${z}`);
    chunkEntity.addComponent('render', {
      type: 'plane',
      material: this.groundMaterial
    });
    
    chunkEntity.setLocalScale(this.chunkSize, 1, this.chunkSize);
    
    // Position center of chunk
    const worldX = x * this.chunkSize + (this.chunkSize / 2);
    const worldZ = z * this.chunkSize + (this.chunkSize / 2);
    
    chunkEntity.setPosition(worldX, this.engine.groundY, worldZ);
    this.engine.app.root.addChild(chunkEntity);
    
    return chunkEntity;
  }

  getHeight(worldX, worldZ) {
    return this.engine.groundY; // Flat for now
  }

  update(dt) {
    // Terrain specific updates if any (e.g. animated textures, water)
  }
}
