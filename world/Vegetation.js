/**
 * Módulo World: Vegetation
 * Responsável por gerenciar árvores, arbustos, pedras
 * e outros elementos ambientais do cenário.
 */
export default class Vegetation {
  constructor(engine, world) {
    this.engine = engine;
    this.world = world;
    this.chunkSize = world.chunkSize;
    this.propUrls = {
      tree: '/assets/kenney_retro-urban-kit/Models/GLB%20format/tree-park-large.glb',
      truck: '/assets/kenney_retro-urban-kit/Models/GLB%20format/truck-green.glb',
      road: '/assets/kenney_retro-urban-kit/Models/GLB%20format/road-asphalt-straight.glb'
    };
  }

  spawnChunk(x, z) {
    const entities = [];
    const numProps = Math.floor(Math.random() * 8) + 3; // 3 to 10 props per chunk

    for (let i = 0; i < numProps; i++) {
      const offsetX = Math.random() * this.chunkSize;
      const offsetZ = Math.random() * this.chunkSize;
      const worldX = x * this.chunkSize + offsetX;
      const worldZ = z * this.chunkSize + offsetZ;

      // Avoid spawning too close to origin (player spawn)
      if (Math.hypot(worldX, worldZ) < 10) continue;

      const type = Math.random();
      let url = this.propUrls.tree;
      let scale = 2.5;

      if (type > 0.85) {
        url = this.propUrls.truck;
      } else if (type > 0.75) {
        url = this.propUrls.road;
        scale = 1.0;
      }

      const entity = new pc.Entity();
      this.engine.app.root.addChild(entity);
      entity.setPosition(worldX, this.engine.groundY, worldZ);
      
      // Random rotation
      entity.setEulerAngles(0, Math.random() * 360, 0);
      entities.push(entity);

      this.engine.app.assets.loadFromUrl(url, 'container', (err, asset) => {
        if (!entity.parent) return; // Ignore if chunk was unloaded
        if (!err && asset && asset.resource) {
          const modelEntity = asset.resource.instantiateRenderEntity({
            castShadows: true,
            receiveShadows: true
          });
          modelEntity.setLocalScale(scale, scale, scale);
          entity.addChild(modelEntity);

          // Register obstacle for zombie line-of-sight
          this.engine.app.once('update', () => {
             if (!entity.parent) return; // Prevent if destroyed
             const aabb = this.engine.computeAABB(entity);
             if (Number.isFinite(aabb.minX)) {
               this.engine.obstacles.push(aabb);
               // Add to entity so we can remove it later
               entity.obstacleAabb = aabb;
             }
          });
        }
      });
    }
    return entities;
  }

  update(dt) {
    // Optional: sway trees in the wind
  }
}
