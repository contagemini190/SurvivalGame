/**
 * Módulo Core: Game
 * Responsável por coordenar o ciclo de vida do jogo,
 * gerenciar a inicialização de sistemas e o estado global.
 */
import Engine from './Engine.js';
import Time from './Time.js';
import Input from './Input.js';
import Config from './Config.js';
import EventBus from '../utils/EventBus.js';
import Player from '../player/Player.js';
import Zombie from '../entities/Zombie.js';
import WorldItem from '../entities/WorldItem.js';
import LootChest from '../entities/LootChest.js';
import HudSystem from '../ui/HudSystem.js';
import ItemInteractionUI from '../ui/ItemInteractionUI.js';
import InventorySystem from '../ui/InventorySystem.js';
import Constants from '../utils/Constants.js';
import World from '../world/World.js';

export default class Game {
  constructor() {
    this.config = new Config();
    this.events = new EventBus();
    this.engine = new Engine(this.config, this.events);
    this.time = new Time();
    this.input = new Input(this.events);
    this.isRunning = false;
    this.player = null;
    this.hud = null;
    this.itemUI = null;
    this.inventory = null;
    this.zombies = [];
    this.worldItems = [];
    this.chests = [];
    this.isGameOver = false;
    this.world = null;
  }

  start() {
    this.isRunning = true;
    this.engine.init();
    this.world = new World(this.engine, this.events, this);
    this.time.start();
    this.input.init();

    window.addEventListener('error', (event) => {
      console.error('[RuntimeError]', event.message, event.filename, event.lineno, event.colno, event.error);
    });

    window.addEventListener('unhandledrejection', (event) => {
      console.error('[UnhandledRejection]', event.reason);
    });

    const playerEntity = this.engine.playerEntity;
    this.player = new Player(playerEntity, this.events, this.input, this.engine);
    window.__debugPlayer = this.player;
    window.__debugCamera = this.engine.cameraEntity;
    this.hud = new HudSystem(this.events);
    this.itemUI = new ItemInteractionUI();
    this.inventory = new InventorySystem(this.events);
    window.__debugGame = this;

    this.events.on(Constants.EVENTS.PLAYER_DEATH, () => {
      if (this.isGameOver) return;
      this.isGameOver = true;
      const screen = document.getElementById('death-screen');
      if (screen) screen.classList.add('visible');
    });

    // Reinicia a partida recarregando a página (reset completo de stats/IA).
    document.getElementById('btn-respawn').addEventListener('click', () => {
      window.location.reload();
    });

    // Soco do jogador: atinge o zumbi vivo mais próximo da origem do golpe
    // (dentro do alcance do ataque desarmado).
    this.events.on('player:attack', ({ damage, range, origin }) => {
      let target = null;
      let best = range;
      for (const zombie of this.zombies) {
        if (!zombie || !zombie.isAlive || !zombie.entity) continue;
        const p = zombie.entity.getPosition();
        const d = Math.hypot(p.x - origin.x, p.z - origin.z);
        if (d <= best) {
          best = d;
          target = zombie;
        }
      }
      if (target) {
        target.takeDamage(damage);
        this.events.emit('player:punchHit', { target, damage });
      }
    });

    // Itens: pegar (Press F) → animação pickup no player
    this.events.on('item:pickupRequest', ({ item }) => {
      if (!this.inventory.addItem(item.type)) {
        console.warn('[Game] Inventário cheio:', item.type);
        return;
      }
      item.confirmPickup();
    });

    // Itens: uso completo (Hold F) → item consumido, efeito aplicado via eventos no PlayerStats
    this.events.on('item:useComplete', ({ item }) => {
      console.log('[Game] Item usado:', item.type);
    });

    // Itens: destruídos (consumidos ou pegos) → remove da lista
    this.events.on('item:destroyed', ({ item }) => {
      const idx = this.worldItems.indexOf(item);
      if (idx !== -1) this.worldItems.splice(idx, 1);
    });

    // Baú aberto: o item dropado entra na lista de itens do mundo para
    // receber update (detecção de proximidade, glow e input F).
    this.events.on('item:chestOpened', ({ item }) => {
      if (item && this.worldItems.indexOf(item) === -1) {
        this.worldItems.push(item);
      }
    });

    // Itens: progresso de uso (barra circular)
    this.events.on('item:useProgress', ({ progress }) => {
      if (this.itemUI) this.itemUI.updateProgress(progress);
    });

    // Itens: prompt de interação (mostra/esconde UI)
    this.events.on('item:prompt', ({ mode }) => {
      if (this.itemUI) this.itemUI.setMode(mode);
    });

    // Após o modelo do jogador ser carregado, spawna um zumbi de teste nas
    // proximidades. Também aguarda o modelo do zumbi (asset próprio com
    // animações nativas) caso ainda não esteja carregado.
    this.events.on(Constants.EVENTS.PLAYER_SPAWN, () => {
      if (!this.spawnZombie()) {
        this.events.on(Constants.EVENTS.ZOMBIE_MODEL_READY, () => {
          this.spawnZombie();
        });
      }
    });

    // Spawna baús de loot após o chão existir (substitui os itens soltos).
    this.spawnLootChests();

    this.startGameLoop();
  }

  spawnZombie() {
    // Spawn bem à frente do jogador, mas FORA do raio de detecção (detectRange=20),
    // para o zumbi começar em patrulha e só correr quando o player se aproximar.
    const res = this.engine.createEnemyEntity(0, -28);
    if (!res) return false;
    const zombie = new Zombie({
      entity: res.entity,
      container: res.container,
      player: this.player,
      events: this.events,
      engine: this.engine
    });
    this.zombies.push(zombie);
    window.__debugZombie = zombie;
    return true;
  }

  // Spawna baús de loot: abrir com Hold F e coletar o item dropado.
  // Substitui os itens espalhados no chão (os itens agora saem dos baús).
  spawnLootChests() {
    const spawn = () => {
      const ground = this.engine.groundY;
      const chests = [
        { x: 6, z: -3 },
        { x: 0, z: -10 },
        { x: -8, z: -16 },
        { x: 8, z: -22 },
        { x: -3, z: -28 }
      ];
      for (const pos of chests) {
        const chest = new LootChest({
          position: { x: pos.x, y: ground, z: pos.z },
          engine: this.engine,
          events: this.events,
          player: this.player
        });
        this.chests.push(chest);
      }
      console.log('[Game] Baús de loot spawnados:', this.chests.length);
    };
    // Espera um frame para o chão existir
    setTimeout(spawn, 100);
  }

  startGameLoop() {
    const app = this.engine.app;
    const time = this.time;
    const player = this.player;
    const engine = this.engine;

    const orbit = { yaw: Math.PI / 4, pitch: Math.PI / 6, distance: 12 };

    app.on('update', (dt) => {
      time.update(performance.now());
      if (this.isGameOver) {
        this.world.update(dt);
        // Player morto: o mundo continua (zumbis voltam à patrulha pela IA),
        // apenas o controle e a câmera de órbita ficam parados atrás da tela.
        for (const zombie of this.zombies) {
          zombie.update(dt);
        }
        for (const item of this.worldItems) {
          if (item && item.isActive) item.update(dt);
        }
        for (const chest of this.chests) {
          if (chest && chest.isActive) chest.update(dt);
        }
        return;
      }
      player.update(dt, time, orbit.yaw);
      this.world.update(dt);

      for (const zombie of this.zombies) {
        zombie.update(dt);
      }

      for (const item of this.worldItems) {
        if (item && item.isActive) item.update(dt);
      }

      for (const chest of this.chests) {
        if (chest && chest.isActive) chest.update(dt);
      }

      if (engine.playerEntity && engine.cameraEntity) {
        const pos = engine.playerEntity.getPosition();

        const delta = this.input.getMouseDelta();
        orbit.yaw -= delta.x * 0.005;

        const cy = Math.cos(orbit.pitch);
        const camX = pos.x + orbit.distance * cy * Math.cos(orbit.yaw);
        const camY = pos.y + orbit.distance * Math.sin(orbit.pitch);
        const camZ = pos.z + orbit.distance * cy * Math.sin(orbit.yaw);

        const cameraTarget = new pc.Vec3(pos.x, pos.y + 2.25, pos.z);
        engine.cameraEntity.setPosition(camX, camY, camZ);
        engine.cameraEntity.lookAt(cameraTarget);
      }
    });
  }

  stop() {
    this.isRunning = false;
    this.engine.shutdown();
    this.time.stop();
  }
}
