import { LEVELS, type Level } from '../shared/config';
import { COLORS, H, SHAPE_NAMES, W, covers, fillPoints, outline, overlaps, type Piece } from '../shared/shapes';
import type { Recipe } from './recipe-kit';
import { MOODS, RECIPES } from './recipes';
import { int, pick, shuffle, type Rng } from './rng';

export interface Picture {
  /** 최근에 나온 그림인지 알아보는 이름 */
  key: string;
  title: string;
  pieces: Piece[];
  /** 손그림 원본. 조각 배치에는 없다. */
  svg?: string;
  forbidden: string[];
  /** 진짜와 가짜를 섞은 낱말 */
  words: string[];
}

const MARGIN = 20;
/** 다른 조각에 가려도 이만큼은 보여야 한다 */
export const MIN_VISIBLE = 0.35;

/** 위에 놓인 조각에 가리지 않고 보이는 넓이의 비율 */
export function visibleShare(pieces: Piece[], index: number): number {
  const above = pieces.slice(index + 1).map(covers);
  const dots = fillPoints(outline(pieces[index]));
  return dots.filter(([x, y]) => !above.some((within) => within(x, y))).length / dots.length;
}

const fits = (piece: Piece) => outline(piece).every(([x, y]) => x >= MARGIN && x <= W - MARGIN && y >= MARGIN && y <= H - MARGIN);

export function isFair(pieces: Piece[]): boolean {
  return pieces.every(
    (piece, i) =>
      fits(piece) &&
      visibleShare(pieces, i) >= MIN_VISIBLE &&
      // 거의 같은 자리에 같은 도형이 있으면 말로 구별할 수 없다.
      pieces.every((q, j) => j <= i || q.shape !== piece.shape || Math.hypot(q.x - piece.x, q.y - piece.y) > 50),
  );
}

export function arrange(rng: Rng, recipe: Recipe, level: Level): Piece[] | null {
  const { min, max } = LEVELS[level];
  const parts = recipe.parts(rng);
  const optional = shuffle(rng, parts.filter((part) => part.optional));
  const required = parts.length - optional.length;
  const low = Math.max(0, min - required);
  const high = Math.min(optional.length, max - required);
  const dropped = new Set(optional.slice(low + int(rng, high - low + 1)));
  const flip = rng() < 0.5;
  const [dx, dy] = [int(rng, 9) * 10 - 40, int(rng, 13) * 10 - 60];
  const palette = shuffle(rng, COLORS.map((_, i) => i)).slice(0, 3 + int(rng, 3));

  const pieces: Piece[] = [];
  for (const part of parts) {
    if (dropped.has(part)) continue;
    const x = part.x + dx + int(rng, 5) * 10 - 20;
    const rot = pick(rng, part.rots);
    const piece: Piece = {
      shape: pick(rng, part.shapes),
      color: 0,
      x: flip ? W - x : x,
      y: part.y + dy + int(rng, 5) * 10 - 20,
      rot: flip ? (360 - rot) % 360 : rot,
      size: pick(rng, part.sizes),
    };
    if (!fits(piece)) return null;
    // 겹친 조각끼리 색이 같으면 경계가 보이지 않는다.
    const taken = new Set(pieces.filter((q) => overlaps(q, piece)).map((q) => q.color));
    const free = palette.filter((c) => !taken.has(c));
    if (!free.length) return null;
    piece.color = pick(rng, free);
    pieces.push(piece);
  }
  return isFair(pieces) ? pieces : null;
}

const clash = (a: string, b: string) => a.includes(b) || b.includes(a);

/** 이름, 연상되는 낱말, 도형이나 색에서 하나씩 금지하고 종류마다 가짜를 둘씩 섞는다. */
function cards(rng: Rng, recipe: Recipe, pieces: Piece[]): Pick<Picture, 'forbidden' | 'words'> {
  const all = Object.values(RECIPES).flat();
  const seen = shuffle(rng, [...new Set(pieces.flatMap((p) => [SHAPE_NAMES[p.shape], COLORS[p.color].name]))]);
  const groups = [
    { real: [recipe.noun], pool: all.map((r) => r.noun) },
    { real: shuffle(rng, recipe.hints), pool: all.flatMap((r) => r.hints) },
    { real: seen, pool: [...Object.values(SHAPE_NAMES), ...COLORS.map((c) => c.name)] },
  ];
  const forbidden: string[] = [];
  for (const { real } of groups) forbidden.push(real.find((w) => !forbidden.some((f) => clash(f, w))) ?? real[0]);
  const words = [...forbidden];
  for (const { pool } of groups) {
    const decoys = shuffle(rng, [...new Set(pool)]).filter((w) => !words.some((f) => clash(f, w)));
    words.push(...decoys.slice(0, 2));
  }
  return { forbidden, words: shuffle(rng, words) };
}

/** 꾸미는 말이 두 번 겹치지 않게 제목을 짓는다. */
function titleOf(rng: Rng, { subject, noun }: Recipe, level: Level): string {
  const words = subject.split(' ');
  // "자전거 타는 달걀"처럼 이미 엉뚱한 이름은 그대로 쓴다.
  if (words.length > 1 && level === 'hard') return subject;
  const last = words[words.length - 1];
  return `${pick(rng, MOODS)} ${last.includes(noun) ? last : words.length > 1 ? noun : subject}`;
}

/** recent는 오래된 것부터 적은 최근 그림들이다. */
export function generatePicture(rng: Rng, level: Level, recent: readonly string[] = []): Picture {
  const recipes = RECIPES[level];
  const age = (r: Recipe) => recent.lastIndexOf(r.subject);
  const fresh = recipes.filter((r) => age(r) < 0);
  // 모두 최근에 나왔으면 가장 오래된 셋 중에서 고른다.
  const pool = fresh.length ? fresh : [...recipes].sort((a, b) => age(a) - age(b)).slice(0, 3);
  for (let attempt = 0; attempt < 2000; attempt++) {
    const recipe = pick(rng, pool);
    const pieces = arrange(rng, recipe, level);
    if (pieces) return { key: recipe.subject, title: titleOf(rng, recipe, level), pieces, ...cards(rng, recipe, pieces) };
  }
  throw new Error('그림을 만들지 못했습니다');
}

