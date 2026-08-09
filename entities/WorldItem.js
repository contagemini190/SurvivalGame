/**
 * Módulo Items: WorldItem
 * Itens de mundo (água, comida, médico) com interação:
 * - Hold F (segurar): usa imediatamente com barra circular, consome o item
 * - Press F (toque): pega para o inventário
 * Animações KayKit: INTERACT, PICKUP, USE_ITEM, THROW, SPAWN_AIR, SPAWN_GROUND
 */
import Constants from '../utils/Constants.js';

const ITEM_TYPES = {
  WATER: 'water',             // soda → hidratação
  WATER_MILKSHAKE: 'milkshake', // frappe → hidratação maior
  FOOD: 'food',               // maçã → energia
  FOOD_PIZZA: 'pizza',        // caixa de pizza → energia maior
  MEDICAL: 'medical'          // caixa vermelha → sangue/vida
};

const ITEM_CONFIG = {
  [ITEM_TYPES.WATER]: {
    color: '#1677ff',
    label: 'Água',
    restore: { hydration: 35 },      // % de hidratação
    model: {
      url: '/assets/kenney_food-kit/Models/GLB%20format/soda-bottle.glb',
      scale: 0.55
    }
  },
  [ITEM_TYPES.WATER_MILKSHAKE]: {
    color: '#f3a6d8',
    label: 'Milkshake',
    restore: { hydration: 60 },
    model: {
      url: '/assets/kenney_food-kit/Models/GLB%20format/frappe.glb',
      scale: 0.6
    }
  },
  [ITEM_TYPES.FOOD]: {
    color: '#ffd21f',
    label: 'Comida',
    restore: { energy: 1200 },       // energia (escala 5000)
    model: {
      url: '/assets/kenney_food-kit/Models/GLB%20format/apple.glb',
      scale: 0.65
    }
  },
  [ITEM_TYPES.FOOD_PIZZA]: {
    color: '#f28c28',
    label: 'Caixa de Pizza',
    restore: { energy: 3000 }, // 60% da fome máxima
    tint: '#8a5a2b',           // box branco do kit → cor de papelão
    model: {
      url: '/assets/kenney_food-kit/Models/GLB%20format/pizza-box.glb',
      scale: 0.7
    }
  },
  [ITEM_TYPES.MEDICAL]: {
    color: '#e3262e',
    label: 'Kit Médico',
    restore: { blood: 25, health: 15 }, // % sangue + vida
    model: { primitive: 'box', scale: 0.3 }
  }
};

const INTERACTION_RADIUS = 1.8;
const HOLD_TIME = 1.5;        // segundos para usar (Hold F)
const PICKUP_COOLDOWN = 0.3;  // debounce Press F

function colorFromHex(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return new pc.Color(
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255
  );
}

export default class WorldItem {
  constructor({ type, position, engine, events, player }) {
    this.type = type;
    this.config = ITEM_CONFIG[type];
    this.engine = engine;
    this.events = events;
    this.player = player;
    this.isActive = true;
    this.isBeingUsed = false;
    this.useProgress = 0;
    this.lastPickupTime = 0;
    this.playerNearby = false;

    this.createEntity(position);
    this.bindEvents();
  }

  createEntity(position) {
    const { primitive, radius, height, scale } = this.config.model;

    this.entity = new pc.Entity(`item_${this.type}`);
    this.entity.setPosition(position.x, position.y, position.z);

    // Modelos Kenney: preserva a malha/textura original e usa o container
    // nativo do PlayCanvas, como os modelos do player e do zumbi.
    if (this.config.model.url) {
      this.engine.app.assets.loadFromUrl(this.config.model.url, 'container', (err, asset) => {
        if (err || !asset || !asset.resource) {
          console.warn(`[WorldItem] Falha ao carregar modelo ${this.type}:`, err || 'asset vazio');
          return;
        }
        const model = asset.resource.instantiateRenderEntity({
          castShadows: true,
          receiveShadows: true
        });
        model.setLocalScale(scale, scale, scale);
        this.entity.addChild(model);
        this.modelEntity = model;
        if (this.config.tint) this.applyTint(model);
      });
    }

    if (!primitive) {
      this.engine.app.root.addChild(this.entity);
      this.setupInteraction(position);
      return;
    }

    const itemColor = colorFromHex(this.config.color);
    const material = new pc.StandardMaterial();
    material.diffuse = itemColor.clone();
    material.emissive = itemColor.clone().mulScalar(0.25);
    material.update();

    this.entity.addComponent('render', {
      type: primitive,
      material,
      castShadows: true,
      receiveShadows: true
    });

    if (primitive === 'cylinder') {
      this.entity.setLocalScale(radius * 2, height, radius * 2);
    } else if (primitive === 'sphere') {
      this.entity.setLocalScale(radius * 2, radius * 2, radius * 2);
    } else {
      this.entity.setLocalScale(scale.x || scale, scale.y || scale, scale.z || scale);
    }

    const halfHeight = primitive === 'cylinder' ? height / 2 :
      primitive === 'sphere' ? radius : (scale.y || scale) / 2;
    this.entity.setPosition(position.x, position.y + halfHeight, position.z);
    this.engine.app.root.addChild(this.entity);

    this.setupInteraction(position);
  }

  applyTint(model) {
    // O kit usa uma paleta compartilhada e o box de pizza cai numa célula
    // branca; aplica um tint (multiplicado à textura) para ganhar cor.
    const tint = colorFromHex(this.config.tint);
    const meshes = model.render && model.render.meshInstances;
    if (!meshes) return;
    for (const mi of meshes) {
      const m = mi.material;
      if (!m) continue;
      m.diffuse = tint.clone();
      m.diffuseT = true;
      m.metalness = 0;
      m.update();
    }
  }

  setupInteraction() {
    // Glow pulsante (efeito visual de interatividade)
    this.glowTimer = 0;
    this.glowSpeed = 1.8;
    this.glowIntensity = 0.25;
    this.baseColor = colorFromHex(this.config.color);
    this.mat = this.entity.render && this.entity.render.meshInstances.length
      ? this.entity.render.meshInstances[0].material
      : null;

    // Collider de trigger para detecção de proximidade
    this.entity.addComponent('collision', {
      type: 'sphere',
      radius: INTERACTION_RADIUS
    });
    this.entity.collision.on('triggerenter', (other) => {
      if (other.tags && other.tags.has('player')) this.onPlayerEnter();
    });
    this.entity.collision.on('triggerleave', (other) => {
      if (other.tags && other.tags.has('player')) this.onPlayerLeave();
    });
  }

  bindEvents() {
    // Input de F (keydown/keyup) para Hold/Press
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
    if (!this.isActive) return;
    this.playerNearby = true;
    this.showPrompt('hold');
  }

  onPlayerLeave() {
    this.playerNearby = false;
    this.cancelUse();
    this.hidePrompt();
  }

  onFDown() {
    if (!this.playerNearby || !this.isActive) return;
    if (this.isBeingUsed) return;
    this.fDownAt = performance.now();
    this.startUse();
  }

  onFUp() {
    if (!this.isBeingUsed) return;

    const heldFor = (performance.now() - (this.fDownAt || performance.now())) / 1000;
    if (heldFor < HOLD_TIME) {
      // Toque rápido = pegar para o inventário.
      this.cancelUse();
      if (this.playerNearby && this.isActive && Date.now() - this.lastPickupTime > PICKUP_COOLDOWN * 1000) {
        this.pickup();
      }
      return;
    }

    // Soltar antes da conclusão cancela o uso.
    this.cancelUse();
  }

  startUse() {
    this.isBeingUsed = true;
    this.useProgress = 0;
    this.showPrompt('using');
    this.events.emit('item:useStart', { item: this, duration: HOLD_TIME });
  }

  cancelUse() {
    if (!this.isBeingUsed) return;
    this.isBeingUsed = false;
    this.useProgress = 0;
    this.events.emit('item:useCancel', { item: this });
    this.showPrompt('hold');
  }

  update(dt) {
    if (this.isActive && this.player && this.player.entity) {
      const itemPos = this.entity.getPosition();
      const playerPos = this.player.entity.getPosition();
      const distance = Math.hypot(itemPos.x - playerPos.x, itemPos.z - playerPos.z);
      if (distance <= INTERACTION_RADIUS && !this.playerNearby) {
        this.onPlayerEnter();
      } else if (distance > INTERACTION_RADIUS && this.playerNearby) {
        this.onPlayerLeave();
      }
    }

    // Glow pulsante sempre ativo quando o item existe
    this.glowTimer += dt * this.glowSpeed;
    const pulse = (Math.sin(this.glowTimer) * 0.5 + 0.5) * this.glowIntensity;
    if (this.mat) {
      const c = this.baseColor.clone().mulScalar(pulse);
      this.mat.emissive = c;
      this.mat.update();
    }

    // Progresso de uso (Hold F)
    if (this.isBeingUsed) {
      this.useProgress += dt / HOLD_TIME;
      this.events.emit('item:useProgress', { item: this, progress: this.useProgress });
      if (this.useProgress >= 1) {
        this.completeUse();
      }
    }
  }

  completeUse() {
    this.isBeingUsed = false;
    this.useProgress = 0;
    this.applyEffect();
    this.events.emit('item:useComplete', { item: this });
    this.destroy(); // item consumido
  }

  applyEffect() {
    const { restore } = this.config;
    if (restore.hydration) this.events.emit('player:hydrate', { amount: restore.hydration });
    if (restore.energy) this.events.emit('player:feed', { amount: restore.energy });
    if (restore.blood) this.events.emit('player:healBlood', { amount: restore.blood });
    if (restore.health) this.events.emit('player:heal', { amount: restore.health });
  }

  pickup() {
    this.lastPickupTime = Date.now();
    this.events.emit('item:pickupRequest', { item: this, type: this.type });
  }

  confirmPickup() {
    this.events.emit('item:pickup', { item: this, type: this.type });
    this.destroy();
  }

  showPrompt(mode) {
    // mode: 'hold' | 'using' | 'pickup'
    this.events.emit('item:prompt', { item: this, mode });
  }

  hidePrompt() {
    this.events.emit('item:prompt', { item: this, mode: 'hide' });
  }

  destroy() {
    if (!this.isActive) return;
    this.isActive = false;
    this.hidePrompt();
    this.events.emit('item:destroyed', { item: this });
    if (this.entity) {
      this.entity.destroy();
      this.entity = null;
    }
  }
}
