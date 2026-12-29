/** 손그림의 펜과 선. 원본과 따라 그리는 화면이 같은 펜을 쓴다. */
import { H, W } from './shapes';

export const PENS = [
  { name: '검정', color: '#33404b' },
  { name: '빨강', color: '#d8433b' },
  { name: '파랑', color: '#2f6fb5' },
] as const;
export const WIDTHS = [
  { name: '가늘게', pen: 9, eraser: 36 },
  { name: '굵게', pen: 21, eraser: 84 },
] as const;
export const ERASER = PENS.length;

export const INK_LIMIT = { strokes: 600, points: 12_000, perStroke: 1_200 };

export interface Stroke {
  /** 다시 이어졌을 때 서버와 맞춰 보는 번호 */
  id: number;
  /** PENS의 번호. ERASER면 지우개 */
  pen: number;
  /** WIDTHS의 번호 */
  width: number;
  /** x, y를 번갈아 적은 좌표 */
  points: number[];
}

export const countPoints = (strokes: Stroke[]) => strokes.reduce((sum, s) => sum + s.points.length / 2, 0);

const isInt = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

/** 다른 기기에서 온 값을 믿지 않고 하나씩 확인한다. */
export function parseStrokes(raw: unknown): Stroke[] | null {
  if (!Array.isArray(raw) || raw.length > INK_LIMIT.strokes) return null;
  const out: Stroke[] = [];
  for (const s of raw) {
    if (!s || !isInt(s.id, 0xffffffff) || !isInt(s.pen, ERASER) || !isInt(s.width, WIDTHS.length - 1) || !Array.isArray(s.points)) return null;
    const { points } = s;
    if (points.length < 2 || points.length % 2 || points.length > INK_LIMIT.perStroke * 2) return null;
    if (!points.every((v: unknown, i: number) => isInt(v, i % 2 ? H : W))) return null;
    out.push({ id: s.id, pen: s.pen, width: s.width, points });
  }
  return out;
}
