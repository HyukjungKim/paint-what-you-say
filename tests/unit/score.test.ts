import { describe, expect, it } from 'vitest';
import { generatePicture } from '../../src/game/generate';
import { int, makeRng } from '../../src/game/rng';
import { scoreDrawing } from '../../src/game/score';
import { COLORS, H, SHAPES, SIZES, SYMMETRY, W, type Piece } from '../../src/shared/shapes';

const base: Piece[] = [
  { shape: 'circle', color: 0, x: 400, y: 560, rot: 0, size: 4 },
  { shape: 'triangle', color: 2, x: 400, y: 400, rot: 0, size: 3 },
  { shape: 'square', color: 5, x: 180, y: 200, rot: 0, size: 1 },
  { shape: 'half', color: 3, x: 600, y: 850, rot: 90, size: 2 },
];
const change = (i: number, patch: Partial<Piece>) => base.map((p, n) => (n === i ? { ...p, ...patch } : p));
const score = (drawn: Piece[], source = base) => scoreDrawing(source, drawn).score;

describe('채점', () => {
  it('똑같으면 100점', () => {
    expect(score(base)).toBe(100);
    const rng = makeRng(11);
    for (const level of ['easy', 'normal', 'hard'] as const)
      for (let i = 0; i < 300; i++) {
        const { pieces } = generatePicture(rng, level);
        const result = scoreDrawing(pieces, pieces);
        expect(result.score).toBe(100);
        expect(result.worst).toBeNull();
      }
  });

  it('빈 화면은 0점', () => expect(score([])).toBe(0));

  it('조금 어긋나면 조금 감점하고, 더 어긋나면 더 감점한다', () => {
    const steps = [20, 60, 120, 240].map((d) => score(change(0, { x: 400 + d })));
    expect(steps[0]).toBeLessThan(100);
    expect(steps[0]).toBeGreaterThanOrEqual(97);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeLessThan(steps[i - 1]);
    for (const patch of [{ rot: 75 }, { size: 3 }]) {
      const s = score(change(3, patch));
      expect(s).toBeLessThan(100);
      expect(s).toBeGreaterThanOrEqual(94);
    }
  });

  it('색이 틀리면 감점하고 그 조각을 짚어 준다', () => {
    const result = scoreDrawing(base, change(2, { color: 1 }));
    expect(result.score).toBe(94);
    expect(result.worst).toBe(2);
  });

  it('대칭 도형은 똑같이 보이는 회전을 정답으로 본다', () => {
    for (const shape of SHAPES) {
      const one: Piece[] = [{ shape, color: 0, x: 400, y: 500, rot: 15, size: 3 }];
      const same = SYMMETRY[shape] || 37;
      expect(score([{ ...one[0], rot: 15 + same }], one), shape).toBe(100);
      if (SYMMETRY[shape]) expect(score([{ ...one[0], rot: 15 + same / 2 }], one), shape).toBeLessThan(90);
    }
  });

  it('겹침 순서가 뒤집히면 감점한다. 겹치지 않은 조각의 순서는 보지 않는다', () => {
    expect(scoreDrawing(base, [base[1], base[0], base[2], base[3]]).score).toBe(95);
    expect(score([base[2], base[3], base[0], base[1]])).toBe(100);
  });

  it('모자라거나 남거나 도형이 다르면 감점한다', () => {
    expect(score(base.slice(0, 3))).toBe(75);
    expect(score([...base, { ...base[2], x: 700 }])).toBe(88);
    const wrong = score(change(0, { shape: 'square' }));
    expect(wrong).toBeLessThan(85);
    expect(wrong).toBeGreaterThan(75);
  });

  it('아무렇게나 놓으면 높은 점수가 나오지 않는다', () => {
    const rng = makeRng(5);
    let total = 0;
    for (let i = 0; i < 500; i++) {
      const { pieces } = generatePicture(rng, 'normal');
      const junk = pieces.map(() => ({ shape: SHAPES[int(rng, 8)], color: int(rng, COLORS.length), x: int(rng, W), y: int(rng, H), rot: int(rng, 24) * 15, size: int(rng, SIZES.length) }));
      total += score(junk, pieces);
    }
    expect(total / 500).toBeLessThan(30);
  });
});
