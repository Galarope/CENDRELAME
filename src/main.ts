import './style.css';
import { Game } from './game';
import { sprites } from './sprites';

// Everything is drawn with the sprite atlas: load it before starting the game.
void sprites.load().then(() => {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const game = new Game(canvas);

  let last = performance.now();
  function loop(now: number) {
    const elapsed = (now - last) / 1000;
    last = now;
    try {
      game.frame(elapsed);
    } catch (err) {
      // the game stops rather than carry on in a broken state; the player decides what comes next
      console.error(err);
      showCrash(err, () => {
        game.recover();
        last = performance.now();
        requestAnimationFrame(loop);
      });
      return;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // expose for debugging in the console
  (window as unknown as { game: Game }).game = game;
});

/** Error screen: what happened, back to the title or reload the page. */
function showCrash(err: unknown, onResume: () => void) {
  const box = document.createElement('div');
  box.className = 'overlay end show crash';
  const msg = err instanceof Error ? `${err.name} : ${err.message}` : String(err);
  const h = document.createElement('h1');
  h.className = 'lose';
  h.textContent = 'Une erreur est survenue';
  const sub = document.createElement('p');
  sub.className = 'sub';
  sub.textContent = 'Le jeu s’est arrêté. L’aventure en cours est perdue, mais votre progression permanente est sauvegardée.';
  const detail = document.createElement('pre');
  detail.className = 'crash-detail';
  detail.textContent = msg;
  const menu = document.createElement('div');
  menu.className = 'menu';
  const button = (label: string, act: () => void) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = label;
    b.addEventListener('click', act);
    menu.append(b);
    return b;
  };
  button('Retour au titre', () => { box.remove(); onResume(); }).focus();
  button('Recharger la page', () => location.reload());
  box.append(h, sub, detail, menu);
  document.body.append(box);
}
