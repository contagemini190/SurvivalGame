/**
 * Módulo Player: PlayerAnimation
 * Responsável por tocar as animações do jogador usando o manequim KayKit
 * (Mannequin_Medium.glb) + os 113 clips do kit (Rig_Medium_*.glb).
 *
 * O kit KayKit já entrega clips de corpo inteiro (sem root motion: o
 * deslocamento vem 100% do script de movimento). Por isso não precisa das
 * camadas/máscaras do kit antigo: uma única camada full-body cobre tudo.
 *
 * Estados suportados (clipe KayKit => ação):
 *  - Idle              -> Idle_A      (loop)
 *  - Walk              -> Walking_A   (loop, speed ajustada)
 *  - Run               -> Running_A   (loop, speed ajustada)
 *  - CrouchIdle        -> Crouching   (loop)
 *  - CrouchWalk        -> Sneaking    (loop, agachado andando)
 *  - JumpStart/J/Middle -> Jump_Start, Jump_Full_Long, Jump_Land
 *  - Hit               -> Hit_A       (reação a dano, não-loop)
 * Clips extras do kit ficam registrados para implementações futuras
 * (melee/ranged/dodge/special) — veja movimentos.txt.
 */
const STATE_IDLE = 'Idle';
const STATE_WALK = 'Walk';
const STATE_RUN = 'Run';
const STATE_CROUCH_IDLE = 'CrouchIdle';
const STATE_CROUCH_WALK = 'CrouchWalk';
const STATE_JUMP_START = 'JumpStart';
const STATE_JUMP_IDLE = 'JumpIdle';
const STATE_JUMP_LAND = 'JumpLand';
const STATE_HIT = 'Hit';
const STATE_PUNCH = 'Punch';
const STATE_DEATH = 'Death';
const STATE_INTERACT = 'Interact';
const STATE_PICKUP = 'Pickup';
const STATE_USE_ITEM = 'UseItem';
const STATE_WALK_BACKWARD = 'WalkBackward';
const STATE_DODGE_FORWARD = 'DodgeForward';
const STATE_DODGE_BACKWARD = 'DodgeBackward';
const STATE_DODGE_LEFT = 'DodgeLeft';
const STATE_DODGE_RIGHT = 'DodgeRight';

// Esquiva (dodge): direção -> estado/clip KayKit correspondente.
const DODGE_STATES = {
  forward: STATE_DODGE_FORWARD,
  backward: STATE_DODGE_BACKWARD,
  left: STATE_DODGE_LEFT,
  right: STATE_DODGE_RIGHT
};

const CLIP_IDLE = 'Idle_A';
const CLIP_WALK = 'Walking_A';
// Running_A do kit colapsa a malha (ossos vão a 0) e o personagem some;
// Running_B tem a mesma cadência e funciona.
const CLIP_RUN = 'Running_B';
const CLIP_CROUCH = 'Crouching';
const CLIP_CROUCH_WALK = 'Sneaking';
const CLIP_JUMP_START = 'Jump_Start';
const CLIP_JUMP_IDLE = 'Jump_Idle';
const CLIP_JUMP_LAND = 'Jump_Land';
const CLIP_HIT = 'Hit_A';
const CLIP_PUNCH = 'Melee_Unarmed_Attack_Punch_A';
const CLIP_DEATH = 'Death_A';
const CLIP_DEATH_POSE = 'Death_A_Pose';
const CLIP_INTERACT = 'Interact';
const CLIP_PICKUP = 'PickUp';
const CLIP_USE_ITEM = 'Use_Item';
const CLIP_WALK_BACKWARD = 'Walking_Backwards';
const CLIP_DODGE_FORWARD = 'Dodge_Forward';
const CLIP_DODGE_BACKWARD = 'Dodge_Backward';
const CLIP_DODGE_LEFT = 'Dodge_Left';
const CLIP_DODGE_RIGHT = 'Dodge_Right';

// Esquiva: direção -> clip KayKit.
const DODGE_CLIPS = {
  forward: CLIP_DODGE_FORWARD,
  backward: CLIP_DODGE_BACKWARD,
  left: CLIP_DODGE_LEFT,
  right: CLIP_DODGE_RIGHT
};

const BLEND_LOCOMOTION = 0.12;
const BLEND_AIR = 0.06;

// Velocidades de referência do ciclo de passada (m/s) usadas para ajustar a
// cadência do clipe ao deslocamento real (evita "patins" ao correr).
const REFERENCE_WALK_SPEED = 2.7;
const REFERENCE_RUN_SPEED = 4.86;

const JUMP_TAKEOFF_TIME = 0.6;
const CROUCH_FREEZE_AT = 0.26;

export default class PlayerAnimation {
  constructor(player) {
    this.player = player;
    this.entity = null;
    this.clips = {};
    this.layer = null;
    this.currentState = null;
    this.airState = false;
    this.hitTimer = 0;
    this.punchTimer = 0;
    this.jumpStartTimer = 0;
    this.interactTimer = 0;
    this.pickupTimer = 0;
    this.useItemTimer = 0;
    this.forceImmediateLocomotion = false;
    this._crouchFrozen = false;
    this.dodgeTimer = 0;
  }

  init(container, entity) {
    this.entity = entity;

    if (!container || !container.animations || !container.animations.length) {
      console.warn('[PlayerAnimation] container.animations ausente.');
      return;
    }
    if (!entity) {
      console.warn('[PlayerAnimation] modelEntity indisponível.');
      return;
    }

    console.log('[PlayerAnimation] Clips:', container.animations.map((a) => (a.resource && a.resource.name) || a.name));

    this.clips = this.findClips(container.animations, [
      CLIP_IDLE, CLIP_WALK, CLIP_RUN,
      CLIP_CROUCH, CLIP_CROUCH_WALK,
      CLIP_JUMP_START, CLIP_JUMP_IDLE, CLIP_JUMP_LAND,
      CLIP_HIT, CLIP_PUNCH, CLIP_DEATH, CLIP_DEATH_POSE,
      CLIP_INTERACT, CLIP_PICKUP, CLIP_USE_ITEM,
      CLIP_WALK_BACKWARD,
      CLIP_DODGE_FORWARD, CLIP_DODGE_BACKWARD, CLIP_DODGE_LEFT, CLIP_DODGE_RIGHT
    ]);
    if (!Object.keys(this.clips).length) {
      console.warn('[PlayerAnimation] Nenhum clip de animação compatível encontrado.');
      return;
    }

    if (!entity.anim) {
      entity.addComponent('anim', { activate: true });
    }

    const anim = entity.anim;
    anim.addLayer('full', 1, null, 'overwrite');
    this.layer = anim.findAnimationLayer('full');

    if (this.layer) {
      this.layer.assignAnimation(STATE_IDLE, this.clips[CLIP_IDLE].resource, 1, true);
      this.layer.assignAnimation(STATE_WALK, this.clips[CLIP_WALK].resource || this.clips[CLIP_IDLE].resource, 1, true);
      this.layer.assignAnimation(STATE_RUN, this.clips[CLIP_RUN].resource || this.clips[CLIP_WALK].resource || this.clips[CLIP_IDLE].resource, 1, true);
      this.layer.assignAnimation(STATE_CROUCH_IDLE, this.clips[CLIP_CROUCH].resource || this.clips[CLIP_IDLE].resource, 1, true);
      this.layer.assignAnimation(STATE_CROUCH_WALK, this.clips[CLIP_CROUCH_WALK].resource || this.clips[CLIP_CROUCH].resource || this.clips[CLIP_IDLE].resource, 1, true);
      this.layer.assignAnimation(STATE_JUMP_START, this.clips[CLIP_JUMP_START].resource || this.clips[CLIP_IDLE].resource, 1, false);
      this.layer.assignAnimation(STATE_JUMP_IDLE, this.clips[CLIP_JUMP_IDLE].resource || this.clips[CLIP_IDLE].resource, 1, true);
      this.layer.assignAnimation(STATE_JUMP_LAND, this.clips[CLIP_JUMP_LAND].resource || this.clips[CLIP_IDLE].resource, 1, false);
      this.layer.assignAnimation(STATE_HIT, this.clips[CLIP_HIT].resource || this.clips[CLIP_IDLE].resource, 1, false);
      // Soco: toca uma única vez (não-loop) quando o jogador ataca.
      this.layer.assignAnimation(STATE_PUNCH, this.clips[CLIP_PUNCH].resource || this.clips[CLIP_IDLE].resource, 1, false);
      // Morte: toca uma única vez (não-loop) e permanece na pose final.
      this.layer.assignAnimation(STATE_DEATH, this.clips[CLIP_DEATH].resource || this.clips[CLIP_IDLE].resource, 1, false);
      // Interação/pegar/usar item: tocam uma vez (não-loop).
      this.layer.assignAnimation(STATE_INTERACT, this.clips[CLIP_INTERACT].resource || this.clips[CLIP_IDLE].resource, 1, false);
      this.layer.assignAnimation(STATE_PICKUP, this.clips[CLIP_PICKUP].resource || this.clips[CLIP_IDLE].resource, 1, false);
      this.layer.assignAnimation(STATE_USE_ITEM, this.clips[CLIP_USE_ITEM].resource || this.clips[CLIP_IDLE].resource, 1, false);
      // Andar de costas: locomoção (loop) para quando o jogador recua (S).
      const walkBackwardClip = this.clips[CLIP_WALK_BACKWARD] && this.clips[CLIP_WALK_BACKWARD].resource;
      this.layer.assignAnimation(STATE_WALK_BACKWARD, walkBackwardClip || this.clips[CLIP_WALK].resource || this.clips[CLIP_IDLE].resource, 1, true);
      // Esquivas: tocam uma única vez (não-loop) para cada direção.
      for (const dir of Object.keys(DODGE_STATES)) {
        const clipRes = this.clips[DODGE_CLIPS[dir]] && this.clips[DODGE_CLIPS[dir]].resource;
        this.layer.assignAnimation(DODGE_STATES[dir], clipRes || this.clips[CLIP_WALK].resource || this.clips[CLIP_IDLE].resource, 1, false);
      }
      this.layer.play(STATE_IDLE);
    }

    this.currentState = null;
    this.airState = false;
    this.hitTimer = 0;
    this.jumpStartTimer = 0;
  }

  findClips(animationAssets, names) {
    const found = {};
    for (const asset of animationAssets) {
      if (!asset || !asset.resource) continue;
      const clipName = asset.resource.name || asset.name;
      const idx = names.indexOf(clipName);
      if (idx !== -1 && !found[clipName]) found[clipName] = asset;
    }
    return found;
  }

  /**
   * Reação de dano: toca Hit_A no corpo inteiro por `duration` segundos.
   * Durante esse período a locomoção fica congelada (hitTimer no update).
   */
  playHit(duration = 0.5) {
    if (!this.entity || !this.entity.anim || !this.layer) return;
    if (!this.clips[CLIP_HIT]) return;

    this.airState = false;
    this.hitTimer = duration;
    this.currentState = STATE_HIT;
    this.playState(STATE_HIT, BLEND_AIR);
  }

  /**
   * Soco: toca o clip de golpe desarmado uma única vez.
   * O jogador fica "preso" na pose por `duration` enquanto o dano é aplicado
   * (punchTimer no update; a locomoção espera).
   */
  playPunch(duration = 0.45) {
    if (!this.entity || !this.entity.anim || !this.layer) return;
    if (!this.clips[CLIP_PUNCH]) return;

    this.airState = false;
    this.punchTimer = duration;
    this.currentState = STATE_PUNCH;
    this.playState(STATE_PUNCH, 0);
  }

  /**
   * Esquiva: toca o clip Dodge_* da direção uma única vez.
   * O jogador fica "preso" na pose enquanto dura o dash (dodgeTimer no update;
   * a locomoção normal só volta quando o timer zera).
   */
  playDodge(direction, duration = 0.3) {
    if (!this.entity || !this.entity.anim || !this.layer) return;
    const state = DODGE_STATES[direction];
    if (!state || !this.clips[DODGE_CLIPS[direction]]) return;

    this.airState = false;
    this.punchTimer = 0;
    this.dodgeTimer = duration;
    this.currentState = state;
    this.playState(state, 0);
  }

  /**
   * Interação genérica (abrir porta, ativar algo): toca Interact uma vez.
   */
  playInteract(duration = 0.8) {
    if (!this.entity || !this.entity.anim || !this.layer) return;
    if (!this.clips[CLIP_INTERACT]) return;

    this.airState = false;
    this.pickupTimer = 0;
    this.useItemTimer = 0;
    this.currentState = STATE_INTERACT;
    this.playState(STATE_INTERACT, 0);
    // Timer para voltar à locomoção após a animação
    this.interactTimer = duration;
  }

  /**
   * Pegar item do chão: toca PickUp uma vez.
   */
  playPickup(duration = 0.9) {
    if (!this.entity || !this.entity.anim || !this.layer) return;
    if (!this.clips[CLIP_PICKUP]) return;

    this.airState = false;
    this.interactTimer = 0;
    this.useItemTimer = 0;
    this.currentState = STATE_PICKUP;
    const pickupClip = this.clips[CLIP_PICKUP].resource;
    this.layer.assignAnimation(
      STATE_PICKUP,
      pickupClip,
      pickupClip.duration > 0 ? pickupClip.duration / duration : 1,
      false
    );
    this.playState(STATE_PICKUP, 0);
    this.pickupTimer = duration;
  }

  /**
   * Usar item (comer/beber/aplicar): toca Use_Item uma vez.
   */
  playUseItem(duration = 1.2) {
    if (!this.entity || !this.entity.anim || !this.layer) return;
    if (!this.clips[CLIP_USE_ITEM]) return;

    this.airState = false;
    this.interactTimer = 0;
    this.pickupTimer = 0;
    this.currentState = STATE_USE_ITEM;
    const useClip = this.clips[CLIP_USE_ITEM].resource;
    this.layer.assignAnimation(
      STATE_USE_ITEM,
      useClip,
      useClip.duration > 0 ? useClip.duration / duration : 1,
      false
    );
    this.playState(STATE_USE_ITEM, 0);
    this.useItemTimer = duration;
  }

  /**
   * Morte: toca o clip de queda (Death_A) uma única vez e fica na pose final.
   * A partir daqui o jogador não volta a se mover (isAlive=false no Player).
   */
  playDeath() {
    if (!this.entity || !this.entity.anim || !this.layer) return;
    if (!this.clips[CLIP_DEATH]) return;

    this.airState = false;
    this.hitTimer = 0;
    this.punchTimer = 0;
    this.deathTimer = 0;
    this.deathPoseShown = false;
    this.currentState = STATE_DEATH;
    this.playState(STATE_DEATH, 0);
  }

  // Enquanto morto: deixa o Death_A tocar até o fim, então troca para a pose
  // final (Death_A_Pose) e congela nela (o jogador permanece deitado).
  updateDeath() {
    const layer = this.layer;
    if (this.deathPoseShown) return;

    const deathClip = this.clips[CLIP_DEATH] && this.clips[CLIP_DEATH].resource;
    const finished = !layer.playing || layer.activeStateCurrentTime >= (deathClip && deathClip.duration || 0);

    if (finished && !this.deathTimer) {
      this.deathTimer = 0;
      this.deathPoseShown = true;
      const poseClip = this.clips[CLIP_DEATH_POSE] && this.clips[CLIP_DEATH_POSE].resource;
      if (poseClip) {
        this.layer.assignAnimation(STATE_DEATH, poseClip, 1, false);
      }
      this.playState(STATE_DEATH, 0);
      if (this.layer.pause) this.layer.pause();
    }
  }

  playState(state, blend) {
    if (!this.layer) return;
    // Se a camada está pausada (congelada na pose de agachar), usa play() que
    // retoma do estado atual — transition() não desfaz o pause.
    if (!this.layer.playing) {
      this.layer.play(state);
      return;
    }
    if (this.layer.activeState !== state) {
      this.layer.transition ? this.layer.transition(state, blend) : this.layer.play(state);
    } else {
      this.layer.play(state);
    }
  }

  update(dt, move) {
    if (!this.entity || !this.entity.anim || !this.layer) return;
    if (this.currentState === STATE_DEATH) {
      this.updateDeath(dt);
      return;
    }
    if (this.interactTimer > 0) {
      this.interactTimer -= dt;
      if (this.interactTimer <= 0) this.finishItemAction();
      return;
    }
    if (this.pickupTimer > 0) {
      this.pickupTimer -= dt;
      if (this.pickupTimer <= 0) this.finishItemAction();
      return;
    }
    if (this.useItemTimer > 0) {
      this.useItemTimer -= dt;
      if (this.useItemTimer <= 0) this.finishItemAction();
      return;
    }
    if (this.punchTimer > 0) {
      this.punchTimer -= dt;
      return;
    }
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      return;
    }
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      return;
    }

    const moving = move.moving;
    const running = move.running;
    const speed = move.speed;
    const grounded = move.grounded;
    const ducking = move.ducking;

    let nextState;

    if (!grounded) {
      // Takeoff do pulo toca uma vez (JUMP_TAKEOFF_TIME); depois mantém a pose
      // de ar (Jump_Idle, que é um loop do corpo retraído).
      if (!this.airState) {
        this.airState = true;
        this.jumpStartTimer = JUMP_TAKEOFF_TIME;
        nextState = STATE_JUMP_START;
      } else if (this.jumpStartTimer > 0) {
        this.jumpStartTimer -= dt;
        nextState = STATE_JUMP_START;
      } else {
        nextState = STATE_JUMP_IDLE;
      }
    } else if (this.airState) {
      this.airState = false;
      nextState = STATE_JUMP_LAND;
    } else if (ducking) {
      nextState = moving ? STATE_CROUCH_WALK : STATE_CROUCH_IDLE;
    } else if (moving && move.backwards) {
      nextState = STATE_WALK_BACKWARD;
    } else {
      nextState = running ? STATE_RUN : moving ? STATE_WALK : STATE_IDLE;
    }

    // Agachar parado: congela o clip Crouching em um frame de pose agachada
    // (o clip é um ciclo de passada; sem congelar "caminha no lugar"). Ao sair
    // do agachar (pé/parado->mover) a playState() retoma com play().
    if (nextState === STATE_CROUCH_IDLE) {
      if (!this._crouchFrozen) {
        this._crouchFrozen = true;
      }
    } else if (this._crouchFrozen) {
      this._crouchFrozen = false;
    }

    // Ajusta a cadência do clipe de locomoção à velocidade real do movimento.
    const loco =
      nextState === STATE_RUN ? STATE_RUN :
      nextState === STATE_CROUCH_WALK ? STATE_CROUCH_WALK :
      nextState === STATE_WALK_BACKWARD ? STATE_WALK_BACKWARD :
      nextState === STATE_WALK ? STATE_WALK : null;
    if (loco && grounded && moving) {
      let clipRes;
      let ref;
      if (loco === STATE_RUN) {
        clipRes = this.clips[CLIP_RUN].resource;
        ref = REFERENCE_RUN_SPEED;
      } else if (loco === STATE_CROUCH_WALK) {
        clipRes = this.clips[CLIP_CROUCH_WALK].resource;
        ref = 1.2;
      } else if (loco === STATE_WALK_BACKWARD) {
        clipRes = (this.clips[CLIP_WALK_BACKWARD] && this.clips[CLIP_WALK_BACKWARD].resource) || this.clips[CLIP_WALK].resource;
        ref = REFERENCE_WALK_SPEED;
      } else {
        clipRes = this.clips[CLIP_WALK].resource || this.clips[CLIP_IDLE].resource;
        ref = REFERENCE_WALK_SPEED;
      }
      const targetSpeed = Math.max(0.5, (speed || ref) / ref);
      this.layer.assignAnimation(loco, clipRes, targetSpeed, true);
    }

    if (nextState !== this.currentState) {
      this.currentState = nextState;
      const blend = this.forceImmediateLocomotion ? 0 :
        nextState === STATE_JUMP_START ? BLEND_AIR :
        nextState === STATE_JUMP_LAND ? BLEND_AIR :
        BLEND_LOCOMOTION;
      this.forceImmediateLocomotion = false;

      if (nextState === STATE_CROUCH_IDLE) {
        // Toca o inÍcio do Crouching (pose agachada) e "congela" nela
        // (o clipe completo é um ciclo de passada). O pause é feito alguns
        // frames depois, quando activeStateCurrentTime chega em CROUCH_FREEZE_AT.
        this.playState(STATE_CROUCH_IDLE, 0);
      } else {
        this.playState(nextState, blend);
      }
    }

    // Congela a pose de agachar parado: a cada frame, se é CROUCH_IDLE e o
    // clip já passou do frame alvo (e ainda está tocando), pausa.
    if (nextState === STATE_CROUCH_IDLE && this._crouchFrozen) {
      if (this.layer && this.layer.playing && this.layer.activeStateCurrentTime >= CROUCH_FREEZE_AT) {
        this.layer.pause();
      }
    }
  }

  finishItemAction() {
    this.interactTimer = 0;
    this.pickupTimer = 0;
    this.useItemTimer = 0;
    this.currentState = STATE_IDLE;
    this.forceImmediateLocomotion = true;
    this.playState(STATE_IDLE, 0);
  }
}
