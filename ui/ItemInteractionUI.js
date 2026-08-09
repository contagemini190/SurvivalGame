/**
 * Módulo UI: ItemInteractionUI
 * Barra circular de progresso para "Hold F" + prompt de interação.
 */
export default class ItemInteractionUI {
  constructor() {
    this.el = null;
    this.promptEl = null;
    this.progressEl = null;
    this.bgEl = null;
    this.activeItem = null;
    this.mode = 'hide';
    this.init();
  }

  init() {
    // Container principal
    this.el = document.createElement('div');
    this.el.id = 'item-interaction-ui';
    this.el.style.cssText = `
      position: fixed;
      bottom: 160px;
      left: 50%;
      transform: translateX(-50%);
      pointer-events: none;
      z-index: 50;
      opacity: 0;
      transition: opacity 0.2s ease;
    `;
    document.body.appendChild(this.el);

    // Prompt texto
    this.promptEl = document.createElement('div');
    this.promptEl.style.cssText = `
      color: #f8f3dd;
      font-size: 13px;
      font-weight: 600;
      text-align: center;
      margin-bottom: 6px;
      text-shadow: 0 1px 3px rgba(0,0,0,.8);
      text-transform: uppercase;
      letter-spacing: .1em;
    `;
    this.el.appendChild(this.promptEl);

    // Barra circular (SVG)
    const size = 64;
    this.bgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.bgEl.setAttribute('width', size);
    this.bgEl.setAttribute('height', size);
    this.bgEl.style.cssText = 'display:block; margin:0 auto; transform: rotate(-90deg);';
    this.bgEl.innerHTML = `
      <circle cx="32" cy="32" r="28" fill="none" stroke="rgba(0,0,0,.5)" stroke-width="6"/>
      <circle id="item-progress-ring" cx="32" cy="32" r="28" fill="none" stroke="#3a86ff" stroke-width="6"
              stroke-linecap="round" stroke-dasharray="175.93" stroke-dashoffset="175.93"/>
    `;
    this.el.appendChild(this.bgEl);
    this.progressEl = document.getElementById('item-progress-ring');

    // Estilo do prompt
    this.setMode('hide');
  }

  setMode(mode, item) {
    this.mode = mode;
    if (mode === 'hide') {
      this.el.style.opacity = '0';
      return;
    }
    this.activeItem = item;
    this.el.style.opacity = '1';
    const configs = {
      hold: { text: 'SEGURAR F PARA USAR', color: '#e6c13d' },
      using: { text: 'USANDO...', color: '#3a86ff' },
      pickup: { text: 'TOCAR F PARA PEGAR', color: '#7cd97c' },
      open: { text: 'SEGURAR F PARA ABRIR', color: '#e6a050' }
    };
    const cfg = configs[mode] || configs.hold;
    this.promptEl.textContent = cfg.text;
    this.promptEl.style.color = cfg.color;
    if (mode === 'using' && this.progressEl) {
      this.progressEl.style.stroke = cfg.color;
    }
  }

  updateProgress(pct) {
    if (this.mode !== 'using' || !this.progressEl) return;
    const circumference = 2 * Math.PI * 28; // ~175.93
    const offset = circumference * (1 - Math.max(0, Math.min(1, pct)));
    this.progressEl.setAttribute('stroke-dashoffset', offset);
  }
}