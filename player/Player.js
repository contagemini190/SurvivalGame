/**
 * Módulo Player: Player
 * Responsável por representar a entidade jogador,
 * agregar componentes (stats, movement, animation) e
 * coordenar seu ciclo de vida.
 */
import PlayerStats from './PlayerStats.js';
import PlayerMovement from './PlayerMovement.js';
import PlayerAnimation from './PlayerAnimation.js';
import PlayerFootsteps from './PlayerFootsteps.js';
import PlayerPunchSound from './PlayerPunchSound.js';
import Constants from '../utils/Constants.js';
import Input from '../core/Input.js';

export default class Player {
  constructor(entity, events, input, engine) {
    this.entity = entity;
    this.events = events;
    this.input = input;
    this.engine = engine;
    this.stats = new PlayerStats(events);
    this.movement = new PlayerMovement(this);
    this.animation = new PlayerAnimation(this);
    this.footsteps = new PlayerFootsteps(this);
    this.footsteps.init();
    this.punchSound = new PlayerPunchSound(this);
    this.punchSound.init();
    this.isAlive = true;
    this.hitTimer = 0;
    this.punchTimer = 0;
    this.itemActionTimer = 0;
    this.actionPosition = null;
    this.attackCooldown = 0.8;
    this.punchDamage = 25;
    this.punchRange = 2.2;
    // Agachar é um toggle: C agacha (segura), C de novo levanta.
    this.isDucking = false;
    this.attackCooldownLeft = 0;
    this._lastAttackYaw = 0;
    this.time = 0;
    this.invulnerableUntil = 0;

    this.bindModelEvents();
    this.bindDamageEvents();
    this.bindDuckToggle();
    this.bindPunch();
    this.bindDodge();
    this.bindItemEvents();
  }

  bindItemEvents() {
    // Item: iniciar uso (Hold F) → toca animação de interação
    this.events.on('item:useStart', ({ item, duration }) => {
      if (!this.isAlive) return;
      this.lockItemAction(duration);
      this.animation.playInteract(duration);
    });

    // Item: uso cancelado → volta à locomoção
    this.events.on('item:useCancel', () => {
      if (!this.isAlive) return;
      this.itemActionTimer = 0;
    });

    // Item: uso completo → toca animação de uso de item
    this.events.on('item:useComplete', ({ item }) => {
      if (!this.isAlive) return;
      this.lockItemAction(0.45);
      this.animation.playUseItem(0.45);
    });

    // Item: pegar (Press F) → toca animação de pickup
    this.events.on('item:pickup', ({ item }) => {
      if (!this.isAlive) return;
      this.lockItemAction(0.35);
      this.animation.playPickup(0.35);
    });

    this.events.on('item:inventoryUse', () => {
      if (!this.isAlive) return;
      this.lockItemAction(0.45);
      this.animation.playUseItem(0.45);
    });

    this.events.on('player:punchHit', () => {
      if (this.isAlive) this.punchSound.play();
    });
  }

  bindModelEvents() {
    this.events.on(Constants.EVENTS.PLAYER_SPAWN, (data) => {
      if (data && data.modelContainer) {
        this.animation.init(data.modelContainer, data.modelEntity);
      }
    });
  }

  bindDamageEvents() {
    // Ao sofrer dano, toca o HitReact e congela o movimento por um instante.
    // Durante os i-frames da esquiva o dano é ignorado.
    this.events.on('player:damage', () => {
      if (!this.isAlive) return;
      if (this.isInvulnerable()) return;
      this.hitTimer = 0.5;
      this.animation.playHit(0.5);
    });

    // PlayerStats emite player:death quando o sangue chega a 0.
    this.events.on('player:death', () => {
      if (!this.isAlive) return;
      this.isAlive = false;
      this.hitTimer = 0;
      this.punchTimer = 0;
      this.movement.velocity.y = 0;
      this.movement.isGrounded = true;
      this.standUp();
      this.animation.playDeath();
      this.events.emit('player:death:done');
    });
  }

  // Clique esquerdo (button 0) dispara um soco quando o cooldown libera.
  // Emite 'player:attack' para o Game resolver o alvo zumbi dentro do alcance.
  bindPunch() {
    this.events.on('input:mousedown', ({ button }) => {
      if (button !== 0 || !this.isAlive) return;
      if (this.punchTimer > 0 || this.attackCooldownLeft > 0) return;

      this.punchTimer = 0.45;
      this.attackCooldownLeft = this.attackCooldown;
      this.animation.playPunch(0.45);
      const pos = this.entity.getPosition();
      this.events.emit('player:attack', {
        damage: this.punchDamage,
        range: this.punchRange,
        origin: { x: pos.x, y: pos.y, z: pos.z }
      });
    });
  }

  bindDuckToggle() {
    // C sozinho alterna agachado/de pé. Se estiver segurando W/A/S/D ou Shift
    // no instante do keydown, o C é ignorado (evita agachar enquanto corre).
    this.events.on('input:keydown', ({ code }) => {
      if (code !== 'KeyC' || !this.isAlive) return;
      if (this.input) {
        const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
        for (const k of keys) {
          if (this.input.isKeyDown(k)) return;
        }
      }
      this.isDucking = !this.isDucking;
    });
  }

  // Esquiva: S + Shift (juntos) dispara um dash exclusivamente para trás.
  // Consome metade da stamina. Funciona em qualquer ordem de pressão e não
  // dispara enquanto W estiver pressionado (evita esquiva ao correr/frear).
  bindDodge() {
    this._dodgeSDown = false;

    const isBackKey = (code) => code === 'KeyS' || code === 'ArrowDown';
    const isShiftKey = (code) => code === 'ShiftLeft' || code === 'ShiftRight';

    this.events.on('input:keydown', ({ code }) => {
      if (!this.isAlive) return;
      // S pressionado: dispara a esquiva se Shift já estiver segurando.
      if (isBackKey(code)) {
        if (this._dodgeSDown) return; // auto-repeat do teclado
        this._dodgeSDown = true;
        if (this.shiftHeld() && !this.forwardHeld()) this.tryDodge('backward');
        return;
      }
      // Shift pressionado com S já segurado: mesma esquiva.
      if (isShiftKey(code) && this._dodgeSDown && !this.forwardHeld()) {
        this.tryDodge('backward');
      }
    });

    this.events.on('input:keyup', ({ code }) => {
      if (isBackKey(code)) this._dodgeSDown = false;
    });
  }

  shiftHeld() {
    return this.input && (this.input.isKeyDown('ShiftLeft') || this.input.isKeyDown('ShiftRight'));
  }

  forwardHeld() {
    return this.input && (this.input.isKeyDown('KeyW') || this.input.isKeyDown('ArrowUp'));
  }

  tryDodge(direction) {
    if (!this.isAlive) return;
    if (this.isInvulnerable()) return;
    if (this.punchTimer > 0 || this.hitTimer > 0 || this.itemActionTimer > 0) return;
    // Esquiva custa metade da stamina (50 se a barra máxima for 100).
    const cost = Math.max(1, Math.round((this.stats.maxStamina || 100) * 0.5));
    if (this.stats.stamina < cost) return;
    if (!this.movement.startDodge(direction)) return;

    this.stats.consumeStamina(cost);
    this.animation.playDodge(direction, this.movement.dodgeDuration);
    // I-frames: fica imune ao dano um pouco além da duração do dash.
    // (usa o mesmo clock do keydown: performance.now()).
    this.invulnerableUntil = this.perfNow() + 0.35;
  }

  perfNow() {
    return performance.now() / 1000;
  }

  // Imune ao dano durante/logo após a esquiva (i-frames).
  isInvulnerable() {
    return this.perfNow() < this.invulnerableUntil;
  }

  // True durante o dash (usado pelo zumbi para pular o ataque).
  isDodging() {
    return this.isInvulnerable() || (this.movement && this.movement.isDodging());
  }

  standUp() {
    this.isDucking = false;
  }

  update(dt, time, cameraYaw) {
    // Morto: mantém apenas a animação de morte tocando (transição para a pose).
    if (!this.isAlive) {
      this.animation.update(dt, {
        moving: false, running: false, speed: 0,
        grounded: true, velocityY: 0, ducking: false
      });
      this.footsteps.update(dt, { moving: false });
      return;
    }
    this.time = time.elapsedTime;
    this.stats.update(dt, time.elapsedTime);
    if (this.attackCooldownLeft > 0) this.attackCooldownLeft -= dt;

    // Durante o soco o jogador para (cruz de punho fica parado).
    if (this.punchTimer > 0) {
      this.punchTimer -= dt;
      this.animation.update(dt, {
        moving: false, running: false, speed: 0,
        grounded: true, velocityY: 0, ducking: false
      });
      this.footsteps.update(dt, { moving: false });
      return;
    }

    // Durante a reação de dano o jogador fica parado (HitReact).
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      this.animation.update(dt, {
        moving: false, running: false, speed: 0,
        grounded: true, velocityY: 0, ducking: false
      });
      this.footsteps.update(dt, { moving: false });
      return;
    }

    // Comer, beber ou pegar item bloqueia completamente a locomoção.
    if (this.itemActionTimer > 0) {
      this.itemActionTimer -= dt;
      if (this.actionPosition) {
        this.entity.setPosition(this.actionPosition.x, this.actionPosition.y, this.actionPosition.z);
      }
      this.movement.isRunning = false;
      this.movement.runTime = 0;
      this.movement.lastSpeed = 0;
      this.animation.update(dt, {
        moving: false, running: false, speed: 0,
        grounded: true, velocityY: 0, ducking: false
      });
      this.footsteps.update(dt, { moving: false });
      if (this.itemActionTimer <= 0) this.actionPosition = null;
      return;
    }

    const move = this.movement.update(dt, cameraYaw);
    // Emite atividade para o PlayerStats ajustar drenos (idle/walk/run)
    const activity = move.moving ? (move.running ? 'run' : 'walk') : 'idle';
    this.events.emit('player:activity', { activity });
    this.footsteps.update(dt, move);
    if (move) {
      this.animation.update(dt, move);
      this._lastMove = move;

      if (move.moving && (move.dirX !== 0 || move.dirZ !== 0)) {
        // Andando de costas: o modelo encara a câmera (oposto ao movimento),
        // assim ao girar a câmera ele continua se afastando (caminha "de costas").
        this.faceDirection(move.backwards ? -move.dirX : move.dirX, move.backwards ? -move.dirZ : move.dirZ);
      }
    }
  }

  lockItemAction(duration) {
    this.itemActionTimer = duration;
    const position = this.entity.getPosition();
    this.actionPosition = { x: position.x, y: position.y, z: position.z };
    this.movement.isRunning = false;
    this.movement.runTime = 0;
    this.movement.lastSpeed = 0;
  }

  /**
   * Rotaciona o personagem para encarar a direção de deslocamento (dx, dz).
   * A frente do modelo (manequim KayKit) é +Z quando yaw=0, logo
   * yaw = atan2(dx, dz) (sem offset de 180° do kit antigo).
   */
  faceDirection(dx, dz) {
    const entity = this.entity;
    if (!entity) return;
    const targetYaw = Math.atan2(dx, dz) * 180 / Math.PI;
    let current;
    if (this._yaw === undefined) {
      this._yaw = entity.getLocalEulerAngles().y || 0;
    }
    current = this._yaw;
    const delta = ((targetYaw - current + 540) % 360) - 180;
    this._yaw = current + delta;
    entity.setLocalEulerAngles(0, this._yaw, 0);
  }
}
