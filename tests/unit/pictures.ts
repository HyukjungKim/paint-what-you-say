import { describe, expect, it } from 'vitest';
import { generatePicture, isFair } from '../../src/game/generate';
import { RECIPES } from '../../src/game/recipes';
import { makeRng } from '../../src/game/rng';
import { LEVELS, type Level } from '../../src/shared/config';
import { H, W, outline, overlaps } from '../../src/shared/shapes';

export const checkPictures = (level: Level, part = 1, parts = 1) => describe(`${LEVELS[level].label} 그림 1만 장 (${part}/${parts})`, () => {
  it('조각 수가 맞고, 화면 안에 있고, 가려지지 않는다', () => {
    const { min, max } = LEVELS[level];
    const rng = makeRng(7 * part);
    const counts = new Set<number>();
    const used = new Set<string>();
    for (let i = 0; i < 10_000 / parts; i++) {
      const { pieces, words, forbidden, key } = generatePicture(rng, level);
      counts.add(pieces.length);
      used.add(key);
      if (pieces.length < min || pieces.length > max) throw new Error(`조각 수 ${pieces.length}`);
      if (!isFair(pieces)) throw new Error('불공평한 그림');
      if (pieces.some((p) => outline(p).some(([x, y]) => x < 0 || x > W || y < 0 || y > H))) throw new Error('화면 밖');
      if (pieces.some((a, n) => pieces.some((b, m) => m > n && a.color === b.color && overlaps(a, b)))) throw new Error('같은 색이 겹침');
      if (new Set(words).size !== 9 || new Set(forbidden).size !== 3 || !forbidden.every((w) => words.includes(w))) throw new Error(`낱말 ${words}`);
    }
    expect([...counts].sort()).toEqual(Array.from({ length: max - min + 1 }, (_, i) => min + i));
    expect(used.size).toBe(RECIPES[level].length);
  });

  it('최근에 나온 그림은 다시 나오지 않는다', () => {
    const rng = makeRng(3);
    const recent: string[] = [];
    for (let i = 0; i < 200; i++) {
      const { key } = generatePicture(rng, level, recent);
      expect(recent.slice(-6)).not.toContain(key);
      recent.push(key);
    }
  });
});

