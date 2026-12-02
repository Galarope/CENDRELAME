import './style.css';
import { Game } from './game';
import { sprites } from './sprites';

// Everything is drawn with the sprite atlas: load it before starting the game.
void sprites.load().then(() => {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const game = new Game(canvas);

  let last = performance.now();
  function loop(now: number) {
    const raw = now - last;
    last = now;
    try {
      game.frame(Math.min(0.05, raw / 1000), raw);
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // expose for debugging in the console
  (window as unknown as { game: Game }).game = game;
});
