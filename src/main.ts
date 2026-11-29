import './styles/main.css';
import { Game } from './Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root');

if (canvas && uiRoot) {
  const game = new Game(canvas, uiRoot);
  game.init().catch((err) => {
    uiRoot.innerHTML = `<div style="padding:24px;text-align:center;color:#ffd6e8;font-family:sans-serif;">
      <h2>تعذر تشغيل اللعبة</h2>
      <p>${err instanceof Error ? err.message : String(err)}</p>
    </div>`;
  });
}
