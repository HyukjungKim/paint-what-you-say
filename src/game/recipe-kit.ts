import type { Shape } from '../shared/shapes';
import type { Rng } from './rng';

/** 그림의 재료. 뒤에 적은 조각일수록 위에 겹친다. */
export interface Part {
  shapes: Shape[];
  x: number;
  y: number;
  sizes: number[];
  rots: number[];
  /** 조각 수를 맞출 때 빼도 되는지 */
  optional?: boolean;
}

export interface Recipe {
  /** 제목에 들어가는 이름 */
  subject: string;
  /** 그림을 바로 알아챌 수 있는 낱말 */
  noun: string;
  /** 그림을 돌려 말할 때 쓰기 쉬운 낱말 */
  hints: string[];
  parts: (rng: Rng) => Part[];
}

type Many<T> = T | T[];
const list = <T>(v: Many<T>): T[] => (Array.isArray(v) ? v : [v]);
export const p = (shapes: Many<Shape>, x: number, y: number, sizes: Many<number>, rots: Many<number> = 0): Part => ({
  shapes: list(shapes),
  x,
  y,
  sizes: list(sizes),
  rots: list(rots),
});
export const o = (...args: Parameters<typeof p>): Part => ({ ...p(...args), optional: true });
export const fixed = (...parts: Part[]) => () => parts;
