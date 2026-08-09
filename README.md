# Survival Web MMO

Arquitetura inicial do projeto. Estrutura modular pronta para evolução contínua.

## Estrutura

- `core/` — ciclo de vida, engine, input, tempo e configuração
- `player/` — entidade jogador, stats, movimento e animação
- `systems/` — sistemas globais (sobrevivência, dano, clima, loot, save)
- `ui/` — heads-up display, inventário, notificações e menus
- `world/` — terreno, vegetação, spawns e coordenação do mundo
- `entities/` — animais, zumbis e itens físicos
- `utils/` — helpers e constantes compartilhadas

## Convenções

- Módulos ES nativos (`type: module`).
- Sem números mágicos: valores em `Config.js` e `Constants.js`.
- Comunicação via Event Bus (futuramente).
- Inversão de dependências sempre que possível.
