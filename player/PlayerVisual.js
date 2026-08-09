/**
 * Módulo Player: PlayerVisual
 * Responsável por montar e atualizar a representação visual
 * do jogador com primitivas do PlayCanvas, sem depender de assets externos.
 */
import Constants from '../utils/Constants.js';

export default class PlayerVisual {
  constructor(root) {
    this.root = root;
    this.parts = {};
    this.build();
  }

  build() {
    const mat = (color) => new pc.StandardMaterial({ diffuse: new pc.Color(...color) });

    // Corpo
    const body = new pc.Entity('body');
    body.addComponent('render', { type: 'box', material: mat([0.25, 0.35, 0.6]) });
    body.setLocalScale(0.6, 0.8, 0.35);
    body.setPosition(0, 1.4, 0);
    this.root.addChild(body);
    this.parts.body = body;

    // Cabeça
    const head = new pc.Entity('head');
    head.addComponent('render', { type: 'sphere', material: mat([0.9, 0.75, 0.65]) });
    head.setLocalScale(0.35, 0.38, 0.35);
    head.setPosition(0, 2.05, 0);
    this.root.addChild(head);
    this.parts.head = head;

    // Braço esquerdo
    const armL = new pc.Entity('armL');
    armL.addComponent('render', { type: 'box', material: mat([0.25, 0.35, 0.6]) });
    armL.setLocalScale(0.18, 0.7, 0.18);
    armL.setPosition(-0.42, 1.55, 0);
    this.root.addChild(armL);
    this.parts.armL = armL;

    // Braço direito
    const armR = new pc.Entity('armR');
    armR.addComponent('render', { type: 'box', material: mat([0.25, 0.35, 0.6]) });
    armR.setLocalScale(0.18, 0.7, 0.18);
    armR.setPosition(0.42, 1.55, 0);
    this.root.addChild(armR);
    this.parts.armR = armR;

    // Perna esquerda
    const legL = new pc.Entity('legL');
    legL.addComponent('render', { type: 'box', material: mat([0.15, 0.12, 0.1]) });
    legL.setLocalScale(0.2, 0.9, 0.2);
    legL.setPosition(-0.15, 0.6, 0);
    this.root.addChild(legL);
    this.parts.legL = legL;

    // Perna direita
    const legR = new pc.Entity('legR');
    legR.addComponent('render', { type: 'box', material: mat([0.15, 0.12, 0.1]) });
    legR.setLocalScale(0.2, 0.9, 0.2);
    legR.setPosition(0.15, 0.6, 0);
    this.root.addChild(legR);
    this.parts.legR = legR;

    // Mochila
    const backpack = new pc.Entity('backpack');
    backpack.addComponent('render', { type: 'box', material: mat([0.4, 0.25, 0.15]) });
    backpack.setLocalScale(0.4, 0.5, 0.25);
    backpack.setPosition(0, 1.45, -0.3);
    this.root.addChild(backpack);
    this.parts.backpack = backpack;
  }

  /**
   * Aplica animação procedural simples baseada no movimento.
   */
  update(dt, moving, running) {
    const speed = running ? 12 : 6;
    const t = performance.now() / 1000;
    const swing = Math.sin(t * speed) * (running ? 0.6 : 0.3);

    if (this.parts.armL) this.parts.armL.setLocalEulerAngles(swing * 40, 0, 0);
    if (this.parts.armR) this.parts.armR.setLocalEulerAngles(-swing * 40, 0, 0);
    if (this.parts.legL) this.parts.legL.setLocalEulerAngles(-swing * 35, 0, 0);
    if (this.parts.legR) this.parts.legR.setLocalEulerAngles(swing * 35, 0, 0);

    // Pequeno bounce corporal
    if (this.parts.body && moving) {
      const bounce = Math.abs(Math.sin(t * speed)) * (running ? 0.06 : 0.03);
      this.parts.body.setLocalPosition(0, 1.4 + bounce, 0);
    }
  }
}
