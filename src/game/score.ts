import { SCORE } from '../shared/config';
import type { PieceScore, Scored } from '../shared/protocol';
import { SYMMETRY, angleGap, overlaps, type Piece } from '../shared/shapes';

const { weights: WEIGHT } = SCORE;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

interface Pair {
  position: number;
  rotation: number;
  size: number;
  color: number;
  /** 겹침 순서를 뺀 0~1 점수 */
  value: number;
  factor: number;
}

function compare(source: Piece, drawn: Piece): Pair {
  const distance = Math.hypot(source.x - drawn.x, source.y - drawn.y);
  const position = clamp(1 - Math.max(0, distance - SCORE.freeDistance) / SCORE.zeroDistance);
  const gap = angleGap(source.shape, source.rot, drawn.rot);
  const worst = Math.min(SYMMETRY[source.shape] / 2 || 1, 90);
  const rotation = gap <= SCORE.freeAngle ? 1 : clamp(1 - gap / worst);
  const size = clamp(1 - Math.abs(source.size - drawn.size) / 3);
  const color = source.color === drawn.color ? 1 : 0;
  // 엉뚱한 곳에 놓인 조각이 색과 크기만으로 점수를 얻지 못하게 한다.
  const factor = Math.min(1, position / 0.5) * (source.shape === drawn.shape ? 1 : SCORE.wrongShape);
  const sum = position * WEIGHT.position + rotation * WEIGHT.rotation + size * WEIGHT.size + color * WEIGHT.color;
  return { position, rotation, size, color, factor, value: (sum / (100 - WEIGHT.order)) * factor };
}

/** 원본 조각마다 합이 가장 커지는 짝을 찾는다. 짝이 없으면 -1. */
function match(source: Piece[], drawn: Piece[], pairs: Pair[][]): number[] {
  const full = 1 << source.length;
  let best = new Float64Array(full).fill(-1);
  best[0] = 0;
  const from: Int8Array[] = [];
  drawn.forEach((_, d) => {
    const next = best.slice();
    const choice = new Int8Array(full).fill(-1);
    for (let mask = 0; mask < full; mask++) {
      if (best[mask] < 0) continue;
      for (let s = 0; s < source.length; s++) {
        const to = mask | (1 << s);
        if (to === mask || pairs[s][d].value <= 0) continue;
        const total = best[mask] + pairs[s][d].value;
        if (total > next[to] + 1e-9) {
          next[to] = total;
          choice[to] = s;
        }
      }
    }
    best = next;
    from.push(choice);
  });
  let mask = best.indexOf(Math.max(...best));
  const out = source.map(() => -1);
  for (let d = drawn.length - 1; d >= 0; d--) {
    const s = from[d][mask];
    if (s < 0) continue;
    out[s] = d;
    mask ^= 1 << s;
  }
  return out;
}

export function scoreDrawing(source: Piece[], drawn: Piece[]): Scored {
  const pairs = source.map((s) => drawn.map((d) => compare(s, d)));
  const matched = match(source, drawn, pairs);

  // 원본에서 서로 겹친 조각끼리만 위아래 순서를 본다.
  const order = source.map(() => ({ right: 0, all: 0 }));
  source.forEach((a, i) => {
    for (let j = i + 1; j < source.length; j++) {
      if (!overlaps(a, source[j])) continue;
      const right = matched[i] >= 0 && matched[j] >= 0 && matched[i] < matched[j] ? 1 : 0;
      for (const o of [order[i], order[j]]) {
        o.all++;
        o.right += right;
      }
    }
  });

  const pieces: PieceScore[] = source.map((_, i) => {
    if (matched[i] < 0) return { drawn: null, points: 0, position: 0, rotation: 0, size: 0, color: 0, order: 0, sameShape: false };
    const pair = pairs[i][matched[i]];
    const ordered = order[i].all ? order[i].right / order[i].all : null;
    const base = pair.value * (100 - WEIGHT.order);
    // 겹친 조각이 없으면 그 몫을 나머지 항목에 나눠 준다.
    const points = ordered === null ? pair.value * 100 : base + ordered * WEIGHT.order * pair.factor;
    const { position, rotation, size, color } = pair;
    return { drawn: matched[i], points, position, rotation, size, color, order: ordered ?? 1, sameShape: source[i].shape === drawn[matched[i]].shape };
  });

  const extra = drawn.length - matched.filter((d) => d >= 0).length;
  const mean = pieces.reduce((sum, p) => sum + p.points, 0) / source.length;
  const raw = Math.max(0, mean - (extra * SCORE.extraPiece * 100) / source.length);
  // 100점은 정말 똑같을 때만 준다.
  const score = raw > 99.999 ? 100 : Math.min(99, Math.round(raw));
  const lowest = Math.min(...pieces.map((p) => p.points));
  const average = (key: 'position' | 'rotation' | 'size' | 'color' | 'order') =>
    Math.round((pieces.reduce((sum, p) => sum + p[key], 0) / pieces.length) * 100);
  return {
    score,
    pieces,
    extra,
    worst: lowest > 99.999 ? null : pieces.findIndex((p) => p.points === lowest),
    parts: { position: average('position'), rotation: average('rotation'), size: average('size'), color: average('color'), order: average('order') },
  };
}

