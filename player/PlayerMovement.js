/**
 * Módulo Player: PlayerMovement
 * Responsável por processar entrada de movimento,
 * aplicar velocidade e gravidade no jogador.
 */
import Constants from '../utils/Constants.js';

// --- Stamina ---
// Correr drena desde o início (sem os 10s "grátis" antigos).
const RUN_DRAIN_PER_SEC = 8;        // por segundo correndo
const RUN_RESTART_AT = 50;          // stamina mínima p/ (re)começar a correr
const RUN_STOP_AT = 10;             // %mínimo p/ correr: para de correr em <=10%
const STAMINA_RESTORE_PER_SEC = 4;  // recuperação mais lenta que o dreno

export default class PlayerMovement {
  constructor(player, engine) {
    this.player = player;
    this.velocity = { x: 0, y: 0, z: 0 };
    this.isGrounded = false;
    this.speed = 2.7;
    this.runMultiplier = 1.8;
    this.jumpForce = 6.0;
    this.gravity = 22.0;
    this.isRunning = false;
    this.groundY = 0;
    this.lastSpeed = 0;
    this.airTime = 0;
    this.groundTime = 0;
    this.haltJumpUntil = 0;
    this.haltMoveUntil = 0;
    this.time = 0;
    this.runTime = 0;
    this.jumpLocked = false;
    this._spaceWasDown = false;
    this.dodgeDir = { x: 0, z: 0 };
    this.dodgeTimer = 0;
    this.dodgeDuration = 0.3;
    this.dodgeSpeed = 8;
  }

  update(dt, cameraYaw = 0) {
    if (!this.player.entity) return;
    const input = this.player.input;
    if (!input) return;

    // Esquiva: em andamento, ignora totalmente a entrada e desloca na direção
    // travada no início do dash (com colisão/slide, sem gravidade).
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      const distance = this.dodgeSpeed * dt;
      const current = this.player.entity.getPosition();
      const dx = this.dodgeDir.x * distance;
      const dz = this.dodgeDir.z * distance;
      const nextX = current.x + dx;
      const nextZ = current.z + dz;
      if (this.canOccupy(nextX, nextZ)) {
        this.player.entity.translate(dx, 0, dz);
      } else if (this.canOccupy(nextX, current.z)) {
        this.player.entity.translate(dx, 0, 0);
      } else if (this.canOccupy(current.x, nextZ)) {
        this.player.entity.translate(0, 0, dz);
      }
      this.lastSpeed = this.dodgeSpeed;
      this.time += dt;
      return {
        moving: false, running: false, speed: this.dodgeSpeed,
        dirX: this.dodgeDir.x, dirZ: this.dodgeDir.z,
        grounded: true, velocityY: 0, ducking: false,
        backwards: false, dodging: this.dodgeTimer > 0
      };
    }

    const move = { x: 0, z: 0 };
    if (input.isKeyDown('KeyW') || input.isKeyDown('ArrowUp')) move.z -= 1;
    if (input.isKeyDown('KeyS') || input.isKeyDown('ArrowDown')) move.z += 1;
    if (input.isKeyDown('KeyA') || input.isKeyDown('ArrowLeft')) move.x -= 1;
    if (input.isKeyDown('KeyD') || input.isKeyDown('ArrowRight')) move.x += 1;

    // Converte a entrada (W/S/A/D) para o espaço do mundo, relativo à câmera:
    // W = longe da câmera (frente da tela), D = direita da câmera.
    const worldMove = this.cameraSpace(move.x, move.z);
    move.x = worldMove.x;
    move.z = worldMove.z;

const moving = move.x !== 0 || move.z !== 0;
    const ducking = this.player.isDucking;
    const stamina = this.player.stats.stamina;
    const staminaDt = Math.min(dt, 0.1);
    const blocked = this.time < this.haltMoveUntil;
    // Agachado pode se mover (sneak), porém devagar: sem anim de "run"; o kit
    // oferece Sneaking (andando agachado) e Running_Strafe_*/Walking_Backwards.
    const canMove = moving && !blocked;
    // Andar de costas: S pressionado (sem W) enquanto se move => usa o clip
    // Walking_Backwards e não permite correr (não existe "run de costas").
    const sDown = input.isKeyDown('KeyS') || input.isKeyDown('ArrowDown');
    const wDown = input.isKeyDown('KeyW') || input.isKeyDown('ArrowUp');
    const backwards = canMove && sDown && !wDown && !ducking;
    // Agachado não permite correr. Sangue crítico (<=2 barras) também não:
    // ferido, o jogador perde a capacidade de correr e só anda.
    const critical = !this.player.stats.canRun();
    const wantsRun = moving && !blocked && !ducking && !critical && !backwards && input.isKeyDown('ShiftLeft');
    // Correr consome stamina desde o início (sem "corrida grátis"). Só
    // (re)começa a correr com stamina >= RUN_RESTART_AT; quem já está correndo
    // continua até a stamina baixar de RUN_STOP_AT e então para (e segue
    // andando). Depois disso, precisa recuperar até RUN_RESTART_AT p/ correr de novo.
    const canSprint = this.isRunning || stamina >= RUN_RESTART_AT;
    if (canSprint && wantsRun && stamina > RUN_STOP_AT) {
      this.isRunning = true;
      this.player.stats.consumeStamina(RUN_DRAIN_PER_SEC * staminaDt);
      if (this.player.stats.stamina <= RUN_STOP_AT) {
        // Sem fôlego: para de correr, mas o player continua andando normalmente
        // (sem travar o movimento).
        this.isRunning = false;
        this.runTime = 0;
      }
    } else {
      this.isRunning = false;
      this.runTime = 0;
      // Recuperação lenta da stamina (mais demorado que o dreno).
      this.player.stats.restoreStamina(STAMINA_RESTORE_PER_SEC * staminaDt);
    }

    if (canMove) {
      const length = Math.sqrt(move.x * move.x + move.z * move.z);
      move.x /= length;
      move.z /= length;
      // Agachado anda devagar (sneak < walk < run).
      const moveSpeed = ducking
        ? this.speed * 0.5
        : this.isRunning ? this.speed * this.runMultiplier : this.speed;
      const distance = moveSpeed * dt;
      const current = this.player.entity.getPosition();
      const dx = move.x * distance;
      const dz = move.z * distance;
      const nextX = current.x + dx;
      const nextZ = current.z + dz;

      // O caminhão e os demais obstáculos são AABBs no plano XZ. Testamos
      // primeiro o movimento completo e depois cada eixo para permitir slide.
      if (this.canOccupy(nextX, nextZ)) {
        this.player.entity.translate(dx, 0, dz);
      } else if (this.canOccupy(nextX, current.z)) {
        this.player.entity.translate(dx, 0, 0);
      } else if (this.canOccupy(current.x, nextZ)) {
        this.player.entity.translate(0, 0, dz);
      }
      this.lastSpeed = moveSpeed;
    } else {
      this.lastSpeed = 0;
    }

    this.velocity.y -= this.gravity * dt;
    this.player.entity.translate(0, this.velocity.y * dt, 0);

    const pos = this.player.entity.getPosition();
    const wasGrounded = this.isGrounded;
    if (pos.y <= this.groundY) {
      this.player.entity.setPosition(pos.x, this.groundY, pos.z);
      this.velocity.y = 0;
      this.isGrounded = true;
    }

    // Pulo com delay: só dispara no instante em que se aperta Space e respeita um
    // cooldown (incluindo um atraso ao aterrissar) para não "rebater" sem parar.
    // Cada pulo consome metade da estamina (50); só pula de novo quando a estamina
    // estiver completamente cheia. Agachado não pula.
    const spaceDown = input.isKeyDown('Space');
    const JUMP_STAMINA_COST = 50;
    const enoughStamina = stamina >= JUMP_STAMINA_COST;
    const jumped = this.isGrounded && spaceDown && !this._spaceWasDown && this.time >= this.haltJumpUntil && !blocked && !ducking && enoughStamina && !this.jumpLocked;
    this._spaceWasDown = spaceDown;
    if (this.jumpLocked && this.player.stats.stamina >= this.player.stats.maxStamina) {
      this.jumpLocked = false;
    }
    if (jumped) {
      this.velocity.y = this.jumpForce;
      this.isGrounded = false;
      this.haltJumpUntil = this.time + 0.35;
      this.player.stats.consumeStamina(JUMP_STAMINA_COST);
      if (this.player.stats.stamina <= 0) {
        this.jumpLocked = true;
        this.haltMoveUntil = this.time + 1;
      }
    } else if (wasGrounded && !this.isGrounded) {
      // Saiu do chão por queda? Bloquear pulo por 0.15s extra ao pousar.
      this.haltJumpUntil = this.time + 0.15;
    }
    this.time += dt;

    return { moving: canMove, running: this.isRunning, speed: this.lastSpeed, dirX: move.x, dirZ: move.z, grounded: this.isGrounded, velocityY: this.velocity.y, ducking, backwards };
  }

  canOccupy(x, z) {
    const obstacles = (this.player.engine && this.player.engine.obstacles) || [];
    const radius = this.player.isDucking ? 0.35 : 0.45;
    for (const obstacle of obstacles) {
      if (
        x >= obstacle.minX - radius && x <= obstacle.maxX + radius &&
        z >= obstacle.minZ - radius && z <= obstacle.maxZ + radius
      ) {
        return false;
      }
    }
    return true;
  }

  // Converte um vetor local da câmera (W=-z, D=+x) para o espaço do mundo,
  // projetado no plano do chão. Reutilizado pelo deslocamento normal e pelo dodge.
  cameraSpace(dx, dz) {
    const cam = this.player.engine && this.player.engine.cameraEntity;
    if (cam) {
      const m = cam.getWorldTransform().data;
      // Frente da câmera = eixo -Z local projetado no plano do chão.
      const fzX = -m[8];
      const fzZ = -m[10];
      // Direita da câmera = eixo +X local projetado no plano do chão.
      const rx = m[0];
      const rz = m[2];
      const fLen = Math.hypot(fzX, fzZ) || 1;
      const rLen = Math.hypot(rx, rz) || 1;
      return {
        x: (fzX / fLen) * -dz + (rx / rLen) * dx,
        z: (fzZ / fLen) * -dz + (rz / rLen) * dx
      };
    }
    return { x: dx, z: dz };
  }

  /**
   * Inicia uma esquiva: trava a direção (relativa à câmera) e o timer do dash.
   * Restrições: só no chão, em pé e sem estar em outra esquiva.
   * O custo de stamina é cobrado pelo Player (tryDodge).
   */
  startDodge(direction) {
    if (this.dodgeTimer > 0 || !this.player.isAlive) return false;
    if (!this.isGrounded || this.player.isDucking) return false;
    if (this.time < this.haltMoveUntil) return false;

    const local = { x: 0, z: 0 };
    if (direction === 'forward') local.z = -1;
    else if (direction === 'backward') local.z = 1;
    else if (direction === 'left') local.x = -1;
    else if (direction === 'right') local.x = 1;
    else return false;

    const w = this.cameraSpace(local.x, local.z);
    const len = Math.hypot(w.x, w.z) || 1;
    this.dodgeDir = { x: w.x / len, z: w.z / len };
    this.dodgeTimer = this.dodgeDuration;
    this.isRunning = false;
    this.runTime = 0;
    return true;
  }

  // True enquanto o dash está ativo (usado para i-frames do zumbi).
  isDodging() {
    return this.dodgeTimer > 0;
  }
}
