import { Game } from './core/Game';

const container = document.getElementById('app');
if (!container) throw new Error('Tabletop Siege: #app container not found');

const game = new Game(container);
game.start().catch((err) => {
  console.error('Tabletop Siege failed to start:', err);
});

// Expose the instance during development for debugging / verification.
if (import.meta.env.DEV) {
  (window as unknown as { __game: Game }).__game = game;
}
