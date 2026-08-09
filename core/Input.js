/**
 * Módulo Core: Input
 * Responsável por capturar entrada do teclado, mouse
 * e gamepad, normalizando eventos para o resto do jogo.
 */
import EventBus from '../utils/EventBus.js';

export default class Input {
  constructor(events) {
    this.events = events;
    this.keys = new Map();
    this.mouse = {
      x: 0,
      y: 0,
      lastX: -1,
      lastY: -1,
      deltaX: 0,
      deltaY: 0,
      buttons: new Map()
    };
    // Trava de tela de jogo: quando true, bloqueia atalhos do navegador
    // (Ctrl+W, Ctrl+R, F5, menu de contexto do botão direito etc.) para que
    // as teclas do teclado/mouse sirvam apenas para o jogo.
    this.locked = true;
  }

  init() {
    window.addEventListener('keydown', (event) => {
      if (this.locked) this.lockKeyEvent(event);
      this.keys.set(event.code, true);
      this.events.emit('input:keydown', { code: event.code });
    });

    window.addEventListener('keyup', (event) => {
      this.keys.set(event.code, false);
      this.events.emit('input:keyup', { code: event.code });
    });

    window.addEventListener('mousemove', (event) => {
      if (this.mouse.lastX === -1) {
        this.mouse.lastX = event.clientX;
        this.mouse.lastY = event.clientY;
      }
      this.mouse.x = event.clientX;
      this.mouse.y = event.clientY;
      this.mouse.deltaX += event.clientX - this.mouse.lastX;
      this.mouse.deltaY += event.clientY - this.mouse.lastY;
      this.mouse.lastX = event.clientX;
      this.mouse.lastY = event.clientY;
    });

    window.addEventListener('mousedown', (event) => {
      this.mouse.buttons.set(event.button, true);
      this.events.emit('input:mousedown', { button: event.button });
    });

    window.addEventListener('mouseup', (event) => {
      this.mouse.buttons.set(event.button, false);
      this.events.emit('input:mouseup', { button: event.button });
    });

    // Bloqueia o menu de contexto (botão direito -> "Salvar imagem...").
    window.addEventListener('contextmenu', (event) => {
      if (this.locked) event.preventDefault();
    });
  }

  // Bloqueia atalhos/respostas padrão do navegador durante a tela de jogo:
  // Ctrl+W (fecha aba), Ctrl+R/F5 (recarrega), Ctrl+T/N, Alt+setas (voltar),
  // Space/setas (rolar página), Tab (troca foco), F12 etc.
  lockKeyEvent(event) {
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    event.preventDefault();
    event.stopPropagation();
  }

  setLocked(locked) {
    this.locked = locked;
  }

  isKeyDown(code) {
    return this.keys.get(code) || false;
  }

  isKeyPressed(code) {
    return this.keys.get(code) || false;
  }

  getMousePosition() {
    return { x: this.mouse.x, y: this.mouse.y };
  }

  /**
   * Consome o deslocamento acumulado do mouse desde a última chamada
   * (útil para órbita de câmera). Retorna { x, y } e zera o contador.
   */
  getMouseDelta() {
    const delta = { x: this.mouse.deltaX, y: this.mouse.deltaY };
    this.mouse.deltaX = 0;
    this.mouse.deltaY = 0;
    return delta;
  }

  isMouseButtonDown(button) {
    return this.mouse.buttons.get(button) || false;
  }
}
