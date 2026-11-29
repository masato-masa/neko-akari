// 全面の再検証（npm test）:
//   ・形: 8 ワールド × 5 面 = 40 面。盤 3〜7、ねこの種類（ty）がワールドの規則どおり、はじまりの盤は ともっていないマスがある。
//   ・par: 方式 A（GF(2) のガウス消去・BigInt）・方式 B（25 マス以下は 2^N 状態の幅優先、それ以上は別実装の消去）・方式 C（0/1 配列の消去）が
//     par・最少手順の本数・自由度で一致する。最少の手順を 1 手ずつ打ち込んで、ぜんぶともる。
//   ・再現: 面の番号だけで同じ盤・par が作り直せる（gen-levels の build）。はじまりの盤が全面で別。
//   ・ヒント: 最初から従うと par 手でクリア。わざとそれた 1〜3 手のあとでも、ヒントの 1 手ごとに最少手数がちょうど 1 減り、最少手数どおりにクリア。
//   ・難度: ワールド内で盤の大きさ・par が下がらない、ワールドの平均 par は厳密に上がる。各ワールドの 1 面目は par 3 以下。
//   ・でたらめ操作の成功率（表）: マスを無作為にタップし続けて、2×par+4 回までにクリアできる割合。
import data from '../src/levels.json' with { type: 'json' };
import { SHAPES, WORLD_CONF, boardOfLevel, isSolved, sleepMask, startOf, tapped, typesOf, worldIndexOf, starsOf, type LevelDef } from '../src/logic.ts';
import { applyTaps, hintTap, hash2, mulberry32, solveMin } from '../src/solver.ts';
import { BFS_MAX, bfsTable, denseMin, dfsMin, toNum, type DistTable } from './solver-b.ts';
import { MOTIFS, PLAN, build, hasMotif, type Motif } from './gen-levels.ts';

let fails = 0;
const ok = (cond: boolean, msg: string): void => {
  if (!cond) {
    fails++;
    if (fails <= 40) console.error(`× ${msg}`);
  }
};

const t0 = Date.now();
const worlds = data as { name: string; levels: LevelDef[] }[];
const all = worlds.flatMap((w, wi) => w.levels.map((l, k) => ({ ...l, wi, k })));

// ---- 形 ----
ok(worlds.length === 8, `ワールドが 8 つでない: ${worlds.length}`);
ok(all.length === 40, `面が 40 でない: ${all.length}`);
worlds.forEach((w, wi) => ok(w.levels.length === 5, `W${wi + 1} の面数 ${w.levels.length}`));
ok(new Set(all.map((l) => l.id)).size === all.length, 'ID が重複している');
ok(new Set(all.map((l) => `${worldIndexOf(l.id)}:${l.n}:${l.start}`)).size === all.length, 'はじまりの盤が重複している');
// タップの形の確認（中央のマス）
const centerSize: Record<string, (n: number) => number> = { plus: () => 5, diag: () => 5, line: (n) => 2 * n - 1, square: () => 9, el: () => 3, long: () => 9 };
for (const key of Object.keys(SHAPES) as (keyof typeof SHAPES)[]) {
  const n = 7;
  const cells = SHAPES[key].cells(3, 3, n);
  ok(cells.length === centerSize[key]!(n) && cells.includes(3 * n + 3) && new Set(cells).size === cells.length, `形 ${key}: 中央の効き ${cells.length}`);
}

// ---- 盤ごとの全探索表（25 マス以下。同じ形の盤は共有）----
const tables = new Map<string, DistTable>();
const tableOf = (wi: number, l: LevelDef): DistTable => {
  const key = `${wi}:${l.n}`;
  let t = tables.get(key);
  if (!t) {
    t = bfsTable(boardOfLevel(l));
    tables.set(key, t);
  }
  return t;
};
/** 方式 B での最少手数（-1 = 解けない） */
const minB = (wi: number, l: LevelDef, sleep: bigint): number => {
  const B = boardOfLevel(l);
  if (l.n * l.n <= BFS_MAX) return tableOf(wi, l).dist[toNum(sleep)]!;
  const r = dfsMin(B, sleep);
  return r ? r.w : -1;
};

interface Row {
  id: string;
  n: number;
  par: number;
  sols: number;
  nullity: number;
  unlit: number;
  rnd: number;
}
const rows: Row[] = [];
let hintSteps = 0;
let devRuns = 0;
let motifSole = 0;

for (const l of all) {
  const wi = l.wi;
  const N = l.n * l.n;
  ok(l.n >= 3 && l.n <= 7, `${l.id}: 盤の大きさ ${l.n}`);
  ok(l.ty === typesOf(wi, l.n), `${l.id}: ねこの種類がワールドの規則と違う`);
  ok(l.start.length === N && /^[01]+$/.test(l.start), `${l.id}: はじまりの盤の形`);
  const B = boardOfLevel(l);
  const start = startOf(l);
  ok(!isSolved(start), `${l.id}: はじめから ぜんぶともっている`);
  const sleep = sleepMask(start);
  const unlit = start.filter((v) => !v).length;

  // 方式 A・B・C
  const A = solveMin(B, sleep);
  ok(!!A, `${l.id}: 解けない`);
  if (!A) continue;
  const Bw = minB(wi, l, sleep);
  const C = denseMin(B, sleep);
  ok(A.w === l.par, `${l.id}: 方式 A の最少 ${A.w} ≠ par ${l.par}`);
  ok(Bw === l.par, `${l.id}: 方式 B の最少 ${Bw} ≠ par ${l.par}`);
  if (N > BFS_MAX) {
    // 26 マス以上は 方式 B（ビット DFS）も 本数・自由度まで見る。方式 C（別実装のガウス消去）とも合うこと
    const D = dfsMin(B, sleep);
    ok(!!D && D.w === l.par && D.sols === l.sols && D.nullity === l.nullity, `${l.id}: 方式 B(DFS) が合わない ${JSON.stringify(D)}`);
  }
  ok(!!C && C.w === l.par && C.sols === l.sols && C.nullity === l.nullity, `${l.id}: 方式 C が合わない ${JSON.stringify(C)}`);
  ok(A.sols === l.sols && A.nullity === l.nullity, `${l.id}: 本数・自由度が記録と違う`);
  ok(l.par === PLAN[wi]![l.k]![1] && l.n === PLAN[wi]![l.k]![0], `${l.id}: 計画と違う`);

  // 手筋（2〜5 面目）: base が手筋の形で、最少の手順が 1 本ならそれが base と一致する（＝解いて出てくる手も手筋の形）
  if (l.k === 0) ok(!l.motif, `${l.id}: 1 面目に手筋がある`);
  else {
    const m = MOTIFS[wi]![l.k - 1]!;
    ok(l.motif === m, `${l.id}: 手筋 ${l.motif} ≠ 計画 ${m}`);
    ok(hasMotif(m as Motif, l.n, l.base, l.par), `${l.id}: base が手筋 ${m} の形でない`);
    if (l.sols === 1) {
      const xs = Array.from({ length: N }, (_, i) => i).filter((i) => (A.x >> BigInt(i)) & 1n);
      ok(xs.join() === l.base.join(), `${l.id}: 最少の手順が base と違う`);
    }
    motifSole += l.sols === 1 ? 1 : 0;
  }

  // 最少の手順を 1 手ずつ打ち込む
  let st = start.slice();
  let taps = 0;
  for (let i = 0; i < N; i++)
    if ((A.x >> BigInt(i)) & 1n) {
      st = tapped(B, st, i);
      taps++;
    }
  ok(isSolved(st) && taps === l.par, `${l.id}: 最少の手順を打ち込んでもクリアしない`);
  ok(applyTaps(B, sleep, A.x) === 0n, `${l.id}: applyTaps`);
  ok(starsOf(l.par, l.par) === 3 && starsOf(l.par + 2, l.par) === 2 && starsOf(l.par + 3, l.par) === 1, `${l.id}: ★の境目`);

  // 再現（番号だけで同じ盤が作れる）。base から盤を作っても一致する
  const again = build(wi, l.k);
  ok(JSON.stringify(again) === JSON.stringify({ id: l.id, n: l.n, ty: l.ty, start: l.start, par: l.par, sols: l.sols, nullity: l.nullity, base: l.base, ...(l.motif ? { motif: l.motif } : {}) }), `${l.id}: 作り直すと違う盤になる`);
  let s2 = new Array<number>(N).fill(1);
  for (const i of l.base) s2 = tapped(B, s2, i);
  ok(s2.join('') === l.start, `${l.id}: base から盤を再現できない`);

  // ヒント: 最初から従う
  const follow = (from: number[]): { steps: number; good: boolean } => {
    let cur = from.slice();
    let steps = 0;
    let good = true;
    let want = minB(wi, l, sleepMask(cur));
    while (!isSolved(cur) && steps < 60) {
      const h = hintTap(B, sleepMask(cur));
      if (h < 0) return { steps, good: false };
      cur = tapped(B, cur, h);
      steps++;
      const now = minB(wi, l, sleepMask(cur));
      if (now !== want - 1) good = false;
      want = now;
      hintSteps++;
    }
    return { steps, good: good && isSolved(cur) };
  };
  const f0 = follow(start);
  ok(f0.good && f0.steps === l.par, `${l.id}: ヒントに従うと ${f0.steps} 手（par ${l.par}）good=${f0.good}`);
  // それた 1〜3 手のあと
  const rnd = mulberry32(hash2(wi * 100 + l.k, 7));
  for (let t = 0; t < 6; t++) {
    let cur = start.slice();
    const dev = 1 + (t % 3);
    for (let d = 0; d < dev; d++) cur = tapped(B, cur, Math.floor(rnd() * N));
    if (isSolved(cur)) continue;
    const exp = minB(wi, l, sleepMask(cur));
    const f = follow(cur);
    ok(f.good && f.steps === exp, `${l.id}: それたあとのヒント ${f.steps} 手（最少 ${exp}）good=${f.good}`);
    devRuns++;
  }

  // でたらめ操作
  const T = 2 * l.par + 4;
  const trials = 3000;
  let succ = 0;
  const r2 = mulberry32(hash2(wi * 1000 + l.k, 99));
  for (let t = 0; t < trials; t++) {
    let cur = start.slice();
    for (let m = 0; m < T; m++) {
      cur = tapped(B, cur, Math.floor(r2() * N));
      if (isSolved(cur)) {
        succ++;
        break;
      }
    }
  }
  rows.push({ id: l.id, n: l.n, par: l.par, sols: l.sols, nullity: l.nullity, unlit, rnd: (succ / trials) * 100 });
}

// ---- 難度 ----
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
let prevAvg = 0;
worlds.forEach((w, wi) => {
  const ls = w.levels;
  for (let k = 1; k < ls.length; k++) {
    ok(ls[k]!.par >= ls[k - 1]!.par, `W${wi + 1}: par が下がる ${ls[k - 1]!.id}→${ls[k]!.id}`);
    ok(ls[k]!.n >= ls[k - 1]!.n, `W${wi + 1}: 盤が小さくなる ${ls[k]!.id}`);
  }
  ok(ls[0]!.par <= 3, `W${wi + 1}: 導入面の par が大きい`);
  const a = avg(ls.map((l) => l.par));
  ok(a > prevAvg, `W${wi + 1}: 平均 par ${a} が前のワールド ${prevAvg} 以下`);
  prevAvg = a;
});
// でたらめ操作の成功率（ワールド平均）はワールドが進むほど下がる
let prevRnd = Infinity;
worlds.forEach((_, wi) => {
  const a = avg(rows.filter((r) => r.id.startsWith(`${wi + 1}-`)).map((r) => r.rnd));
  ok(a < prevRnd, `W${wi + 1}: でたらめ成功率 ${a.toFixed(2)}% が前のワールド ${prevRnd.toFixed(2)}% 以上`);
  prevRnd = a;
});
ok(all[0]!.par === 1 && Math.max(...all.map((l) => l.par)) === 16, `par の範囲 ${Math.min(...all.map((l) => l.par))}〜${Math.max(...all.map((l) => l.par))}`);

// ---- 表 ----
console.log('\nワールド別（40 面）');
console.log('| W | 名前 | 盤 | par | 平均 par | 最少手順の本数 | でたらめ成功率 |');
console.log('|---|---|---|---|---|---|---|');
worlds.forEach((w, wi) => {
  const rs = rows.filter((r) => r.id.startsWith(`${wi + 1}-`));
  const ns = [...new Set(rs.map((r) => `${r.n}`))].join('/');
  console.log(
    `| W${wi + 1} | ${WORLD_CONF[wi]!.name} | ${ns} | ${rs.map((r) => r.par).join(',')} | ${avg(rs.map((r) => r.par)).toFixed(1)} | ${rs.map((r) => r.sols).join(',')} | ${avg(rs.map((r) => r.rnd)).toFixed(2)}%（最大 ${Math.max(...rs.map((r) => r.rnd)).toFixed(1)}%） |`,
  );
});
console.log(`\n面 ${all.length}・par ${Math.min(...all.map((l) => l.par))}〜${Math.max(...all.map((l) => l.par))}・ヒントの 1 手 ${hintSteps} 回・それたあとの検証 ${devRuns} 回・全探索表 ${tables.size} 枚・${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (fails) {
  console.error(`\n失敗 ${fails} 件`);
  process.exit(1);
}
console.log('OK');
