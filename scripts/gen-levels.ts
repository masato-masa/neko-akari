// 面を作って src/levels.json に書く（シードから決定的）。 node --experimental-strip-types scripts/gen-levels.ts
// 1 面 = 「ぜんぶともっている盤」から、par 個のマスをタップした盤。最少手数がちょうど par、最少の手順が少ない（≤ 4 本）ものを選ぶ。
// 各ワールドの 1 面目は、ひろがりが一目でわかるように、盤とタップするマスを決め打ちにしてある（LESSON）。
import { writeFileSync } from 'node:fs';
import { WORLD_CONF, boardOf, typesOf, type LevelDef } from '../src/logic.ts';
import { hash2, mulberry32, solveMin } from '../src/solver.ts';

/** [盤の大きさ, par] ワールドごと 5 面。ワールド内は n も par も下がらず、ワールドの平均 par は上がり続ける */
export const PLAN: [number, number][][] = [
  [[3, 1], [3, 2], [3, 3], [4, 4], [4, 5]],
  [[3, 1], [4, 3], [4, 4], [5, 5], [5, 6]],
  [[4, 1], [4, 3], [4, 5], [5, 5], [5, 6]],
  [[3, 1], [4, 4], [4, 6], [5, 7], [6, 8]],
  [[3, 1], [4, 4], [5, 7], [5, 9], [6, 11]],
  [[5, 1], [5, 5], [6, 8], [6, 10], [7, 12]],
  [[4, 2], [5, 6], [5, 8], [6, 10], [6, 12]],
  [[4, 3], [5, 8], [6, 11], [6, 13], [7, 16]],
];

/** 1 面目の手（盤のマス番号）。ワールド番号 → タップするマス */
export const LESSON: Record<number, number[]> = {
  0: [4], // 3×3 の中央
  1: [4],
  2: [5], // 4×4 の (1,1)
  3: [4],
  4: [4],
  5: [12], // 5×5 の中央
  6: [5, 6], // 4×4: (1,1) は じゅうじ、(1,2) は ななめ
  7: [5, 6, 7], // 4×4: (1,1) まわり、(1,2) じゅうじ、(1,3) ななめ
};

export const MAX_SOLS = 4;

export function build(wi: number, k: number): LevelDef {
  const [n, par] = PLAN[wi]![k]!;
  const ty = typesOf(wi, n);
  const B = boardOf(wi, n, ty);
  const N = n * n;
  const tryS = (S: number[]): LevelDef | null => {
    let sleep = 0n;
    for (const i of S) sleep ^= B.mask[i]!;
    if (sleep === 0n) return null;
    const r = solveMin(B, sleep);
    if (!r || r.w !== par || r.sols > MAX_SOLS) return null;
    // 全部ねむっている盤は避ける（par 1 の導入面は別）
    let start = '';
    for (let i = 0; i < N; i++) start += (sleep >> BigInt(i)) & 1n ? '0' : '1';
    return { id: `${wi + 1}-${k + 1}`, n, ty, start, par, sols: r.sols, nullity: r.nullity, base: S.slice().sort((a, b) => a - b) };
  };
  if (k === 0) {
    const l = tryS(LESSON[wi]!);
    if (!l) throw new Error(`導入面 ${wi + 1}-1 が par ${par} にならない`);
    return l;
  }
  for (let attempt = 0; attempt < 20000; attempt++) {
    const rnd = mulberry32(hash2(wi * 10 + k + 1, attempt));
    const cells = Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [cells[i], cells[j]] = [cells[j]!, cells[i]!];
    }
    const l = tryS(cells.slice(0, par));
    if (l) return l;
  }
  throw new Error(`面 ${wi + 1}-${k + 1} が作れない`);
}

if (process.argv[1]?.endsWith('gen-levels.ts')) {
  const out = WORLD_CONF.map((c, wi) => ({ name: c.name, levels: PLAN[wi]!.map((_, k) => build(wi, k)) }));
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(out));
  for (const w of out) console.log(w.name, w.levels.map((l) => `${l.n}x${l.n}/${l.par}${l.nullity ? `(${l.sols}/${1 << l.nullity})` : ''}`).join('  '));
}
