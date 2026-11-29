// ねこのあかりの盤のしくみ（ブラウザでも scripts でも使う）。
// n×n マスにねこがいて、ともっている（1）か、ねむっている（0）。ねこをタップすると、そのねこと
// 「ひろがり」に入るねこが全部ひっくり返る。ぜんぶ ともせば クリア。
// ひろがり（タップの形）はワールドごとに違い、W7・W8 は 1 つの盤に何種類かのねこが混じる。

export type ShapeKey = 'plus' | 'diag' | 'line' | 'square' | 'el' | 'long';

interface ShapeDef {
  name: string;
  /** (r, c) のねこをタップしたときにひっくり返る全マス（通し番号）。自分自身を含む */
  cells: (r: number, c: number, n: number) => number[];
}

const around = (r: number, c: number, n: number, offs: number[][]): number[] => {
  const out: number[] = [];
  for (const [dr, dc] of offs) {
    const rr = r + dr!;
    const cc = c + dc!;
    if (rr >= 0 && rr < n && cc >= 0 && cc < n) out.push(rr * n + cc);
  }
  return out;
};

export const SHAPES: Record<ShapeKey, ShapeDef> = {
  plus: { name: 'じゅうじ', cells: (r, c, n) => around(r, c, n, [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) },
  diag: { name: 'ななめ', cells: (r, c, n) => around(r, c, n, [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]]) },
  line: {
    name: 'たてよこ',
    cells: (r, c, n) => {
      const out: number[] = [];
      for (let i = 0; i < n; i++) {
        out.push(r * n + i);
        if (i !== r) out.push(i * n + c);
      }
      return out.sort((a, b) => a - b);
    },
  },
  square: { name: 'まわり', cells: (r, c, n) => around(r, c, n, [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 0], [0, 1], [1, -1], [1, 0], [1, 1]]) },
  el: { name: 'L じ', cells: (r, c, n) => around(r, c, n, [[0, 0], [0, 1], [1, 0]]) },
  long: { name: 'ながい じゅうじ', cells: (r, c, n) => around(r, c, n, [[0, 0], [-1, 0], [-2, 0], [1, 0], [2, 0], [0, -1], [0, -2], [0, 1], [0, 2]]) },
};

export interface WorldConf {
  name: string;
  /** 初めて遊ぶ人へのひとこと（1 面目に出す） */
  teach: string;
  /** その世界に出てくるタップの形（ねこの種類ごと。0 番がオレンジ・1 番がくろ・2 番がしろ） */
  shapes: ShapeKey[];
  /** ねこの種類の並べ方（盤が混じる世界だけ） */
  typeAt: (r: number, c: number) => number;
}

export const WORLD_CONF: WorldConf[] = [
  { name: 'じゅうじ', teach: 'ねこを タップ。たて・よこの となりも ひっくり返るよ', shapes: ['plus'], typeAt: () => 0 },
  { name: 'ななめ', teach: 'こんどは ななめの ねこが ひっくり返る', shapes: ['diag'], typeAt: () => 0 },
  { name: 'たてよこ', teach: 'タップした ねこの たて・よこ ぜんぶが ひっくり返る', shapes: ['line'], typeAt: () => 0 },
  { name: 'まわり', teach: 'まわりの 8 ひきも いっしょに ひっくり返る', shapes: ['square'], typeAt: () => 0 },
  { name: 'L じ', teach: 'みぎと した だけ ひっくり返る。ひだりうえから きめよう', shapes: ['el'], typeAt: () => 0 },
  { name: 'ながい', teach: '2 マスさきまで とどく じゅうじ', shapes: ['long'], typeAt: () => 0 },
  { name: 'ふたいろ', teach: 'ねこの いろで ひっくり返りかたが ちがう（くびの ふだを見てね）', shapes: ['plus', 'diag'], typeAt: (r, c) => (r + c) % 2 },
  { name: 'みいろ', teach: '3 いろの ねこが まざってる。ふだの かたちが めじるし', shapes: ['plus', 'diag', 'square'], typeAt: (r, c) => (r + c) % 3 },
];

export interface LevelDef {
  id: string;
  n: number;
  /** マスごとの種類（n*n 文字の数字） */
  ty: string;
  /** はじまりの盤（n*n 文字。1 = ともっている） */
  start: string;
  par: number;
  /** 最少手数の手順の本数 */
  sols: number;
  /** 解の自由度（0 なら最少の手順は 1 本） */
  nullity: number;
  /** 生成に使った手（盤を作るためにタップしたマスの通し番号。再現用） */
  base: number[];
  /** 手筋（2〜5 面目だけ。base の並びの特徴: corner 角 / center 中心 / sym ななめ対称 / ring ふち / x ×じ）。1 面目は無し */
  motif?: string;
}

export interface Board {
  n: number;
  /** 各マスをタップしたときひっくり返るマスの通し番号 */
  eff: number[][];
  /** BigInt のマスク版（ソルバー用） */
  mask: bigint[];
}

export function worldIndexOf(levelId: string): number {
  return Number(levelId.split('-')[0]) - 1;
}

export function typesOf(world: number, n: number): string {
  const conf = WORLD_CONF[world]!;
  let s = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) s += String(conf.typeAt(r, c));
  return s;
}

export function boardOf(world: number, n: number, ty: string): Board {
  const conf = WORLD_CONF[world]!;
  const eff: number[][] = [];
  const mask: bigint[] = [];
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const key = conf.shapes[Number(ty[r * n + c])]!;
      const cells = SHAPES[key].cells(r, c, n);
      eff.push(cells);
      mask.push(cells.reduce((m, i) => m | (1n << BigInt(i)), 0n));
    }
  return { n, eff, mask };
}

export const boardOfLevel = (l: LevelDef): Board => boardOf(worldIndexOf(l.id), l.n, l.ty);

/** 状態（n*n 要素の 0/1）の「ねむっているマス」をマスクにする */
export function sleepMask(state: ArrayLike<number>): bigint {
  let m = 0n;
  for (let i = 0; i < state.length; i++) if (!state[i]) m |= 1n << BigInt(i);
  return m;
}

export const startOf = (l: LevelDef): number[] => Array.from(l.start, (ch) => (ch === '1' ? 1 : 0));

/** i をタップした後の盤（元の盤は変えない） */
export function tapped(B: Board, state: ArrayLike<number>, i: number): number[] {
  const out = Array.from(state);
  for (const j of B.eff[i]!) out[j] = out[j]! ? 0 : 1;
  return out;
}

export const isSolved = (state: ArrayLike<number>): boolean => {
  for (let i = 0; i < state.length; i++) if (!state[i]) return false;
  return true;
};

/** ★: par 以内で 3、par+2 以内で 2 */
export const starsOf = (moves: number, par: number): 1 | 2 | 3 => (moves <= par ? 3 : moves <= par + 2 ? 2 : 1);
