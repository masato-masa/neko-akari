// 方式 B: 方式 A（GF(2) のガウス消去・BigInt）とは別の実装で最少手数を出す。
//  ・マスが 25 以下（4×4 まで・5×5）: 状態の全探索。「ぜんぶともっている」盤から 1 手ずつ広げる幅優先で、
//    全 2^N 状態への最少手数の表を作る（線形代数を一切使わない）。
//  ・マスが 25 を超える（6×6・7×7）: 全探索できないので、0/1 の配列で最後の列から掃き出す別実装の消去で
//    特殊解と零空間を出し、2^k 通りを素直に数え上げる。出した手順は盤の上で 1 手ずつ打ち込んで解けることを確かめる。
import type { Board } from '../src/logic.ts';

export const BFS_MAX = 25;

export interface DistTable {
  dist: Int8Array;
}

/** マスのマスクを 32 ビットの数にする（N ≤ 25） */
export const toNum = (m: bigint): number => Number(m);

/** B の全状態（ねむっているマスのマスク）から「ぜんぶともった」までの最少手数。届かないものは -1 */
export function bfsTable(B: Board): DistTable {
  const N = B.mask.length;
  if (N > BFS_MAX) throw new Error('全探索は 25 マスまで');
  const size = 1 << N;
  const dist = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  const eff = B.mask.map(toNum);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const s = queue[head++]!;
    const d = dist[s]! + 1;
    for (let i = 0; i < N; i++) {
      const t = s ^ eff[i]!;
      if (dist[t]! < 0) {
        dist[t] = d;
        queue[tail++] = t;
      }
    }
  }
  return { dist };
}

export interface BResult {
  w: number;
  sols: number;
  nullity: number;
}

/** 別実装の消去（配列・最後の列から）。解けなければ null */
export function denseMin(B: Board, target: bigint): BResult | null {
  const N = B.mask.length;
  const W = N + 1;
  const a: Uint8Array[] = [];
  for (let j = 0; j < N; j++) {
    const row = new Uint8Array(W);
    for (let i = 0; i < N; i++) row[i] = B.eff[i]!.includes(j) ? 1 : 0;
    row[N] = Number((target >> BigInt(j)) & 1n);
    a.push(row);
  }
  const pivRow = new Array<number>(N).fill(-1);
  const used = new Array<boolean>(N).fill(false);
  for (let col = N - 1; col >= 0; col--) {
    let p = -1;
    for (let j = N - 1; j >= 0; j--)
      if (!used[j] && a[j]![col]) {
        p = j;
        break;
      }
    if (p < 0) continue;
    used[p] = true;
    pivRow[col] = p;
    for (let j = 0; j < N; j++)
      if (j !== p && a[j]![col]) for (let c = 0; c < W; c++) a[j]![c]! ^= a[p]![c]!;
  }
  for (let j = 0; j < N; j++) if (!used[j] && a[j]![N]) return null;
  const free: number[] = [];
  for (let col = 0; col < N; col++) if (pivRow[col]! < 0) free.push(col);
  const k = free.length;
  const base = new Uint8Array(N);
  for (let col = 0; col < N; col++) if (pivRow[col]! >= 0) base[col] = a[pivRow[col]!]![N]!;
  const kern = free.map((f) => {
    const v = new Uint8Array(N);
    v[f] = 1;
    for (let col = 0; col < N; col++) if (pivRow[col]! >= 0 && a[pivRow[col]!]![f]) v[col] = 1;
    return v;
  });
  let w = N + 1;
  let sols = 0;
  for (let s = 0; s < 1 << k; s++) {
    const x = base.slice();
    for (let b = 0; b < k; b++) if ((s >> b) & 1) for (let i = 0; i < N; i++) x[i]! ^= kern[b]![i]!;
    // 盤の上で 1 手ずつ打ち込んで確かめる
    const lit = new Uint8Array(N);
    for (let j = 0; j < N; j++) lit[j] = Number((target >> BigInt(j)) & 1n);
    let cnt = 0;
    for (let i = 0; i < N; i++)
      if (x[i]) {
        cnt++;
        for (const j of B.eff[i]!) lit[j]! ^= 1;
      }
    if (lit.some((v) => v)) throw new Error('方式 B: 解が解になっていない');
    if (cnt < w) {
      w = cnt;
      sols = 1;
    } else if (cnt === w) sols++;
  }
  return { w, sols, nullity: k };
}

/**
 * 26 マス以上の盤の方式 B: 線形代数を使わない探索（ビット DFS）。
 * マスを 0 番から順に「タップする／しない」と決めていく。マス j に効くタップのうち番号が最大のもの（last[j]）を決め終えた時点で
 * マス j の偶奇は確定するので、そこで合っていなければ枝を切る。全部の解を数えて、最少手数・最少の本数・自由度（解の数 = 2^自由度）を出す。
 * 方式 A・C（ガウス消去）とは、解の出し方も 解の数え方も 別。
 */
export function dfsMin(B: Board, target: bigint): BResult | null {
  const N = B.mask.length;
  const last = new Array<number>(N).fill(-1);
  for (let i = 0; i < N; i++) for (const j of B.eff[i]!) if (i > last[j]!) last[j] = i;
  const done: bigint[] = new Array<bigint>(N).fill(0n);
  for (let j = 0; j < N; j++) done[last[j]!]! |= 1n << BigInt(j);
  let best = N + 1;
  let bestCount = 0;
  let total = 0;
  const go = (i: number, cur: bigint, cnt: number): void => {
    if (i === N) {
      total++;
      if (cnt < best) {
        best = cnt;
        bestCount = 1;
      } else if (cnt === best) bestCount++;
      return;
    }
    // タップしない
    if ((cur & done[i]!) === 0n) go(i + 1, cur, cnt);
    // タップする
    const c2 = cur ^ B.mask[i]!;
    if ((c2 & done[i]!) === 0n) go(i + 1, c2, cnt + 1);
  };
  go(0, target, 0);
  if (total === 0) return null;
  const k = Math.round(Math.log2(total));
  if (1 << k !== total) throw new Error(`方式 B(DFS): 解の数 ${total} が 2 のべきでない`);
  return { w: best, sols: bestCount, nullity: k };
}
