/**
 * Módulo de entrada (bootstrap)
 * Responsável por inicializar a aplicação, carregar configurações
 * e iniciar o Game.
 */
import Game from '../core/Game.js';

try {
  const game = new Game();
  game.start();
} catch (error) {
  console.error('[Bootstrap] Falha ao iniciar o jogo:', error);
  const hud = document.getElementById('hud');
  if (hud) {
    hud.innerHTML = `<h1>Erro ao carregar</h1><p style="color:#e0655a;max-width:420px">${error.message}</p><p style="font-size:12px;color:#d7e2d3">Use <code>npm run dev</code> e abra a URL do Vite (ex.: http://localhost:5173).</p>`;
  }
}
