// 面を作って src/levels.json に書く（シードから決定的）。 node --experimental-strip-types scripts/gen-levels.ts
// 1 面 = 「ぜんぶともっている盤」から、par 個のマスをタップした盤。最少手数がちょうど par、最少の手順が少ない（≤ 4 本）ものを選ぶ。
// 盤が大きいほど でたらめ操作では解けないので、でたらめ成功率がワールドごとに下がるように、W3〜W6 の 1 面目は 4×4・4×4・5×5・6×6 にしてある。
// 各ワールドの 1 面目は、ひろがりが一目でわかるように、盤とタップするマスを決め打ちにしてある（LESSON）。
import { writeFileSync } from 'node:fs';
import { WORLD_CONF, boardOf, typesOf, type LevelDef } from '../src/logic.ts';
import { hash2, mulberry32, solveMin } from '../src/solver.ts';

/** [盤の大きさ, par] ワールドごと 5 面。ワールド内は n も par も下がらず、ワールドの平均 par は上がり続ける */
export const PLAN: [number, number][][] = [
  [[3, 1], [3, 2], [3, 3], [4, 4], [4, 5]],
  [[3, 1], [4, 3], [4, 4], [5, 5], [5, 6]],
  [[4, 1], [4, 3], [4, 5], [5, 5], [5, 6]],
  [[4, 1], [4, 4], [4, 6], [5, 7], [6, 8]],
  [[5, 1], [5, 4], [5, 7], [6, 9], [6, 11]],
  [[6, 1], [6, 5], [6, 8], [6, 10], [7, 12]],
  [[4, 2], [5, 6], [5, 8], [6, 10], [6, 12]],
  [[4, 3], [5, 8], [6, 11], [6, 13], [7, 16]],
];

/** 1 面目の手（盤のマス番号）。ワールド番号 → タップするマス */
export const LESSON: Record<number, number[]> = {
  0: [4], // 3×3 の中央
  1: [4],
  2: [5], // 4×4 の (1,1)
  3: [5], // 4×4 の (1,1)
  4: [12],
  5: [14], // 6×6 の (2,2)（2 マスさきまで全部とどく）
  6: [5, 6], // 4×4: (1,1) は じゅうじ、(1,2) は ななめ
  7: [5, 6, 7], // 4×4: (1,1) まわり、(1,2) じゅうじ、(1,3) ななめ
};

export const MAX_SOLS = 4;

/** 2〜5 面目の手筋。ワールドごとに 4 つ（k = 1..4）。盤を作る手（base）がその形になっている面だけを採る */
export type Motif = 'corner' | 'center' | 'sym' | 'ring' | 'x';
export const MOTIFS: Motif[][] = [
  ['corner', 'sym', 'center', 'ring'],
  ['sym', 'corner', 'x', 'center'],
  ['center', 'corner', 'sym', 'x'],
  ['corner', 'center', 'sym', 'ring'],
  ['corner', 'sym', 'x', 'ring'],
  ['center', 'corner', 'sym', 'ring'],
  ['sym', 'corner', 'center', 'x'],
  ['sym', 'corner', 'ring', 'center'],
];

const cornersOf = (n: number): number[] => [0, n - 1, n * (n - 1), n * n - 1];
const centersOf = (n: number): number[] => {
  const m = n >> 1;
  return n % 2 ? [m * n + m] : [(m - 1) * n + m - 1, (m - 1) * n + m, m * n + m - 1, m * n + m];
};
const onRing = (n: number, i: number): boolean => {
  const r = Math.floor(i / n);
  const c = i % n;
  return r === 0 || c === 0 || r === n - 1 || c === n - 1;
};
const onX = (n: number, i: number): boolean => {
  const r = Math.floor(i / n);
  const c = i % n;
  return r === c || r + c === n - 1;
};
const transposed = (n: number, i: number): number => (i % n) * n + Math.floor(i / n);

/** base がその手筋の形になっているか（audit でも使う） */
export function hasMotif(m: Motif, n: number, base: number[], par: number): boolean {
  const set = new Set(base);
  if (base.length !== par || set.size !== par) return false;
  switch (m) {
    case 'corner':
      return cornersOf(n).filter((i) => set.has(i)).length >= Math.min(par, 4);
    case 'center':
      return centersOf(n).some((i) => set.has(i));
    case 'sym':
      return base.every((i) => set.has(transposed(n, i))) && base.some((i) => transposed(n, i) !== i);
    case 'ring':
      return base.every((i) => onRing(n, i));
    case 'x':
      return base.every((i) => onX(n, i));
  }
}

/** 手筋の形の手（par 個）を 1 つ、乱数で作る。作れなければ null */
function motifSet(m: Motif, n: number, par: number, rnd: () => number): number[] | null {
  const N = n * n;
  const shuffle = <T,>(a: T[]): T[] => {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [b[i], b[j]] = [b[j]!, b[i]!];
    }
    return b;
  };
  const all = Array.from({ length: N }, (_, i) => i);
  const fill = (seed: number[], pool: number[]): number[] | null => {
    const out = new Set(seed);
    for (const i of shuffle(pool)) if (out.size < par && !out.has(i)) out.add(i);
    return out.size === par ? [...out] : null;
  };
  switch (m) {
    case 'corner':
      return fill(shuffle(cornersOf(n)).slice(0, Math.min(par, 4)), all);
    case 'center':
      return fill([shuffle(centersOf(n))[0]!], all);
    case 'ring':
      return fill([], all.filter((i) => onRing(n, i)));
    case 'x':
      return fill([], all.filter((i) => onX(n, i)));
    case 'sym': {
      // 対角線で折り返して重なる形。対の組（i, 転置）と、対角線上の 1 マスを混ぜて par 個にする
      const out = new Set<number>();
      let guard = 0;
      while (out.size < par && guard++ < 200) {
        const i = all[Math.floor(rnd() * N)]!;
        const t = transposed(n, i);
        const add = i === t ? 1 : 2;
        if (out.has(i) || out.size + add > par) continue;
        out.add(i);
        out.add(t);
      }
      return out.size === par ? [...out] : null;
    }
  }
}

export function build(wi: number, k: number): LevelDef {
  const [n, par] = PLAN[wi]![k]!;
  const ty = typesOf(wi, n);
  const B = boardOf(wi, n, ty);
  const N = n * n;
  const tryS = (S: number[], maxSols: number, motif?: Motif): LevelDef | null => {
    let sleep = 0n;
    for (const i of S) sleep ^= B.mask[i]!;
    if (sleep === 0n) return null;
    const r = solveMin(B, sleep);
    if (!r || r.w !== par || r.sols > maxSols) return null;
    // 全部ねむっている盤は避ける（par 1 の導入面は別）
    let start = '';
    for (let i = 0; i < N; i++) start += (sleep >> BigInt(i)) & 1n ? '0' : '1';
    return { id: `${wi + 1}-${k + 1}`, n, ty, start, par, sols: r.sols, nullity: r.nullity, base: S.slice().sort((a, b) => a - b), ...(motif ? { motif } : {}) };
  };
  if (k === 0) {
    const l = tryS(LESSON[wi]!, MAX_SOLS);
    if (!l) throw new Error(`導入面 ${wi + 1}-1 が par ${par} にならない`);
    return l;
  }
  // 梯子: 最少の手順が 1 本（＝見つけた手順が手筋どおり）→ 4 本まで。どちらも手筋の形の手だけを試す
  const motif = MOTIFS[wi]![k - 1]!;
  for (const maxSols of [1, MAX_SOLS]) {
    for (let attempt = 0; attempt < 6000; attempt++) {
      const rnd = mulberry32(hash2(wi * 10 + k + 1, attempt));
      const S = motifSet(motif, n, par, rnd);
      if (!S) continue;
      const l = tryS(S, maxSols, motif);
      if (l) return l;
    }
  }
  throw new Error(`面 ${wi + 1}-${k + 1} が作れない`);
}

if (process.argv[1]?.endsWith('gen-levels.ts')) {
  const out = WORLD_CONF.map((c, wi) => ({ name: c.name, levels: PLAN[wi]!.map((_, k) => build(wi, k)) }));
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(out));
  for (const w of out) console.log(w.name, w.levels.map((l) => `${l.n}x${l.n}/${l.par}${l.nullity ? `(${l.sols}/${1 << l.nullity})` : ''}`).join('  '));
}
