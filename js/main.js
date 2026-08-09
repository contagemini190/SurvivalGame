/**
 * Módulo de entrada (bootstrap)
 * Responsável por inicializar a aplicação, carregar configurações
 * e iniciar o Game.
 */
import Game from '../core/Game.js';

const game = new Game();
game.start();
