// 方式 A: GF(2) のガウス消去。
// 「タップした回数の偶奇 x_i」を未知数にして、各マスで (x_i を持つタップの効き) の和 = ねむっているか(1/0) の連立方程式を解く。
// 同じマスを 2 回タップすると元に戻るので、最少の手は「各マス 0 回か 1 回」。解は 特殊解 + 零空間の組み合わせで、
// 零空間（自由度 k）の 2^k 通りを全部見て、タップ数が最小のものを選ぶ。
import type { Board } from './logic.ts';

export interface Solved {
  /** 最少の手順のタップ集合（ビット i = マス i をタップ） */
  x: bigint;
  /** 最少手数 */
  w: number;
  /** 自由度（零空間の次元）。解は 2^nullity 通り */
  nullity: number;
  /** 最少手数の手順の本数 */
  sols: number;
}

export const popcount = (x: bigint): number => {
  let c = 0;
  while (x) {
    x &= x - 1n;
    c++;
  }
  return c;
};

const MAX_NULLITY = 24;

/** target = ひっくり返したいマス（いまねむっているマス）。解けなければ null */
export function solveMin(B: Board, target: bigint): Solved | null {
  const N = B.mask.length;
  // 行 j = マス j の方程式。ビット i = タップ i がマス j に効くか。ビット N = 右辺
  const rows: bigint[] = [];
  for (let j = 0; j < N; j++) {
    let r = 0n;
    for (let i = 0; i < N; i++) if ((B.mask[i]! >> BigInt(j)) & 1n) r |= 1n << BigInt(i);
    if ((target >> BigInt(j)) & 1n) r |= 1n << BigInt(N);
    rows.push(r);
  }
  const pivotRowOfCol: number[] = new Array(N).fill(-1);
  let rank = 0;
  for (let col = 0; col < N; col++) {
    let p = -1;
    for (let j = rank; j < N; j++)
      if ((rows[j]! >> BigInt(col)) & 1n) {
        p = j;
        break;
      }
    if (p < 0) continue;
    [rows[rank], rows[p]] = [rows[p]!, rows[rank]!];
    for (let j = 0; j < N; j++) if (j !== rank && (rows[j]! >> BigInt(col)) & 1n) rows[j] = rows[j]! ^ rows[rank]!;
    pivotRowOfCol[col] = rank;
    rank++;
  }
  // 矛盾（0 = 1）があれば解なし
  for (let j = rank; j < N; j++) if ((rows[j]! >> BigInt(N)) & 1n) return null;
  const free: number[] = [];
  for (let col = 0; col < N; col++) if (pivotRowOfCol[col]! < 0) free.push(col);
  const k = free.length;
  if (k > MAX_NULLITY) throw new Error(`自由度が大きすぎる: ${k}`);
  // 特殊解（自由変数 = 0）
  let x0 = 0n;
  for (let col = 0; col < N; col++) {
    const pr = pivotRowOfCol[col]!;
    if (pr >= 0 && (rows[pr]! >> BigInt(N)) & 1n) x0 |= 1n << BigInt(col);
  }
  // 零空間の基底
  const basis: bigint[] = free.map((f) => {
    let v = 1n << BigInt(f);
    for (let col = 0; col < N; col++) {
      const pr = pivotRowOfCol[col]!;
      if (pr >= 0 && (rows[pr]! >> BigInt(f)) & 1n) v |= 1n << BigInt(col);
    }
    return v;
  });
  let best = x0;
  let bw = popcount(x0);
  let cnt = 1;
  let cur = x0;
  for (let g = 1; g < 1 << k; g++) {
    // グレイコード: 1 ビットだけ変わる
    const bit = 31 - Math.clz32(g & -g);
    cur ^= basis[bit]!;
    const w = popcount(cur);
    if (w < bw) {
      bw = w;
      best = cur;
      cnt = 1;
    } else if (w === bw) {
      cnt++;
    }
  }
  return { x: best, w: bw, nullity: k, sols: cnt };
}

/** いまの盤（ねむっているマスのマスク）から、最短手順の次の 1 手（マスの通し番号）。ヒント用。解けなければ -1 */
export function hintTap(B: Board, sleep: bigint): number {
  if (sleep === 0n) return -1;
  const s = solveMin(B, sleep);
  if (!s || s.w === 0) return -1;
  // 最少の手順に含まれるうち、いちばん番号の小さいマス（決定的）
  for (let i = 0; i < B.mask.length; i++) if ((s.x >> BigInt(i)) & 1n) return i;
  return -1;
}

/** x のタップをしたあとの「ねむっているマス」 */
export function applyTaps(B: Board, sleep: bigint, x: bigint): bigint {
  let s = sleep;
  for (let i = 0; i < B.mask.length; i++) if ((x >> BigInt(i)) & 1n) s ^= B.mask[i]!;
  return s;
}

/** 32 ビット整数の混ぜ（シード用） */
export function hash2(a: number, b: number): number {
  let h = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
