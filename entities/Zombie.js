/**
 * Módulo Entities: Zombie
 * Representa zumbis com IA básica (patrulha, perseguição e ataque
 * corpo a corpo ao jogador).
 *
 * Máquina de estados: Idle -> Chase -> Attack.
 * - Idle: parado, aguarda o jogador entrar no raio de detecção.
 * - Chase: persegue o jogador (correndo).
 * - Attack: dentro do alcance, ataca com cooldown e aplica dano ao jogador.
 *
 * Usa o asset nativo do kit (Zombie_Basic.gltf), que já traz as próprias
 * animações: Idle / Walk / Run / Idle_Attack / HitReact / Death etc.
 */

const STATE_IDLE = 'Idle';
const STATE_WALK = 'Walk';
const STATE_RUN = 'Run';
const STATE_ATTACK = 'Attack';
const STATE_HIT = 'Hit';
const STATE_DEATH = 'Death';

const CLIP_IDLE = 'Idle';
const CLIP_WALK = 'Walk';
const CLIP_RUN = 'Run';
const CLIP_ATTACK = 'Idle_Attack';
const CLIP_HIT = 'HitReact';
const CLIP_DEATH = 'Death';

// Testa se o segmento 2D (a->b) intersecta um retângulo alinhado aos eixos
// (clamping de ponto mais próximo). Retorna a distância de intersecção (>=0)
// ou null se não há obstrução.
function segmentHitsAABB(ax, az, bx, bz, minX, maxX, minZ, maxZ) {
  let tMin = 0;
  let tMax = 1;
  const dx = bx - ax;
  const dz = bz - az;

  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > tMax) return false;
      if (r > tMin) tMin = r;
    } else {
      if (r < tMin) return false;
      if (r < tMax) tMax = r;
    }
    return true;
  };

  if (!clip(-dx, ax - minX)) return null;
  if (!clip(dx, maxX - ax)) return null;
  if (!clip(-dz, az - minZ)) return null;
  if (!clip(dz, maxZ - az)) return null;
  return tMin;
}

export default class Zombie {
  constructor({ entity, container, player, events, engine }) {
    this.entity = entity;
    this.player = player;
    this.events = events;
    this.engine = engine;

    this.health = 100;
    this.isAlive = true;

    // IA
    this.detectRange = 20;
    // Histerese: o zumbi em perseguição só volta a patrulhar quando o player
    // sai deste raio (evita ligar/desligar a corrida no limite da visão).
    this.chaseExitRange = this.detectRange + 3;
    this.attackRange = 0.8;
    // Raio de saída do ataque: só volta a perseguir quando o player se
    // afasta para além deste limite (histerese). Evita oscilar entre
    // corrida e ataque no limite do alcance (que buga a animação).
    this.attackExitRange = this.attackRange + 1.2;
    this.attackCooldown = 2.0;
    this.attackDamage = 10;
    this.moveSpeed = 3.2;        // corrida (perseguição)
    this.patrolWalkSpeed = 1.8;  // andar de patrulha
    this.patrolRadius = 6;       // raio ao redor do spawn
    this.attackTimer = 0;
    this.hitTimer = 0;   // >0 enquanto a reação de dano (HitReact) toca
    this.runSoundReady = false; // true quando o mp3 carregou
    this.state = 'patrol';
    this.currentState = null;

    // Patrulha
    const pos = this.entity.getPosition();
    this.spawnPoint = { x: pos.x, z: pos.z };
    this.patrolTarget = null;
    this.patrolPhase = 'idle';   // 'idle' | 'walk'
    this.patrolWaitTimer = 0;
    this.searchTimer = 0;
    this.searchPauseTimer = 0;
    this.searchDirection = { x: 0, z: 0 };
    this.stuckFrames = 0;
    this.reverseFrames = 0;
    this.reverseDirection = { x: 0, z: 0 };
    this.avoidTimer = 0;
    this.avoidDirection = { x: 0, z: 0 };
    this.noProgressTimer = 0;

    this.setupAnimation(container);
    this.setupRunSound();
    this.setupAttackSound();
  }

  // Carrega o som de ataque do kit e associa ao componente de áudio do zumbi.
  setupAttackSound() {
    const app = this.engine && this.engine.app;
    if (!app || !app.assets) return;
    const url = '/assets/audio/zombie-atack.mp3';
    app.assets.loadFromUrl(url, 'audio', (err, asset) => {
      if (err || !asset || !asset.resource) {
        console.warn('Falha ao carregar som de ataque do zumbi:', err || 'asset vazio');
        return;
      }
      this.attackSoundAsset = asset;
    });
  }

  // Carrega o som de corrida do kit e associa ao componente de áudio do zumbi
  // (som 3D posicional: volume diminui com a distância até o player/câmera).
  setupRunSound() {
    const app = this.engine && this.engine.app;
    if (!app || !app.assets) return;
    const url = '/assets/audio/zombie-sound-corendo.mp3';
    app.assets.loadFromUrl(url, 'audio', (err, asset) => {
      if (err || !asset || !asset.resource) {
        console.warn('Falha ao carregar som do zumbi:', err || 'asset vazio');
        return;
      }
      if (!this.entity.sound) {
        this.entity.addComponent('sound');
      }
      if (!this.entity.sound.slot('run')) {
        this.entity.sound.addSlot('run', {
          asset,
          loop: true,
          volume: 0.7,
          pitch: 1,
          position: [0, 0, 0]
        });
      }
      this.runSoundReady = true;
    });
  }

  setupAnimation(container) {
    if (!this.entity.anim) {
      this.entity.addComponent('anim', { activate: true });
    }

    const anim = this.entity.anim;
    anim.addLayer('full', 1, null, 'overwrite');
    this.layer = anim.findAnimationLayer('full');

    if (!this.layer) return;
    const idleClip = this.findClip(container, CLIP_IDLE);
    const walkClip = this.findClip(container, CLIP_WALK);
    const runClip = this.findClip(container, CLIP_RUN);
    const attackClip = this.findClip(container, CLIP_ATTACK);
    const hitClip = this.findClip(container, CLIP_HIT);
    const deathClip = this.findClip(container, CLIP_DEATH);
    this.clip = runClip || walkClip || idleClip;
    if (idleClip) this.layer.assignAnimation(STATE_IDLE, idleClip, 1, true);
    if (walkClip) this.layer.assignAnimation(STATE_WALK, walkClip, 1, true);
    if (runClip) this.layer.assignAnimation(STATE_RUN, runClip, 1, true);
    // Idle_Attack em loop: velocidade 0.55 para o golpe não parecer acelerado
    // (o clip nativo é rápido). O dano só ocorre a cada attackCooldown.
    if (attackClip) this.layer.assignAnimation(STATE_ATTACK, attackClip, 0.55, true);
    // HitReact: toca uma única vez quando o zumbi recebe dano (não faz loop).
    if (hitClip) this.layer.assignAnimation(STATE_HIT, hitClip, 1, false);
    // Death: toca uma única vez e não repete.
    if (deathClip) this.layer.assignAnimation(STATE_DEATH, deathClip, 1, false);
    this.layer.play(STATE_IDLE);
    if (this.entity.setLayersDirty) this.entity.setLayersDirty(true);
  }

  findClip(container, name) {
    if (!container || !container.animations) return null;
    for (const asset of container.animations) {
      if (!asset || !asset.resource) continue;
      const clipName = asset.resource.name || asset.name;
      if (clipName === name) return asset.resource;
    }
    return null;
  }

  spawn(x, z) {
    this.entity.setPosition(x, this.engine.groundY, z);
    this.isAlive = true;
    this.spawnPoint = { x, z };
    this.patrolTarget = null;
    this.patrolPhase = 'idle';
    this.state = 'patrol';
  }

  // Escolhe um novo ponto de patrulha aleatório dentro do raio do spawn.
  choosePatrolTarget() {
    const hx = this.spawnPoint.x;
    const hz = this.spawnPoint.z;
    const r = this.patrolRadius * Math.sqrt(Math.random());
    const a = Math.random() * Math.PI * 2;
    this.patrolTarget = {
      x: hx + r * Math.cos(a),
      z: hz + r * Math.sin(a)
    };
  }

  setPatrolCenter(position) {
    this.spawnPoint = { x: position.x, z: position.z };
    this.patrolTarget = null;
  }

  update(dt) {
    if (!this.isAlive || !this.player || !this.player.entity) return;

    // Player morto: o zumbi perde o interesse e começa uma ronda ao redor
    // da posição atual, sem voltar ao ponto de origem.
    if (!this.player.isAlive) {
      if (this.state !== 'patrol') {
        if (this.state === 'chase') this.updateRunSound(false);
        this.state = 'patrol';
        this.setPatrolCenter(this.entity.getPosition());
        this.patrolPhase = 'idle';
        this.patrolWaitTimer = 0.5;
      }
      if (this.hitTimer > 0) {
        this.hitTimer -= dt;
        this.playAnimation(STATE_HIT);
        return;
      }
      this.updatePatrol(dt, this.entity.getPosition());
      return;
    }

    // Reação de dano: congela a IA enquanto a animação HitReact toca.
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      this.playAnimation(STATE_HIT);
      return;
    }

    const myPos = this.entity.getPosition();
    const playerPos = this.player.entity.getPosition();
    const dx = playerPos.x - myPos.x;
    const dz = playerPos.z - myPos.z;
    const dist = Math.hypot(dx, dz);

    this.attackTimer -= dt;

    // Linha de visada: false se algum obstáculo (AABB) estiver entre o zumbi
    // e o player. Usado para stealth — escondido atrás de um bloco o zumbi
    // não detecta e não persegue.
    const visible = this.hasLineOfSight(myPos, playerPos);

    // Busca curta após perder o player: avança na última direção, para e só
    // depois retorna à patrulha. Se o player reaparecer, retoma a perseguição.
    if (this.state === 'search') {
      if (visible && dist <= this.detectRange) {
        this.state = 'chase';
        this.searchTimer = 0;
      } else if (this.searchTimer > 0) {
        this.searchTimer -= dt;
        const moved = this.moveWithCollision(
          this.searchDirection.x * this.moveSpeed * dt,
          this.searchDirection.z * this.moveSpeed * dt
        );
        this.faceTowards(
          moved.moving ? moved.x : this.searchDirection.x,
          moved.moving ? moved.z : this.searchDirection.z
        );
        this.playAnimation(moved.moving ? STATE_RUN : STATE_IDLE);
        return;
      } else if (this.searchPauseTimer > 0) {
        this.searchPauseTimer -= dt;
        this.playAnimation(STATE_IDLE);
        return;
      } else {
        this.state = 'patrol';
        this.setPatrolCenter(this.entity.getPosition());
        this.patrolPhase = 'idle';
        this.patrolWaitTimer = 0.4;
      }
    }

    // Máquina de estados com histerese:
    // - attack: parado atacando; só sai se o player sair de attackExitRange.
    // - chase: persegue correndo; só volta a patrulhar se o player sair de chaseExitRange.
    // - patrol: para/anda aleatoriamente; vira chase se o player entrar em detectRange.
    if (this.state === 'attack') {
      if (dist > this.attackExitRange) {
        this.state = dist <= this.detectRange ? 'chase' : 'patrol';
        if (this.state === 'patrol') this.setPatrolCenter(myPos);
      }
    } else if (dist <= this.attackRange && visible) {
      // Dentro do alcance de ataque (vindo de qualquer estado) -> ataca parado.
      this.state = 'attack';
    } else if (this.state === 'chase') {
      // Perdeu a linha de visada -> para de perseguir (o jogador se escondeu).
      if (!visible) {
        const directionLength = Math.hypot(dx, dz) || 1;
        this.state = 'search';
        this.searchDirection = { x: dx / directionLength, z: dz / directionLength };
        this.searchTimer = 0.9;
        this.searchPauseTimer = 0.8;
        this.updateRunSound(false);
      } else if (dist > this.chaseExitRange) {
        this.state = 'patrol';
        this.setPatrolCenter(myPos);
        this.patrolPhase = 'idle';
        this.patrolWaitTimer = 0;
      }
    } else if (dist <= this.detectRange && visible) {
      this.state = 'chase';
    } else {
      this.updatePatrol(dt, myPos);
      return;
    }

    if (this.state === 'chase') {
      const dirX = dist > 0 ? dx / dist : 0;
      const dirZ = dist > 0 ? dz / dist : 0;
      let steerX = dirX;
      let steerZ = dirZ;
      if (this.avoidTimer > 0) {
        this.avoidTimer -= dt;
        steerX = this.avoidDirection.x;
        steerZ = this.avoidDirection.z;
      }
      const moved = this.moveWithCollision(steerX * this.moveSpeed * dt, steerZ * this.moveSpeed * dt);
      this.faceTowards(moved.moving ? moved.x : dirX, moved.moving ? moved.z : dirZ);
      this.playAnimation(moved.moving ? STATE_RUN : STATE_IDLE);

      const after = this.entity.getPosition();
      const afterDistance = Math.hypot(playerPos.x - after.x, playerPos.z - after.z);
      if (afterDistance < dist - 0.01) {
        this.noProgressTimer = 0;
      } else {
        this.noProgressTimer += dt;
      }
      if (this.noProgressTimer >= 0.35 && this.avoidTimer <= 0) {
        const avoid = this.findAvoidDirection(myPos, dirX, dirZ);
        if (avoid) {
          this.avoidDirection = avoid;
          this.avoidTimer = 0.8;
        } else {
          this.reverseDirection = { x: -dirX, z: -dirZ };
          this.reverseFrames = 12;
        }
        this.noProgressTimer = 0;
      }
    } else if (this.state === 'attack') {
      // PARADO: não translate aqui, apenas encara e ataca.
      this.faceTowards(dx, dz);
      this.playAnimation(STATE_ATTACK);
      if (this.attackTimer <= 0) {
        // Esquiva do player (i-frames): o ataque "erra" e tenta de novo em 0.15s.
        if (this.player && this.player.isDodging && this.player.isDodging()) {
          this.attackTimer = 0.15;
        } else {
          this.attackTimer = this.attackCooldown;
          this.attackPlayer();
        }
      }
    }

    // Som de corrida: toca enquanto persegue (chase), para em qualquer outro estado.
    this.updateRunSound(this.state === 'chase');
  }

  // Toca/para o som de corrida com base no estado da IA.
  updateRunSound(chasing) {
    const sound = this.entity && this.entity.sound;
    if (!sound || !sound.slot) return;
    if (chasing && !this.runSoundRunning) {
      sound.play('run');
      this.runSoundRunning = true;
    } else if (!chasing && this.runSoundRunning) {
      sound.stop('run');
      this.runSoundRunning = false;
    }
  }

  // Patrulha: alterna entre parado (Idle) e andar (Walk) entre pontos
  // aleatórios próximos ao spawn. Nunca corre nesta fase.
  updatePatrol(dt, myPos) {
    if (this.patrolPhase === 'walk') {
      const t = this.patrolTarget;
      const tdx = t.x - myPos.x;
      const tdz = t.z - myPos.z;
      const tdist = Math.hypot(tdx, tdz);
      if (tdist < 0.4) {
        this.patrolPhase = 'idle';
        this.patrolWaitTimer = 2 + Math.random() * 3; // para por 2-5s
        this.playAnimation(STATE_IDLE);
        return;
      }
      const moved = this.moveWithCollision(
        (tdx / tdist) * this.patrolWalkSpeed * dt,
        (tdz / tdist) * this.patrolWalkSpeed * dt
      );
      this.faceTowards(moved.moving ? moved.x : tdx, moved.moving ? moved.z : tdz);
      this.playAnimation(moved.moving ? STATE_WALK : STATE_IDLE);
      return;
    }

    // idle: espera, depois anda para um novo ponto
    this.patrolWaitTimer -= dt;
    if (this.patrolWaitTimer > 0) {
      this.playAnimation(STATE_IDLE);
      return;
    }
    this.choosePatrolTarget();
    this.patrolPhase = 'walk';
    this.playAnimation(STATE_WALK);
  }

  playAnimation(state) {
    if (!this.layer || state === this.currentState) return;
    this.layer.play(state);
    this.currentState = state;
  }

  faceTowards(dx, dz) {
    // O modelo do zumbi já é instanciado com yaw base 180 em Engine;
    // aqui giramos a partir do zero para encarar o alvo (dx,dz).
    const targetYaw = Math.atan2(dx, dz) * 180 / Math.PI;
    this.entity.setLocalEulerAngles(0, targetYaw, 0);
  }

  // Move o zumbi respeitando os AABBs de veículos, árvores e paredes.
  // Quando bloqueado diagonalmente, tenta deslizar por um dos eixos.
  moveWithCollision(dx, dz) {
    const requestedLength = Math.hypot(dx, dz) || 1;
    if (this.reverseFrames > 0) {
      dx = this.reverseDirection.x * requestedLength;
      dz = this.reverseDirection.z * requestedLength;
    }

    const current = this.entity.getPosition();
    const nextX = current.x + dx;
    const nextZ = current.z + dz;

    if (this.canOccupy(nextX, nextZ)) {
      this.entity.translate(dx, 0, dz);
      this.stuckFrames = 0;
      if (this.reverseFrames > 0) this.reverseFrames -= 1;
      return { x: dx, z: dz, moving: true };
    } else if (this.canOccupy(nextX, current.z)) {
      this.entity.translate(dx, 0, 0);
      this.stuckFrames = 0;
      if (this.reverseFrames > 0) this.reverseFrames -= 1;
      return { x: dx, z: 0, moving: true };
    } else if (this.canOccupy(current.x, nextZ)) {
      this.entity.translate(0, 0, dz);
      this.stuckFrames = 0;
      if (this.reverseFrames > 0) this.reverseFrames -= 1;
      return { x: 0, z: dz, moving: true };
    }

    // Bloqueado de frente: identifica o sólido e escolhe o lado mais próximo
    // para sair da frente dele, em vez de repetir a corrida no mesmo lugar.
    const length = Math.hypot(dx, dz) || 1;
    const obstacle = this.findBlockingObstacle(nextX, nextZ);
    const candidates = [];
    if (obstacle) {
      const centerX = (obstacle.minX + obstacle.maxX) * 0.5;
      const centerZ = (obstacle.minZ + obstacle.maxZ) * 0.5;
      const awayX = current.x <= centerX ? -1 : 1;
      const awayZ = current.z <= centerZ ? -1 : 1;
      candidates.push({ x: awayX * length, z: 0 });
      candidates.push({ x: 0, z: awayZ * length });
    }

    // Fallback: tenta os dois lados perpendiculares ao vetor de perseguição.
    candidates.push({ x: -dz, z: dx });
    candidates.push({ x: dz, z: -dx });

    for (const candidate of candidates) {
      if (this.canOccupy(current.x + candidate.x, current.z + candidate.z)) {
        this.entity.translate(candidate.x, 0, candidate.z);
        this.stuckFrames = 0;
        if (this.reverseFrames > 0) this.reverseFrames -= 1;
        return { x: candidate.x, z: candidate.z, moving: true };
      }
    }

    if (this.reverseFrames > 0) this.reverseFrames -= 1;
    this.stuckFrames += 1;
    if (this.stuckFrames >= 8 && this.reverseFrames <= 0) {
      const directionLength = Math.hypot(dx, dz) || 1;
      this.reverseDirection = {
        x: -dx / directionLength,
        z: -dz / directionLength
      };
      this.reverseFrames = 18;
      this.stuckFrames = 0;
    }

    // Sem espaço em nenhum lado: para de verdade até a reversão começar.
    return { x: 0, z: 0, moving: false };
  }

  canOccupy(x, z) {
    const obstacles = (this.engine && this.engine.obstacles) || [];
    const radius = 0.45;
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

  findBlockingObstacle(x, z) {
    const obstacles = (this.engine && this.engine.obstacles) || [];
    const radius = 0.45;
    return obstacles.find((obstacle) => (
      x >= obstacle.minX - radius && x <= obstacle.maxX + radius &&
      z >= obstacle.minZ - radius && z <= obstacle.maxZ + radius
    ));
  }

  findAvoidDirection(position, dirX, dirZ) {
    const step = 0.75;
    const left = { x: -dirZ, z: dirX };
    const right = { x: dirZ, z: -dirX };
    const obstacle = this.findBlockingObstacle(
      position.x + dirX * step,
      position.z + dirZ * step
    );
    const candidates = obstacle
      ? (position.x <= (obstacle.minX + obstacle.maxX) * 0.5 ? [left, right] : [right, left])
      : [left, right];

    for (const candidate of candidates) {
      if (this.canOccupy(position.x + candidate.x * step, position.z + candidate.z * step)) {
        return candidate;
      }
    }
    return null;
  }

  // Verifica se há linha de visada livre entre o zumbi e o player no plano XZ.
  // Se algum obstáculo registrado no Engine estiver entre eles, retorna false.
  hasLineOfSight(from, to) {
    const obstacles = (this.engine && this.engine.obstacles) || [];
    for (const o of obstacles) {
      const t = segmentHitsAABB(
        from.x, from.z,
        to.x, to.z,
        o.minX, o.maxX, o.minZ, o.maxZ
      );
      if (t !== null && t < 1) return false;
    }
    return true;
  }

  attackPlayer() {
    this.playAttackSound();
    this.events.emit('player:damage', {
      amount: this.attackDamage,
      type: 'zombie'
    });
  }

  // Toca o som de ataque uma vez (slot efêmero, sem loop).
  playAttackSound() {
    const sound = this.entity && this.entity.sound;
    if (!sound || !sound.play || !this.attackSoundAsset) return;
    if (!sound.slot('attack')) {
      sound.addSlot('attack', {
        asset: this.attackSoundAsset,
        loop: false,
        volume: 0.25,
        pitch: 1,
        position: [0, 0, 0]
      });
    }
    sound.play('attack');
  }

  takeDamage(amount) {
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.isAlive = false;
      this.updateRunSound(false);
      this.playAnimation(STATE_DEATH);
      return;
    }
    // Reação de dano: toca HitReact por ~0.5s (não em loop).
    this.hitTimer = 0.5;
    this.playAnimation(STATE_HIT);
    // Ao ser atingido, o zumbi "esquece" o player por um instante.
    this.state = 'patrol';
    this.patrolPhase = 'idle';
    this.patrolWaitTimer = 0.4;
  }

  // Tinta o material do corpo do zumbi com um tom verde doentio,
  // diferenciando-o visualmente do jogador (modelo compartilhado).
  // IMPORTANTE: clona o material, pois o material do container é
  // COMPARTILHADO entre jogador e zumbi - alterá-lo deixaria o jogador verde.
  tintGreen() {
    const stack = [this.entity];
    let guard = 0;
    while (stack.length && guard++ < 2000) {
      const node = stack.pop();
      if (node.render && node.render.meshInstances) {
        for (const inst of node.render.meshInstances) {
          const mat = inst.material;
          if (!mat) continue;
          const cloneMat = mat.clone();
          const c = new pc.Color(0.45, 0.75, 0.35);
          if (cloneMat.diffuse !== undefined) cloneMat.diffuse = c.clone();
          if (cloneMat.emissive !== undefined) cloneMat.emissive = c.clone().mulScalar(0.2);
          cloneMat.update && cloneMat.update();
          inst.material = cloneMat;
        }
      }
      for (const child of node.children || []) stack.push(child);
    }
  }
}
