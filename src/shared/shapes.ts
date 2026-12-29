/** 도형의 모양, 색, 대칭. 화면과 채점이 같은 윤곽선을 쓴다. */
export const W = 800;
export const H = 1000;

export const SHAPES = ['circle', 'square', 'triangle', 'bar', 'half', 'oval', 'star', 'drop'] as const;
export type Shape = (typeof SHAPES)[number];
export const SHAPE_NAMES: Record<Shape, string> = {
  circle: '동그라미',
  square: '네모',
  triangle: '세모',
  bar: '막대',
  half: '반달',
  oval: '타원',
  star: '별',
  drop: '물방울',
};

/** 이 각도만큼 돌리면 똑같이 보인다. 0은 아무리 돌려도 같다는 뜻이다. */
export const SYMMETRY: Record<Shape, number> = {
  circle: 0,
  square: 90,
  triangle: 120,
  bar: 180,
  half: 360,
  oval: 180,
  star: 72,
  drop: 360,
};

export const COLORS = [
  { name: '빨강', fill: '#e2574c', line: '#a92f2b' },
  { name: '주황', fill: '#f0963c', line: '#b9621a' },
  { name: '노랑', fill: '#f6cf45', line: '#b98d13' },
  { name: '초록', fill: '#5daa68', line: '#2f7540' },
  { name: '하늘', fill: '#7cc4e4', line: '#3a86ac' },
  { name: '남색', fill: '#4a62a8', line: '#273a75' },
  { name: '분홍', fill: '#ee9dbb', line: '#b95a80' },
  { name: '갈색', fill: '#9a6a48', line: '#63402a' },
] as const;

export const SIZES = [80, 120, 170, 230, 300, 380] as const;
export const ROT_STEP = 15;

/** 배열에서 뒤에 있을수록 위에 겹친다. */
export interface Piece {
  shape: Shape;
  color: number;
  x: number;
  y: number;
  /** 시계 방향 각도 */
  rot: number;
  /** SIZES의 번호 */
  size: number;
}

export type Point = [number, number];

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Point[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((from + ((to - from) * i) / (n - 1)) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
const ring = (n: number, radius: (i: number) => number): Point[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return [radius(i) * Math.cos(a), radius(i) * Math.sin(a)];
  });
const box = (w: number, h: number): Point[] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];

/** 크기 1, 회전 0일 때의 윤곽선. 원점이 회전 중심이다. */
const UNIT: Record<Shape, Point[]> = {
  circle: ring(64, () => 0.5),
  square: box(0.9, 0.9),
  triangle: ring(3, () => 0.6),
  bar: box(1.2, 0.3),
  half: arc(0, 0.24, 0.56, 0.56, 180, 360, 36),
  oval: arc(0, 0, 0.58, 0.36, 0, 354, 60),
  star: ring(10, (i) => (i % 2 ? 0.26 : 0.58)),
  drop: [[0, -0.6], ...arc(0, 0.17, 0.36, 0.36, -28, 208, 40)],
};

export function outline(piece: Piece): Point[] {
  const a = (piece.rot * Math.PI) / 180;
  const s = SIZES[piece.size];
  const cos = Math.cos(a) * s;
  const sin = Math.sin(a) * s;
  return UNIT[piece.shape].map(([x, y]) => [piece.x + x * cos - y * sin, piece.y + x * sin + y * cos]);
}

export function inside(points: Point[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

/** 그 점이 조각 안에 있는지 알려 주는 함수. 멀리 있는 점은 윤곽선을 따지지 않고 거른다. */
export function covers(piece: Piece): (x: number, y: number) => boolean {
  const points = outline(piece);
  const reach = (SIZES[piece.size] * 0.62) ** 2;
  return (x, y) => (x - piece.x) ** 2 + (y - piece.y) ** 2 <= reach && inside(points, x, y);
}

/** 도형 안쪽에 고르게 찍은 점들 */
export function fillPoints(points: Point[], n = 14): Point[] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const out: Point[] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const x = x0 + ((i + 0.5) / n) * (x1 - x0);
      const y = y0 + ((j + 0.5) / n) * (y1 - y0);
      if (inside(points, x, y)) out.push([x, y]);
    }
  return out;
}

/** 두 도형이 작은 쪽 넓이의 4% 넘게 겹치는지 */
export function overlaps(a: Piece, b: Piece): boolean {
  if (Math.hypot(a.x - b.x, a.y - b.y) > (SIZES[a.size] + SIZES[b.size]) * 0.61) return false;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  const within = covers(big);
  const dots = fillPoints(outline(small));
  return dots.filter(([x, y]) => within(x, y)).length > dots.length * 0.04;
}

/** 두 각도의 차이. 대칭 때문에 똑같이 보이면 0이다. */
export function angleGap(shape: Shape, a: number, b: number): number {
  const turn = SYMMETRY[shape];
  if (!turn) return 0;
  const d = (((a - b) % turn) + turn) % turn;
  return Math.min(d, turn - d);
}

export const describe = (p: Piece) => `${COLORS[p.color].name} ${SHAPE_NAMES[p.shape]}`;

const isInt = (v: unknown, n: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;

/** 다른 기기에서 온 값을 믿지 않고 하나씩 확인한다. */
export function parsePieces(raw: unknown, max: number): Piece[] | null {
  if (!Array.isArray(raw) || raw.length > max) return null;
  const out: Piece[] = [];
  for (const p of raw) {
    if (!p || !SHAPES.includes(p.shape) || !isInt(p.color, COLORS.length) || !isInt(p.size, SIZES.length)) return null;
    if (![p.x, p.y, p.rot].every(Number.isFinite) || p.x < 0 || p.x > W || p.y < 0 || p.y > H) return null;
    out.push({ shape: p.shape, color: p.color, size: p.size, x: Math.round(p.x), y: Math.round(p.y), rot: ((p.rot % 360) + 360) % 360 });
  }
  return out;
}
