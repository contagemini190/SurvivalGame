/** Inventário temporário de 10 slots, com ocupação simples por formato. */
const ITEMS = {
  water: { label: 'Soda', icon: '/assets/kenney_food-kit/Previews/soda-bottle.png', width: 1, height: 2, color: '#1677ff', restore: { hydration: 35 } },
  milkshake: { label: 'Milkshake', icon: '/assets/kenney_food-kit/Previews/frappe.png', width: 1, height: 2, color: '#f3a6d8', restore: { hydration: 60 } },
  food: { label: 'Maçã', icon: '/assets/kenney_food-kit/Previews/apple.png', width: 1, height: 1, color: '#7cd97c', restore: { energy: 1200 } },
  pizza: { label: 'Pizza', icon: '/assets/kenney_food-kit/Previews/pizza-box.png', width: 2, height: 2, color: '#f28c28', restore: { energy: 3000 } },
  medical: { label: 'Kit médico', icon: '/assets/icons/saude%20.png', width: 2, height: 1, color: '#e3262e', restore: { blood: 25, health: 15 } }
};

export default class InventorySystem {
  constructor(events) {
    this.events = events;
    this.columns = 5;
    this.rows = 2;
    this.slots = new Array(this.columns * this.rows).fill(null);
    this.items = [];
    this.open = false;
    this.createUI();
    this.events.on('input:keydown', ({ code }) => {
      if (code === 'Tab') this.toggle();
    });
  }

  createUI() {
    this.root = document.createElement('div');
    this.root.id = 'inventory-screen';
    this.root.innerHTML = '<div class="inventory-panel"><h2>Inventário</h2><p>Clique em um item para usar</p><div class="inventory-grid"></div></div>';
    document.body.appendChild(this.root);
    this.grid = this.root.querySelector('.inventory-grid');
    this.render();
  }

  toggle() {
    this.open = !this.open;
    this.root.classList.toggle('visible', this.open);
  }

  canFit(def, x, y) {
    if (x + def.width > this.columns || y + def.height > this.rows) return false;
    for (let row = y; row < y + def.height; row++) {
      for (let col = x; col < x + def.width; col++) {
        if (this.slots[row * this.columns + col]) return false;
      }
    }
    return true;
  }

  addItem(type) {
    const def = ITEMS[type];
    if (!def) return false;
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.columns; x++) {
        if (!this.canFit(def, x, y)) continue;
        const item = { type, x, y, slots: [] };
        for (let row = y; row < y + def.height; row++) {
          for (let col = x; col < x + def.width; col++) {
            const index = row * this.columns + col;
            this.slots[index] = item;
            item.slots.push(index);
          }
        }
        this.items.push(item);
        this.render();
        return true;
      }
    }
    return false;
  }

  useItem(item) {
    const def = ITEMS[item.type];
    if (!def) return;
    for (const index of item.slots) this.slots[index] = null;
    this.items = this.items.filter((entry) => entry !== item);

    const restore = def.restore;
    if (restore.hydration) this.events.emit('player:hydrate', { amount: restore.hydration });
    if (restore.energy) this.events.emit('player:feed', { amount: restore.energy });
    if (restore.blood) this.events.emit('player:healBlood', { amount: restore.blood });
    if (restore.health) this.events.emit('player:heal', { amount: restore.health });
    this.events.emit('item:inventoryUse', { type: item.type });
    this.render();
  }

  render() {
    if (!this.grid) return;
    this.grid.innerHTML = '';
    for (let index = 0; index < this.slots.length; index++) {
      const slot = document.createElement('div');
      slot.className = 'inventory-slot';
      slot.style.gridColumn = `${(index % this.columns) + 1}`;
      slot.style.gridRow = `${Math.floor(index / this.columns) + 1}`;
      this.grid.appendChild(slot);
    }
    for (const item of this.items) {
      const def = ITEMS[item.type];
      const tile = document.createElement('button');
      tile.className = 'inventory-item';
      tile.innerHTML = `<img src="${def.icon}" alt=""><span>${def.label}</span>`;
      tile.style.setProperty('--item-color', def.color);
      tile.style.gridColumn = `${item.x + 1} / span ${def.width}`;
      tile.style.gridRow = `${item.y + 1} / span ${def.height}`;
      tile.title = `Usar ${def.label}`;
      tile.setAttribute('aria-label', `Usar ${def.label}`);
      tile.addEventListener('click', () => this.useItem(item));
      this.grid.appendChild(tile);
    }
  }
}
