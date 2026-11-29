import { SHAPES } from '../../logic.ts';
import { catSvg } from '../art.ts';
import { iconGear } from '../icons.ts';
import { openDevSheet, openSettingsSheet } from '../sheets.ts';
import type { Deps } from '../types.ts';

/** ホームの絵: 3×3 のねこが、ひとつタップされるたびに じゅうじにともっていく（コード製）。タップする順番 */
const DEMO = [4, 0, 8, 2, 6];

const heroHtml = (): string => {
  let cells = '';
  for (let i = 0; i < 9; i++) cells += `<span class="cell t0" data-i="${i}">${catSvg()}</span>`;
  return `<div class="board hero-board" style="--n:3;--bc:64px;--pad:8px">${cells}</div>`;
};

export function renderHome(root: HTMLElement, deps: Deps): () => void {
  const { store } = deps;
  let timer = 0;
  const draw = (): void => {
    const total = store.total();
    root.innerHTML = `
      <div class="app app-home home-screen">
        <div class="home-top">
          <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
        </div>
        <div class="home">
          <div class="home-hero" aria-hidden="true">${heroHtml()}</div>
          <h1 class="home-title">ねこのあかり</h1>
          <div class="home-buttons">
            <button class="home-btn primary resume-btn" type="button">${total > 0 ? 'つづきから' : 'はじめる'}</button>
            <button class="home-btn select-btn" type="button">ステージをえらぶ</button>
          </div>
        </div>
        <button class="dev-pill" type="button">テスト用</button>
      </div>`;
    startDemo();
  };

  const startDemo = (): void => {
    window.clearInterval(timer);
    const cells = Array.from(root.querySelectorAll<HTMLElement>('.hero-board .cell'));
    if (!cells.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // 動かさないときは、まん中を 1 回タップした形で止める
      for (const j of SHAPES.plus.cells(1, 1, 3)) cells[j]?.classList.add('lit');
      return;
    }
    const lit = new Array<boolean>(9).fill(false);
    let step = 0;
    const tick = (): void => {
      if (step >= DEMO.length) {
        // ぜんぶともったら、いったんねむらせる
        lit.fill(false);
        cells.forEach((el) => el.classList.remove('lit'));
        step = 0;
        return;
      }
      const i = DEMO[step++]!;
      for (const j of SHAPES.plus.cells(Math.floor(i / 3), i % 3, 3)) {
        lit[j] = !lit[j];
        const el = cells[j]!;
        el.classList.toggle('lit', lit[j]);
        el.classList.remove('pop');
        void el.offsetWidth;
        el.classList.add('pop');
      }
    };
    timer = window.setInterval(tick, 1100);
    tick();
  };

  draw();
  const onClick = (ev: Event): void => {
    const t = ev.target as HTMLElement;
    if (t.closest('.resume-btn')) deps.go({ screen: 'play', levelId: store.firstUncleared() });
    else if (t.closest('.select-btn')) deps.go({ screen: 'select' });
    else if (t.closest('.settings-btn')) openSettingsSheet();
    else if (t.closest('.dev-pill')) openDevSheet(store, draw);
  };
  root.addEventListener('click', onClick);
  return () => {
    window.clearInterval(timer);
    root.removeEventListener('click', onClick);
  };
}
