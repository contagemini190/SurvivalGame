/**
 * Módulo Core: Engine
 * Responsável por gerenciar o loop principal, renderização
 * e ciclo de vida da engine PlayCanvas.
 */
import Time from './Time.js';
import Input from './Input.js';
import EventBus from '../utils/EventBus.js';
import Constants from '../utils/Constants.js';
import groundTextureUrl from '../assets/Polytope Studio/Lowpoly_Environments/Sources/Textures/PT_Ground_Grass_Green_01.png?url';

function meshMinY(entity) {
  let minY = Infinity;
  const stack = [entity];
  while (stack.length) {
    const n = stack.pop();
    if (n.render) {
      for (const mi of n.render.meshInstances) {
        if (!mi || !mi.aabb) continue;
        const mn = mi.aabb.getMin();
        const mx = mi.aabb.getMax();
        if (mn.y < minY) minY = mn.y;
        if (mx.y < minY) minY = mx.y;
      }
    }
    for (const c of n.children || []) stack.push(c);
  }
  return Number.isFinite(minY) ? minY : 0;
}

// Armas do kit "Zombie Apocalypse" instanciadas juntas na mão esquerda.
const WEAPON_NAMES = new Set([
  'Axe', 'Guitar', 'Knife', 'Pistol', 'Rifle',
  'Shotgun', 'SMG', 'Spear', 'WoodenBat_Barbed', 'WoodenBat_Saw'
]);

function hideWeapons(root) {
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (WEAPON_NAMES.has(n.name) && n.render) {
      n.render.enabled = false;
    }
    for (const c of n.children || []) stack.push(c);
  }
}

export default class Engine {
  constructor(config, events) {
    this.config = config;
    this.events = events;
    this.canvas = null;
    this.app = null;
    this.playerEntity = null;
    this.cameraEntity = null;
    this.groundY = 0;
    this.playerModel = null;
    this.playerContainer = null;
    this.characterContainer = null;
    this.zombieContainer = null;
    // Objetos que bloqueiam a linha de vista (esconderijos). Cada entrada
    // é um AABB no plano XZ: { minX, maxX, minZ, maxZ }.
    this.obstacles = [];
  }

  init() {
    this.canvas = document.getElementById('application');
    if (!this.canvas) {
      throw new Error('Canvas #application não encontrado.');
    }

    this.canvas.style.display = 'block';

    this.app = new pc.Application(this.canvas, {
      mouse: new pc.Mouse(this.canvas),
      keyboard: new pc.Keyboard(window)
    });

    this.app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', () => this.app.resizeCanvas());
    this.app.start();

    this.app.scene.ambientLight = new pc.Color(0.45, 0.52, 0.6);
    this.app.scene.exposure = 1.1;
    this.app.scene.gammaCorrection = pc.GAMMA_SRGB;

    this.createMinimalScene();
    this.loadTerrainTexture();
    this.loadUrbanProps();
    this.loadTruckModel();
    this.loadPlayerModel();
    this.loadZombieModel();
  }

  loadTerrainTexture() {
    this.app.assets.loadFromUrl(groundTextureUrl, 'texture', (err, asset) => {
      if (err || !asset || !asset.resource || !this.groundEntity) {
        console.warn('Falha ao carregar textura do terreno:', err || 'asset vazio');
        return;
      }

      const material = this.groundEntity.render.meshInstances[0].material;
      material.diffuseMap = asset.resource;
      // Repetição evita que a textura fique esticada no terreno inteiro.
      material.diffuseMapTiling = new pc.Vec2(14, 14);
      material.diffuseMapOffset = new pc.Vec2(0, 0);
      material.update();
      window.__debugGroundTexture = asset;
    });
  }

  // Cria a rua principal modular do Kenney Retro Urban Kit.
  // Os segmentos seguem o eixo Z e atravessam o spawn do player, caminhão e zumbi.
  loadUrbanMainStreet() {
    const url = '/assets/kenney_retro-urban-kit/Models/GLB%20format/road-asphalt-straight.glb';
    const roadPositions = [-30, -20, -10, 0, 10, 20, 30];

    this.app.assets.loadFromUrl(url, 'container', (err, asset) => {
      if (err || !asset || !asset.resource) {
        console.error('Falha ao carregar rua urbana:', err || 'asset vazio');
        return;
      }

      for (const z of roadPositions) {
        const road = asset.resource.instantiateRenderEntity({
          castShadows: true,
          receiveShadows: true
        });
        road.setLocalScale(1, 1, 1);
        road.setPosition(0, this.groundY + 0.01, z);
        this.app.root.addChild(road);
      }

      window.__debugUrbanRoad = {
        asset,
        positions: roadPositions
      };
    });
  }

  // Adiciona veículos e árvores urbanos. Cada modelo recebe um AABB registrado
  // em `obstacles`, usado tanto pelo player quanto pela visão dos zumbis.
  loadUrbanProps() {
    const props = [
      {
        url: '/assets/kenney_retro-urban-kit/Models/GLB%20format/truck-green.glb',
        positions: [{ x: -5, z: -7 }, { x: 5, z: -27 }],
        scale: 2.5
      },
      {
        url: '/assets/kenney_retro-urban-kit/Models/GLB%20format/tree-park-large.glb',
        positions: [{ x: -8, z: 2 }, { x: 8, z: -10 }, { x: -8, z: -24 }, { x: 8, z: -30 }],
        scale: 2.5
      }
    ];

    for (const prop of props) {
      this.app.assets.loadFromUrl(prop.url, 'container', (err, asset) => {
        if (err || !asset || !asset.resource) {
          console.error('Falha ao carregar objeto urbano:', prop.url, err || 'asset vazio');
          return;
        }

        for (const position of prop.positions) {
          const entity = asset.resource.instantiateRenderEntity({
            castShadows: true,
            receiveShadows: true
          });
          entity.setLocalScale(prop.scale, prop.scale, prop.scale);
          entity.setPosition(position.x, this.groundY, position.z);
          this.app.root.addChild(entity);

          // Aguarda as AABBs da malha serem atualizadas antes de registrar.
          this.app.once('update', () => {
            const aabb = this.computeAABB(entity);
            if (!Number.isFinite(aabb.minX)) return;
            this.obstacles.push(aabb);
          });
        }
      });
    }
  }

  // Cria um bloco de obstáculo (caixa alinhada aos eixos, com colisão visual)
  // e registra seu AABB no plano XZ para o teste de linha de visada dos zumbis.
  addObstacle(x, z, sizeX, sizeZ, height, color) {
    const block = new pc.Entity('obstacle');
    block.addComponent('render', {
      type: 'box',
      material: new pc.StandardMaterial({
        diffuse: color || new pc.Color(0.55, 0.5, 0.42)
      })
    });
    block.setLocalScale(sizeX, height, sizeZ);
    // Centro do cubo acima do chão (metade da altura para baixo).
    block.setLocalPosition(x, this.groundY + height / 2, z);
    this.app.root.addChild(block);

    this.obstacles.push({
      minX: x - sizeX / 2,
      maxX: x + sizeX / 2,
      minZ: z - sizeZ / 2,
      maxZ: z + sizeZ / 2
    });
    return block;
  }

  // Calcula o AABB no plano XZ (mundo) de uma árvore de entidades já na cena.
  // Usado para registrar o caminhão como esconderijo no teste de linha de visada.
  computeAABB(rootEntity) {
    let minX = Infinity, maxX = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    const stack = [rootEntity];
    while (stack.length) {
      const n = stack.pop();
      if (n.render) {
        for (const mi of n.render.meshInstances) {
          if (!mi || !mi.aabb) continue;
          const mn = mi.aabb.getMin();
          const mx = mi.aabb.getMax();
          // O AABB do MeshInstance já está em coordenadas de mundo. Aplicar
          // a transformação novamente deslocava a colisão para outro ponto.
          minX = Math.min(minX, mn.x);
          maxX = Math.max(maxX, mx.x);
          minZ = Math.min(minZ, mn.z);
          maxZ = Math.max(maxZ, mx.z);
        }
      }
      for (const c of n.children || []) stack.push(c);
    }
    return { minX, maxX, minZ, maxZ };
  }

  // Carrega o caminhão do kit e o coloca como obstáculo/esconderijo no mundo,
  // no mesmo local onde ficava o bloco de teste (0,-18).
  loadTruckModel() {
    this.app.assets.loadFromUrl('/assets/models/Vehicle_Truck.gltf', 'container', (err, asset) => {
      if (err) {
        console.error('Falha ao carregar modelo do caminhão:', err);
        return;
      }
      const container = asset && asset.resource;
      if (!container) return;

      const entity = container.instantiateRenderEntity({
        castShadows: true,
        receiveShadows: true
      });
      entity.setLocalScale(1, 1, 1);

      // A malha do caminhão já está centrada em z≈-18 no próprio gltf;
      // sem rotação o AABB final fica exatamente entre player e zumbi.
      const minY = meshMinY(entity);
      entity.setPosition(0, this.groundY - minY, 0);

      this.app.root.addChild(entity);

      // Espera um frame para as transformadas serem consolidadas, então
      // registra o AABB do caminhão como obstáculo (esconderijo) do mundo.
      this.app.once('update', () => {
        this.obstacles.push(this.computeAABB(entity));
        window.__debugTruck = {
          entity,
          container,
          aabb: this.obstacles[this.obstacles.length - 1]
        };
        this.events.emit(Constants.EVENTS.TRUCK_SPAWNED, {
          truckEntity: entity,
          truckContainer: container
        });
      });
    });
  }

  createMinimalScene() {
    const root = this.app.root;

    const light = new pc.Entity('sun');
    light.addComponent('light', {
      type: 'directional',
      color: new pc.Color(1, 0.91, 0.72),
      intensity: 1.6,
      castShadows: true,
      shadowDistance: 70
    });
    light.setEulerAngles(48, -35, 0);
    root.addChild(light);

    const ground = new pc.Entity('ground');
    ground.addComponent('render', {
      type: 'plane',
      material: new pc.StandardMaterial({ diffuse: new pc.Color(0.18, 0.41, 0.21) })
    });
    ground.setLocalScale(70, 1, 70);
    ground.setLocalPosition(0, -0.01, 0);
    root.addChild(ground);
    this.groundEntity = ground;

    const player = new pc.Entity('player');
    player.tags.add('player');
    // Spawn inicial em área livre, à frente do caminhão (que fica em z≈-18).
    player.setPosition(0, 0, 5);
    root.addChild(player);
    this.playerEntity = player;
    this.groundY = 0;

    const camera = new pc.Entity('camera');
    camera.addComponent('camera', {
      clearColor: new pc.Color(0.39, 0.67, 0.83),
      fov: 60,
      farClip: 180
    });
    // Listener de áudio na câmera (sons posicionais em 3D).
    camera.addComponent('audiolistener', {});
    root.addChild(camera);
    this.cameraEntity = camera;

    // Browsers só iniciam o contexto de áudio após uma interação do usuário.
    // Resumimos no primeiro clique/tecla para que o som do zumbi funcione.
    const resume = () => {
      try {
        const ctx = this.app.getSoundManager && this.app.getSoundManager().context;
        if (ctx && ctx.state === 'suspended') ctx.resume();
      } catch (e) { /* ignore */ }
    };
    window.addEventListener('pointerdown', resume, { once: true });
    window.addEventListener('keydown', resume, { once: true });
    window.addEventListener('mousedown', resume, { once: true });
  }

  // Arquivos de animação do kit KayKit (Rig_Medium) que alimentarão o manequim.
  static KAYKIT_CLIPS = [
    '/assets/models/Rig_Medium_MovementBasic.glb',
    '/assets/models/Rig_Medium_MovementAdvanced.glb',
    '/assets/models/Rig_Medium_CombatMelee.glb',
    '/assets/models/Rig_Medium_CombatRanged.glb',
    '/assets/models/Rig_Medium_General.glb'
  ];

  // Carrega o modelo Mannequin_Medium + todos os clips KayKit (5 arquivos)
  // em paralelo, mescla os clips no container do modelo e entrega ao jogo.
  loadPlayerModel() {
    const characterUrl = '/assets/models/Mannequin_Medium.glb';

    const done = (entity, container) => {
      this.playerEntity.addChild(entity);
      this.playerModel = entity;
      this.playerContainer = container;
      hideWeapons(entity);
      window.__debugPlayerContainer = container;
      window.__debugModelEntity = entity;

      this.events.emit(Constants.EVENTS.PLAYER_SPAWN, {
        modelContainer: container,
        modelEntity: entity
      });
    };

    this.app.assets.loadFromUrl(characterUrl, 'container', (err, asset) => {
      if (err) {
        console.error('Falha ao carregar modelo do jogador:', err);
        return;
      }

      const container = asset.resource;
      if (!container) return;

      const clips = [];
      let pending = Engine.KAYKIT_CLIPS.length;

      Engine.KAYKIT_CLIPS.forEach((url) => {
        this.app.assets.loadFromUrl(url, 'container', (clipErr, clipAsset) => {
          const clipContainer = clipAsset && clipAsset.resource;
          if (!clipErr && clipContainer && clipContainer.animations) {
            clips.push(...clipContainer.animations);
          }
          pending -= 1;
          if (pending > 0) return;

          // Mescla os clips KayKit no container do manequim (o manequim em si
          // não traz animações — elas vêm dos arquivos Rig_Medium_*.glb).
          container.animations = clips;

          const entity = container.instantiateRenderEntity({
            castShadows: true,
            receiveShadows: true
          });

          entity.setLocalScale(1, 1, 1);
          entity.setLocalEulerAngles(0, 0, 0);

          // Mannequin_Medium já vem com os pés próximo da origem (toes≈y0.03);
          // mesmo assim alinha a base dos pés no chão pelo menor ponto da malha.
          const ground = this.groundY;
          const minY = meshMinY(entity);
          entity.setPosition(0, ground - minY, 0);

          done(entity, container);
        });
      });
    });
  }

  // Instancia um novo zumbi usando o asset próprio do kit (Zombie_Basic.gltf),
  // que traz animações nativas (Idle/Walk/Run/Idle_Attack/HitReact/Death).
  // Retorna { entity, container } ou null se o modelo de zumbi ainda não
  // carregou (neste caso o Game aguarda ZOMBIE_MODEL_READY e tenta de novo).
  createEnemyEntity(x, z) {
    if (!this.zombieContainer) return null;
    const container = this.zombieContainer;

    const entity = container.instantiateRenderEntity({
      castShadows: true,
      receiveShadows: true
    });

    entity.setLocalScale(1, 1, 1);
    entity.setLocalEulerAngles(0, 180, 0);

    // Posiciona os pés no chão, igual ao jogador.
    const minY = meshMinY(entity);
    entity.setPosition(x, this.groundY - minY, z);

    hideWeapons(entity);

    // IMPORTANTE: instanciar não adiciona à cena; sem isso o zumbi fica invisível.
    this.app.root.addChild(entity);

    return { entity, container };
  }

  // Carrega o asset de zumbi do kit, que traz suas próprias animações
  // (Idle/Walk/Run/Run_Attack/Punch/HitReact/Death) já embutidas no gltf.
  loadZombieModel() {
    const zombieUrl = '/assets/models/Zombie_Basic.gltf';
    this.app.assets.loadFromUrl(zombieUrl, 'container', (err, asset) => {
      if (err) {
        console.error('Falha ao carregar modelo do zumbi:', err);
        return;
      }
      this.zombieContainer = asset && asset.resource;
      window.__debugZombieContainer = this.zombieContainer;
      this.events.emit(Constants.EVENTS.ZOMBIE_MODEL_READY, {
        zombieContainer: this.zombieContainer
      });
    });
  }

  shutdown() {
    if (this.app) {
      this.app.destroy();
      this.app = null;
    }
  }
}
