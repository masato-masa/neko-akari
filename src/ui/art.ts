// ねこの絵（コード製の SVG）。viewBox は 0 0 100 100。
// 色は CSS 変数（--fur・--belly・--ear・--eye）で決めるので、ともっている・ねむっているの切り替えは CSS だけでできる。
// 目は「ひらいた目」と「とじた目」の両方を描いておいて、CSS で出し分ける。
import type { ShapeKey } from '../logic.ts';

/** くびの札（右下）。盤にねこの種類が混じるときだけ付ける。タップの形を太い線で描く（じゅうじ = ＋、ななめ = ×、まわり = □） */
function tag(shape: ShapeKey): string {
  const x0 = 70;
  const y0 = 70;
  const w = 28;
  const m = 14; // 札の中心からの距離が 14
  const cx = x0 + m;
  const cy = y0 + m;
  const ink = '#5b4b6b';
  let g = '';
  if (shape === 'plus') g = `<path d="M${cx} ${cy - 8.5} v17 M${cx - 8.5} ${cy} h17" stroke="${ink}" stroke-width="5" stroke-linecap="round" fill="none"/>`;
  else if (shape === 'diag') g = `<path d="M${cx - 7} ${cy - 7} l14 14 M${cx + 7} ${cy - 7} l-14 14" stroke="${ink}" stroke-width="5" stroke-linecap="round" fill="none"/>`;
  else if (shape === 'square') g = `<rect x="${cx - 8}" y="${cy - 8}" width="16" height="16" rx="3" fill="none" stroke="${ink}" stroke-width="4.2"/><rect x="${cx - 2.6}" y="${cy - 2.6}" width="5.2" height="5.2" rx="1" fill="#e4574c"/>`;
  else return '';
  return `<rect class="tag" x="${x0}" y="${y0}" width="${w}" height="${w}" rx="8" fill="#fffaf0" stroke="${ink}" stroke-width="2.4"/>${g}`;
}

/** ねこ 1 ひき。shape を渡すと、くびの札（タップの形）が付く */
export function catSvg(shape?: ShapeKey): string {
  return (
    `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">` +
    `<g transform="translate(5 9) scale(0.88)">` +
    // 耳
    `<path class="ear" d="M17 50 L19 12 Q20 8 24 10 L48 27 Z" fill="var(--fur)"/>` +
    `<path class="ear" d="M83 50 L81 12 Q80 8 76 10 L52 27 Z" fill="var(--fur)"/>` +
    `<path d="M24 38 L24 19 L40 30 Z" fill="var(--ear)"/>` +
    `<path d="M76 38 L76 19 L60 30 Z" fill="var(--ear)"/>` +
    // 顔
    `<ellipse cx="50" cy="58" rx="37" ry="31" fill="var(--fur)"/>` +
    `<ellipse cx="50" cy="68" rx="17" ry="11" fill="var(--belly)"/>` +
    // もよう
    `<path d="M44 33 v7 M50 31 v8 M56 33 v7" stroke="var(--mark)" stroke-width="3" stroke-linecap="round" fill="none"/>` +
    // 目（ひらく・とじる）
    `<g class="eye-open"><ellipse cx="34" cy="55" rx="5.4" ry="7" fill="var(--eye)"/><ellipse cx="66" cy="55" rx="5.4" ry="7" fill="var(--eye)"/>` +
    `<circle cx="36" cy="52" r="2" fill="#fff"/><circle cx="68" cy="52" r="2" fill="#fff"/></g>` +
    `<g class="eye-shut" fill="none" stroke="var(--eye)" stroke-width="3.4" stroke-linecap="round"><path d="M27 57 q7 6 14 0"/><path d="M59 57 q7 6 14 0"/></g>` +
    // はな・くち・ひげ
    `<path d="M46.5 64 h7 l-3.5 4 Z" fill="#e98a96"/>` +
    `<path d="M50 68 v3 M50 71 q-4 4 -8 1 M50 71 q4 4 8 1" stroke="var(--eye)" stroke-width="2.2" stroke-linecap="round" fill="none"/>` +
    `<path d="M18 62 l-10 -2 M18 68 l-10 3 M82 62 l10 -2 M82 68 l10 3" stroke="var(--whisk)" stroke-width="2" stroke-linecap="round"/>` +
    `</g>` +
    (shape ? tag(shape) : '') +
    `</svg>`
  );
}

/** ホーム・アイコン用に、色を決め打ちで埋めた「ともっている」ねこ（CSS 変数を使わない） */
export function catStatic(fur: string, belly: string, ear: string, mark: string, lit: boolean): string {
  return catSvg()
    .replaceAll('var(--fur)', fur)
    .replaceAll('var(--belly)', belly)
    .replaceAll('var(--ear)', ear)
    .replaceAll('var(--mark)', mark)
    .replaceAll('var(--eye)', '#3a2a35')
    .replaceAll('var(--whisk)', 'rgba(60,40,50,.45)')
    .replace(lit ? /<g class="eye-shut"[\s\S]*?<\/g>/ : /<g class="eye-open">[\s\S]*?<\/g>/, '');
}
