/**
 * Módulo Items: LootChest
 * Baú interativo (Chest_Special.gltf do kit Zombie Apocalypse):
 * - Hold F abre o baú (barra circular + animação Interact do player)
 * - Ao abrir, dropa um item aleatório (WorldItem) para coletar
 * - Depois de aberto fica como prop estático e não abre de novo
 * Possui AABB de colisão registrado no engine (vira esconderijo/obstáculo).
 */
import WorldItem from './WorldItem.js';

const CHEST_URL = '/assets/Zombie Apocalypse Kit - March 2024/Environment/glTF/Chest_Special.gltf';
const CHEST_SCALE = 1.0;

const INTERACTION_RADIUS = 2.2;
const OPEN_TIME = 1.5;   // segundos de Hold F para abrir

// Tabela de loot (item -> peso). Ao abrir, escolhe um item aleatório.
const LOOT_TABLE = [
  { type: 'water', weight: 30 },
  { type: 'food', weight: 30 },
  { type: 'milkshake', weight: 20 },
  { type: 'pizza', weight: 12 },
  { type: 'medical', weight: 8 }
];

function pickLoot() {
  const total = LOOT_TABLE.reduce((sum, e) => sum + e.weight, 0);
  let roll = Math.random() * total;
  for (const entry of LOOT_TABLE) {
    roll -= entry.weight;
    if (roll <= 0) return entry.type;
  }
  return LOOT_TABLE[0].type;
}

// Menor Y da malha (para encostar os pés no chão).
function meshMinY(entity) {
  let minY = Infinity;
  const stack = [entity];
  while (stack.length) {
    const n = stack.pop();
    if (n.render) {
      for (const mi of n.render.meshInstances) {
        if (!mi || !mi.aabb) continue;
        minY = Math.min(minY, mi.aabb.getMin().y, mi.aabb.getMax().y);
      }
    }
    for (const c of n.children || []) stack.push(c);
  }
  return Number.isFinite(minY) ? minY : 0;
}

// AABB no plano XZ (mundo) para colisão do player/zumbi.
function aabbXZ(entity) {
  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  const stack = [entity];
  while (stack.length) {
    const n = stack.pop();
    if (n.render) {
      for (const mi of n.render.meshInstances) {
        if (!mi || !mi.aabb) continue;
        const mn = mi.aabb.getMin();
        const mx = mi.aabb.getMax();
        minX = Math.min(minX, mn.x);
        maxX = Math.max(maxX, mx.x);
        minZ = Math.min(minZ, mn.z);
        maxZ = Math.max(maxZ, mx.z);
      }
    }
    for (const c of n.children || []) stack.push(c);
  }
  return Number.isFinite(minX) ? { minX, maxX, minZ, maxZ } : null;
}

export default class LootChest {
  constructor({ position, engine, events, player }) {
    this.engine = engine;
    this.events = events;
    this.player = player;
    this.position = position;
    this.isActive = true;
    this.isOpened = false;
    this.isBeingOpened = false;
    this.openProgress = 0;
    this.playerNearby = false;

    this.createEntity(position);
    this.bindEvents();
  }

  createEntity(position) {
    this.entity = new pc.Entity('loot_chest');
    this.entity.setPosition(position.x, position.y || this.engine.groundY, position.z);

    this.engine.app.assets.loadFromUrl(CHEST_URL, 'container', (err, asset) => {
      if (err || !asset || !asset.resource) {
        console.error('[LootChest] Falha ao carregar modelo do baú:', err || 'asset vazio');
        return;
      }
      const model = asset.resource.instantiateRenderEntity({
        castShadows: true,
        receiveShadows: true
      });
      model.setLocalScale(CHEST_SCALE, CHEST_SCALE, CHEST_SCALE);

      // Assenta os "pés" do baú no chão.
      const minY = meshMinY(model);
      this.entity.setPosition(position.x, this.engine.groundY - minY, position.z);
      this.entity.addChild(model);
      this.modelEntity = model;

      // Registra a colisão (obstáculo/esconderijo) um frame depois.
      this.engine.app.once('update', () => {
        const aabb = aabbXZ(this.entity);
        if (aabb && Number.isFinite(aabb.minX)) {
          this.engine.obstacles.push(aabb);
          this.collisionAABB = aabb;
        }
      });

      window.__debugChests = window.__debugChests || [];
      window.__debugChests.push({ entity: this.entity, aabb: aabbXZ(this.entity) });
    });

    this.engine.app.root.addChild(this.entity);
  }

  bindEvents() {
    this.events.on('input:keydown', ({ code }) => {
      if (code !== 'KeyF') return;
      this.onFDown();
    });
    this.events.on('input:keyup', ({ code }) => {
      if (code !== 'KeyF') return;
      this.onFUp();
    });
  }

  onPlayerEnter() {
    if (!this.isActive || this.isOpened) return;
    this.playerNearby = true;
    this.showPrompt('open');
  }

  onPlayerLeave() {
    this.playerNearby = false;
    this.cancelOpen();
    this.hidePrompt();
  }

  onFDown() {
    if (!this.playerNearby || !this.isActive || this.isOpened) return;
    if (this.isBeingOpened) return;
    this.fDownAt = performance.now();
    this.startOpen();
  }

  onFUp() {
    if (!this.isBeingOpened) return;
    const heldFor = (performance.now() - (this.fDownAt || performance.now())) / 1000;
    // Soltar antes da conclusão cancela a abertura.
    if (heldFor < OPEN_TIME) {
      this.cancelOpen();
      return;
    }
    this.cancelOpen();
  }

  startOpen() {
    this.isBeingOpened = true;
    this.openProgress = 0;
    this.showPrompt('using');
    this.events.emit('item:useStart', { item: this, duration: OPEN_TIME });
  }

  cancelOpen() {
    if (!this.isBeingOpened) return;
    this.isBeingOpened = false;
    this.openProgress = 0;
    this.events.emit('item:useCancel', { item: this });
    this.showPrompt('open');
  }

  update(dt) {
    // Proxidade sem trigger: checa distância direta (player pode passar).
    if (this.player && this.player.entity) {
      const chestPos = this.entity.getPosition();
      const playerPos = this.player.entity.getPosition();
      const distance = Math.hypot(chestPos.x - playerPos.x, chestPos.z - playerPos.z);
      if (distance <= INTERACTION_RADIUS && !this.playerNearby) {
        this.onPlayerEnter();
      } else if (distance > INTERACTION_RADIUS && this.playerNearby) {
        this.onPlayerLeave();
      }
    }

    if (this.isBeingOpened && !this.isOpened) {
      this.openProgress += dt / OPEN_TIME;
      this.events.emit('item:useProgress', { item: this, progress: this.openProgress });
      if (this.openProgress >= 1) {
        this.openChest();
      }
    }
  }

  openChest() {
    this.isBeingOpened = false;
    this.openProgress = 0;
    this.isOpened = true;
    this.hidePrompt();

    // Dropa um item aleatório perto do player (sempre dentro do raio do F).
    const ground = this.engine.groundY;
    const chestPos = this.entity.getPosition();
    const playerPos = this.player && this.player.entity
      ? this.player.entity.getPosition()
      : chestPos;
    const angle = Math.random() * Math.PI * 2;
    const dropX = playerPos.x + Math.cos(angle) * 0.8;
    const dropZ = playerPos.z + Math.sin(angle) * 0.8;

    const type = pickLoot();
    const item = new WorldItem({
      type,
      position: { x: dropX, y: ground, z: dropZ },
      engine: this.engine,
      events: this.events,
      player: this.player
    });
    this.events.emit('item:chestOpened', { chest: this, item, type });
    console.log('[LootChest] Baú aberto, dropou:', type, 'em', Math.round(dropX), Math.round(dropZ));
  }

  showPrompt(mode) {
    this.events.emit('item:prompt', { item: this, mode });
  }

  hidePrompt() {
    this.events.emit('item:prompt', { item: this, mode: 'hide' });
  }
}