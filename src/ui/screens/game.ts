import { boardOf, getLevel, nextLevelId, startOf } from '../../levels.ts';
import { WORLD_CONF, isSolved, sleepMask, starsOf, tapped, worldIndexOf } from '../../logic.ts';
import { hintTap } from '../../solver.ts';
import { catSvg } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import type { Deps } from '../types.ts';

const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');

const PAD_WIDE = 8; // 盤のふち（px）。狭い画面では 4px まで詰めて、セルを 44px 以上に保つ
const PAD_TIGHT = 4;
const MIN_HIT = 44;

export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const n = level.n;
  const N = n * n;
  const wi = worldIndexOf(level.id);
  const conf = WORLD_CONF[wi]!;
  const B = boardOf(level);
  const start = startOf(level);
  const next = nextLevelId(level.id);
  const mixed = conf.shapes.length > 1;

  let state = start.slice();
  let taps: number[] = [];
  let stash: number[] | null = null; // やりなおしの前のようす（もどすで戻せる）
  let cleared = false;
  let busy = false;
  let disposed = false;
  let hintIdx = -1;
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  const cellHtml = Array.from({ length: N }, (_, i) => {
    const t = Number(level.ty[i]);
    const r = Math.floor(i / n);
    const c = i % n;
    return `<button class="cell t${t}" type="button" data-i="${i}" aria-label="${r + 1} 行 ${c + 1} 列のねこ">${catSvg(mixed ? conf.shapes[t] : undefined)}</button>`;
  }).join('');

  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="もどる">${iconBack()}</button></div>
          <h1 class="title">ステージ ${level.id}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">てすう</span><span class="stat-num moves">0</span><span class="stat-label">/ さいたん ${level.par}</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="board" style="--n:${n}">${cellHtml}</div></div>
      <p class="msg"></p>
      <p class="sr-only" aria-live="polite"></p>
      <footer class="footer tools">
        <button class="tool undo-btn" type="button" aria-label="ひとつもどす" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やりなおし">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">ぜんぶ ともった！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">つぎへ</button>
            <button class="sheet-btn quiet again-btn" type="button">もういちど</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!;
  const boardEl = q('.board');
  const boardWrap = q('.board-wrap');
  const msgEl = q('.msg');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  const cells = Array.from(boardEl.querySelectorAll<HTMLElement>('.cell'));
  if (!next) q('.next-btn').setAttribute('hidden', '');

  // ---- レイアウト（盤は 1px も動かない。大きさは JS が決めて、行・列を両方明示したグリッドに置く）----
  const layout = (): void => {
    const W = boardWrap.clientWidth;
    const H = boardWrap.clientHeight;
    const fit = (pad: number): number => Math.floor(Math.min((W - 2 * pad) / n, (H - 2 * pad) / n, 92));
    let pad = PAD_WIDE;
    let bc = fit(pad);
    if (bc < MIN_HIT) {
      pad = PAD_TIGHT;
      bc = Math.max(fit(pad), 20);
    }
    boardEl.style.setProperty('--bc', `${bc}px`);
    boardEl.style.setProperty('--pad', `${pad}px`);
    boardEl.style.width = `${n * bc + 2 * pad}px`;
    boardEl.style.height = `${n * bc + 2 * pad}px`;
  };

  // ---- 表示 ----
  const idleMsg = (): void => {
    msgEl.textContent = level.id.endsWith('-1') ? conf.teach : '';
  };
  const paint = (): void => {
    cells.forEach((el, i) => el.classList.toggle('lit', !!state[i]));
  };
  const refresh = (): void => {
    q('.moves').textContent = String(taps.length);
    undoBtn.disabled = (taps.length === 0 && !stash) || cleared || busy;
  };
  const persist = (): void => {
    if (cleared) return;
    if (taps.length === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { t: taps.slice() });
  };

  // ---- ヒント ----
  const clearHint = (): void => {
    if (hintIdx < 0) return;
    cells.forEach((el) => el.classList.remove('hint', 'hint-aff'));
    hintIdx = -1;
  };
  const doHint = (): void => {
    if (cleared || busy) return;
    clearHint();
    sfx.hint();
    const h = hintTap(B, sleepMask(state));
    if (h < 0) return;
    hintIdx = h;
    cells[h]!.classList.add('hint');
    for (const j of B.eff[h]!) if (j !== h) cells[j]!.classList.add('hint-aff');
    const r = Math.floor(h / n);
    const c = h % n;
    q('.sr-only').textContent = `${r + 1} 行 ${c + 1} 列のねこを タップ`;
  };

  // ---- 1 手 ----
  /** マス i をタップした結果を盤と絵に反映する（手数や保存は呼び出し側）。ひっくり返ったマスの数（ともった・ねむった）を返す */
  const flip = (i: number): { on: number; off: number } => {
    let on = 0;
    let off = 0;
    const r0 = Math.floor(i / n);
    const c0 = i % n;
    state = tapped(B, state, i);
    for (const j of B.eff[i]!) {
      if (state[j]) on++;
      else off++;
      const el = cells[j]!;
      el.classList.toggle('lit', !!state[j]);
      const d = Math.max(Math.abs(Math.floor(j / n) - r0), Math.abs((j % n) - c0));
      el.style.setProperty('--d', `${Math.min(d, 6) * 28}ms`);
      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');
    }
    return { on, off };
  };
  const sound = (r: { on: number; off: number }): void => {
    sfx.tap();
    for (let k = 0; k < Math.min(r.on, 3); k++) sfx.on(k);
    if (r.off > r.on) sfx.off();
  };

  const doTap = (i: number): void => {
    if (cleared || busy) return;
    clearHint();
    const r = flip(i);
    taps.push(i);
    stash = null;
    sound(r);
    idleMsg();
    refresh();
    persist();
    if (isSolved(state)) win();
  };

  const win = (): void => {
    cleared = true;
    busy = true;
    clearHint();
    const s = deps.store.record(level.id, taps.length, level.par);
    refresh();
    sfx.clear();
    boardEl.classList.add('win');
    cells.forEach((el, i) => {
      el.style.setProperty('--w', `${i * 24}ms`);
      el.classList.add('cheer');
    });
    later(() => {
      q('.message-stars').innerHTML = stars(s);
      const m = taps.length;
      q('.message-sub').textContent = `${m} 手${m <= level.par ? '（さいたん！）' : `（さいたん ${level.par} 手）`}`;
      q('.game-message').hidden = false;
    }, 1100);
  };

  const resetPop = (): void => cells.forEach((el) => el.style.setProperty('--d', '0ms'));
  const doUndo = (): void => {
    if (cleared || busy) return;
    clearHint();
    if (taps.length) {
      const i = taps.pop()!;
      const r = flip(i);
      sfx.back();
      void r;
    } else if (stash) {
      // やりなおしを取り消す: 前のようすを打ち直す
      const s = stash;
      stash = null;
      for (const i of s) {
        state = tapped(B, state, i);
        taps.push(i);
      }
      paint();
      resetPop();
      sfx.back();
    } else return;
    idleMsg();
    refresh();
    persist();
  };
  const doReset = (): void => {
    if (cleared || busy || taps.length === 0) return;
    clearHint();
    stash = taps.slice();
    taps = [];
    state = start.slice();
    paint();
    cells.forEach((el) => {
      el.classList.remove('pop');
      void el.offsetWidth;
      el.style.setProperty('--d', '0ms');
      el.classList.add('pop');
    });
    sfx.back();
    idleMsg();
    refresh();
    persist();
  };

  // ---- 途中からの再開（タップの並びを打ち直す）----
  const restore = (): void => {
    const saved = deps.store.progress(level.id);
    if (!saved) return;
    const t = saved.t;
    if (t.length > 200 || t.some((v) => !Number.isInteger(v) || v < 0 || v >= N)) return deps.store.dropSave(level.id);
    let s = start.slice();
    for (const i of t) s = tapped(B, s, i);
    if (isSolved(s)) return deps.store.dropSave(level.id);
    state = s;
    taps = t.slice();
  };

  restore();
  idleMsg();
  layout();
  paint();
  refresh();
  const ro = new ResizeObserver(() => layout());
  ro.observe(boardWrap);

  // ---- タップ（押している間は、ひっくり返るねこに わくを出す。別のマスで離したら取り消し）----
  let pressed = -1;
  let pid = -1;
  const cellOf = (t: EventTarget | null): number => {
    const el = (t as HTMLElement | null)?.closest<HTMLElement>('.cell');
    return el ? Number(el.dataset.i) : -1;
  };
  const showPreview = (i: number): void => {
    cells[i]!.classList.add('press');
    for (const j of B.eff[i]!) cells[j]!.classList.add('aff');
  };
  const hidePreview = (): void => cells.forEach((el) => el.classList.remove('press', 'aff'));

  const onDown = (ev: PointerEvent): void => {
    if (cleared || busy || pressed >= 0 || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const i = cellOf(ev.target);
    if (i < 0) return;
    ev.preventDefault();
    pressed = i;
    pid = ev.pointerId;
    try {
      boardEl.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
    showPreview(i);
  };
  const onUp = (ev: PointerEvent): void => {
    if (ev.pointerId !== pid || pressed < 0) return;
    const i = pressed;
    pressed = -1;
    pid = -1;
    hidePreview();
    if (ev.type !== 'pointerup') return;
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    if (cellOf(under) === i) doTap(i);
  };
  boardEl.addEventListener('pointerdown', onDown);
  boardEl.addEventListener('pointerup', onUp);
  boardEl.addEventListener('pointercancel', onUp);
  boardEl.addEventListener('contextmenu', (ev) => ev.preventDefault());

  // ---- ツール ----
  const onClick = (ev: Event): void => {
    const t = ev.target as HTMLElement;
    const cell = t.closest<HTMLElement>('.cell');
    // キーボード（Enter・Space）の click だけ拾う。ポインタの操作は上で処理済み
    if (cell) {
      if ((ev as MouseEvent).detail === 0) doTap(Number(cell.dataset.i));
      return;
    }
    if (t.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (t.closest('.help-btn')) openHelpSheet();
    else if (t.closest('.settings-btn')) openSettingsSheet();
    else if (t.closest('.undo-btn')) doUndo();
    else if (t.closest('.retry-btn')) doReset();
    else if (t.closest('.hint-btn')) doHint();
    else if (t.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (t.closest('.again-btn')) {
      deps.store.dropSave(level.id);
      deps.go({ screen: 'play', levelId: level.id });
    } else if (t.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  root.addEventListener('click', onClick);

  const onKey = (ev: KeyboardEvent): void => {
    if (cleared || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (document.querySelector('.overlay:not([hidden])')) return;
    if (ev.key === 'z') doUndo();
    else if (ev.key === 'h') doHint();
  };
  document.addEventListener('keydown', onKey);

  // 画面の確認用（?debug で盤の状態を読める）
  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).__game = {
      level,
      state: () => ({ state: state.slice(), taps: taps.slice(), cleared, hintIdx }),
      layout: () => ({ bc: parseFloat(boardEl.style.getPropertyValue('--bc')), pad: parseFloat(boardEl.style.getPropertyValue('--pad')) }),
      tap: (i: number) => doTap(i),
      hintTime: () => {
        const t0 = performance.now();
        for (let k = 0; k < 200; k++) hintTap(B, sleepMask(state));
        return (performance.now() - t0) / 200;
      },
      stars: starsOf,
    };
  }

  return () => {
    disposed = true;
    ro.disconnect();
    timers.forEach((t) => window.clearTimeout(t));
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
  };
}
